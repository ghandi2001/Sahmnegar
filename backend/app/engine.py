"""CPU worker. This module is imported only in a worker or by explicit tests."""

import json
import platform
import random
import sys
import traceback
from importlib.metadata import version

import numpy as np
import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset

from . import store
from .experiment import Config, metrics, records, splits, windows
from .market import features, next_day


class Regressor(nn.Module):
    cell = nn.RNN

    def __init__(self, cfg):
        super().__init__()
        self.recurrent = self.cell(
            len(cfg.columns),
            cfg.hidden,
            cfg.layers,
            batch_first=True,
            dropout=cfg.dropout if cfg.layers > 1 else 0,
        )
        self.head = nn.Sequential(
            nn.Dropout(cfg.dropout if cfg.layers == 1 else 0), nn.Linear(cfg.hidden, 1)
        )

    def forward(self, inputs):
        output, _ = self.recurrent(inputs)
        return self.head(output[:, -1, :])


class VanillaRNN(Regressor):
    cell = nn.RNN


class LSTM(Regressor):
    cell = nn.LSTM


def train_fold(cfg, df, split, folder, fold, report, check):
    # Native recurrent kernels also support singleton inference batches on Apple Silicon.
    torch.backends.mkldnn.enabled = False
    random.seed(cfg.seed)
    np.random.seed(cfg.seed)
    torch.manual_seed(cfg.seed)
    data, xs, ys, latest = windows(df, split, cfg)

    def loader(ids, shuffle=False):
        x, y = data(ids)
        return DataLoader(
            TensorDataset(torch.from_numpy(x), torch.from_numpy(y)),
            batch_size=cfg.batch,
            shuffle=shuffle,
        )

    train = loader(split.train, True)
    valid = loader(split.valid)
    model = (VanillaRNN if cfg.model == "RNN" else LSTM)(cfg)
    loss_fn = {"MSE": nn.MSELoss, "MAE": nn.L1Loss, "Huber": nn.HuberLoss}[cfg.loss]()
    optimizer = getattr(torch.optim, cfg.optimizer)(model.parameters(), lr=cfg.lr)
    history = []
    best = float("inf")
    best_epoch = 0
    scale = {
        "x_mean": xs.mean_.tolist(),
        "x_scale": xs.scale_.tolist(),
        "y_mean": ys.mean_.tolist(),
        "y_scale": ys.scale_.tolist(),
    }

    def checkpoint(name, epoch):
        temp = folder / f"{name}-{fold}.tmp"
        np_state = np.random.get_state()
        torch.save(
            {
                "model": model.state_dict(),
                "optimizer": optimizer.state_dict(),
                "config": cfg.model_dump(),
                "scaler": scale,
                "epoch": epoch,
                "best_epoch": best_epoch,
                "validation_mae": best,
                "rng": torch.get_rng_state(),
                "python_rng": random.getstate(),
                "numpy_rng": (np_state[0], np_state[1].tolist(), *np_state[2:]),
                "fold": fold,
                "history": history,
                "versions": {
                    p: version(p)
                    for p in (
                        "pandas",
                        "numpy",
                        "torch",
                        "scikit-learn",
                        "exchange-calendars",
                    )
                },
                "train_range": [str(df.index[i].date()) for i in split.train[[0, -1]]],
                "validation_range": [
                    str(df.index[i].date()) for i in split.valid[[0, -1]]
                ],
                "torch_version": str(torch.__version__),
                "python_version": sys.version,
            },
            temp,
        )
        temp.replace(folder / f"{name}-{fold}.pt")

    last = folder / f"last-{fold}.pt"
    if last.exists():
        state = torch.load(last, map_location="cpu", weights_only=True)
        if (
            state["config"] != cfg.model_dump()
            or state["scaler"] != scale
            or state["torch_version"] != str(torch.__version__)
        ):
            raise ValueError("نسخه مدل یا داده برای ادامه آموزش سازگار نیست.")
        model.load_state_dict(state["model"])
        optimizer.load_state_dict(state["optimizer"])
        torch.set_rng_state(state["rng"])
        random.setstate(state["python_rng"])
        np.random.set_state(state["numpy_rng"])
        history = state["history"]
        best, best_epoch = state["validation_mae"], state["best_epoch"]
        report(fold, history, best_epoch)

    @torch.inference_mode()
    def evaluate(batches):
        model.eval()
        parts, total = [], 0
        for x, y in batches:
            check()
            p = model(x)
            total += loss_fn(p, y).item() * len(x)
            parts.append(p.numpy())
        prices = ys.inverse_transform(np.vstack(parts).astype(float)).ravel()
        if not np.isfinite(prices).all() or not np.isfinite(total):
            raise ValueError("خطای عددی در اعتبارسنجی")
        return prices, total / len(prices)

    for epoch in range(len(history) + 1, cfg.epochs + 1):
        if len(history) - best_epoch >= cfg.patience:
            break
        model.train()
        total = 0
        for x, y in train:
            check()
            optimizer.zero_grad(set_to_none=True)
            loss = loss_fn(model(x), y)
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), 1.0, error_if_nonfinite=True)
            optimizer.step()
            total += loss.item() * len(x)
        pred, valid_loss = evaluate(valid)
        mae = float(np.abs(df.Close.iloc[split.valid].to_numpy() - pred).mean())
        history.append(
            {
                "epoch": epoch,
                "train": total / len(split.train),
                "valid": valid_loss,
                "mae": mae,
            }
        )
        if mae < best:
            best, best_epoch = mae, epoch
            checkpoint("best", epoch)
        checkpoint("last", epoch)
        report(fold, history, best_epoch)
        if epoch - best_epoch >= cfg.patience:
            break
    state = torch.load(
        folder / f"best-{fold}.pt", map_location="cpu", weights_only=True
    )
    model.load_state_dict(state["model"])
    model.eval()
    values, _ = evaluate(loader(split.score))
    forecast = None
    if cfg.mode == "test" and np.isfinite(latest).all():
        with torch.inference_mode():
            p = model(torch.from_numpy(latest.copy()).unsqueeze(0)).numpy()
            forecast = {
                "date": next_day(df.index[-1]),
                "origin": str(df.index[-1].date()),
                "previous": float(df.Close.iloc[-1]),
                "predicted": float(ys.inverse_transform(p)[0, 0]),
            }
    return (
        records(df, split, values, fold),
        {"fold": fold, "history": history, "best_epoch": best_epoch},
        forecast,
    )


def run(key):
    torch.set_num_threads(1)
    torch.use_deterministic_algorithms(True)
    meta = store.one("run", key)
    cfg = Config(**meta["config"])
    folder = store.ROOT / key

    def check():
        if (folder / "stop").exists():
            raise InterruptedError

    def report(fold, history, best_epoch):
        meta.update(
            status="running",
            fold=fold,
            epoch=len(history),
            history=history,
            best_epoch=best_epoch,
        )
        store.save("run", meta)

    try:
        df = features(store.load(cfg.dataset))
        rows, logs = [], []
        for fold, split in enumerate(splits(df, cfg), 1):
            check()
            points, log, forecast = train_fold(
                cfg, df, split, folder, fold, report, check
            )
            rows.extend(points)
            logs.append(log)
        check()
        result = {
            "id": key,
            "platform": platform.platform(),
            "value_scale": "USD",
            "config": meta["config"],
            "rows": rows,
            "logs": logs,
            "forecast": forecast,
            "dataset": store.one("dataset", cfg.dataset),
        }
        (folder / "results.json").write_text(json.dumps(result, allow_nan=False))
        meta.update(
            status="completed",
            score=metrics(rows),
            baseline=metrics(rows, True),
            forecast=forecast,
        )
    except InterruptedError:
        meta.update(status="stopped")
    except Exception as error:  # noqa: BLE001 - record all worker failures in the local catalog
        traceback.print_exc()
        meta.update(status="failed", error=str(error)[:300])
    meta.update(finished=store.now())
    store.save("run", meta)


if __name__ == "__main__":
    run(sys.argv[1])
