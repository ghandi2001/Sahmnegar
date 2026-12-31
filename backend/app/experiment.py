"""Chronological, rolling one-step-ahead forecasting contract."""

from dataclasses import dataclass
from typing import Literal

import numpy as np
import pandas as pd
from pydantic import BaseModel, Field, field_validator
from sklearn.preprocessing import StandardScaler

from .market import FEATURES, features


class Config(BaseModel):
    dataset: str = Field(pattern="^[a-f0-9]{32}$")
    model: Literal["RNN", "LSTM"]
    columns: list[str] = ["Close"]
    length: Literal[7, 14, 30, 60] = 30
    hidden: Literal[16, 32, 64, 128] = 64
    layers: Literal[1, 2, 3] = 1
    lr: float = Field(0.001, ge=0.000001, le=0.1)
    batch: Literal[16, 32, 64, 128] = 32
    dropout: float = Field(0, ge=0, le=0.7)
    epochs: int = Field(50, ge=1, le=200)
    patience: int = Field(8, ge=1, le=50)
    optimizer: Literal["Adam", "AdamW", "SGD"] = "Adam"
    loss: Literal["MSE", "MAE", "Huber"] = "MSE"
    seed: int = Field(42, ge=0, le=2**32 - 1)
    mode: Literal["validation", "walk", "test"] = "validation"

    @field_validator("columns")
    @classmethod
    def valid_columns(cls, value):
        if (
            "Close" not in value
            or len(value) != len(set(value))
            or set(value) - set(FEATURES)
        ):
            raise ValueError("ستون ویژگی نامعتبر است.")
        return value


@dataclass
class Split:
    train: np.ndarray
    valid: np.ndarray
    score: np.ndarray


def splits(df, cfg):
    # Session boundaries are independent of missing data and of experiment settings.
    n = len(df)
    a, b = int(0.70 * n), int(0.85 * n)
    complete = df[cfg.columns].notna().all(axis=1)
    # Compare all four lengths on identical origin dates, including across gaps.
    ok = complete.rolling(60).sum().shift(1).eq(60) & df.Close.notna()
    ids = np.flatnonzero(ok)
    bounds = (
        [(a, b, b, n)]
        if cfg.mode != "walk"
        else [
            (int(n * p), int(n * q), int(n * q), int(n * r))
            for p, q, r in [(0.45, 0.55, 0.65), (0.55, 0.65, 0.75), (0.65, 0.75, 0.85)]
        ]
    )
    result = []
    for train_end, val_end, left, right in bounds:
        train = ids[ids < train_end]
        val = ids[(ids >= train_end) & (ids < val_end)]
        score = val if cfg.mode == "validation" else ids[(ids >= left) & (ids < right)]
        if len(train) < 2 or not len(val) or not len(score):
            raise ValueError(
                "توالی پیوسته کافی نیست. بازه بلندتری انتخاب و وقفه‌ها را بررسی کنید."
            )
        result.append(Split(train, val, score))
    return result


def windows(df, split, cfg):
    raw = df[cfg.columns].to_numpy(dtype=float)
    close = df[["Close"]].to_numpy()

    def positions(ids):
        return ids[:, None] - np.arange(cfg.length, 0, -1)

    xs = StandardScaler().fit(raw[np.unique(positions(split.train))])
    ys = StandardScaler().fit(close[split.train])
    X = xs.transform(raw).astype("float32")
    y = ys.transform(close).astype("float32")

    def data(ids):
        return X[positions(ids)], y[ids]

    return data, xs, ys, X[-cfg.length :]


def estimate(frame, cfg):
    df = features(frame)
    folds = splits(df, cfg)
    h, f = cfg.hidden, len(cfg.columns)
    gates = 4 if cfg.model == "LSTM" else 1
    params = gates * h * (f + h + 2 + (cfg.layers - 1) * (2 * h + 2)) + h + 1
    steps = sum((len(x.train) + cfg.batch - 1) // cfg.batch for x in folds) * cfg.epochs
    return {
        "parameters": params,
        "steps": steps,
        "folds": len(folds),
        "weights_bytes": 4 * params,
        "input_bytes": 4 * len(df) * cfg.length * f,
        "periods": [
            {
                name: [
                    str(df.index[ids[0]].date()),
                    str(df.index[ids[-1]].date()),
                    len(ids),
                ]
                for name, ids in vars(s).items()
            }
            for s in folds
        ],
    }


def records(df, split, values, fold):
    # Regime is known at the origin. Never use tomorrow's return for this classification.
    vol = df.Volatility20
    lo, hi = vol.iloc[split.train - 1].quantile([0.25, 0.75])
    rows = []
    for i, pred in zip(split.score, values, strict=True):
        v = vol.iloc[i - 1]
        regime = (
            "unknown"
            if pd.isna(v) or pd.isna(lo)
            else "low"
            if v < lo
            else "high"
            if v > hi
            else "mid"
        )
        rows.append(
            {
                "date": str(df.index[i].date()),
                "origin": str(df.index[i - 1].date()),
                "actual": float(df.Close.iloc[i]),
                "previous": float(df.Close.iloc[i - 1]),
                "predicted": float(pred),
                "regime": regime,
                "fold": fold,
            }
        )
    return rows


def metrics(rows, baseline=False):
    if not rows:
        return None
    actual, previous, predicted = np.array(
        [[r["actual"], r["previous"], r["predicted"]] for r in rows]
    ).T
    if baseline:
        predicted = previous
    residual = actual - predicted
    rmse = float(np.sqrt(np.mean(residual**2)))
    naive = float(np.sqrt(np.mean((actual - previous) ** 2)))
    return {
        "n": len(rows),
        "mae": float(np.abs(residual).mean()),
        "rmse": rmse,
        "nrmse": float(100 * rmse / actual.mean()),
        "under5": rmse < 5,
        "direction": float(
            100 * (np.sign(actual - previous) == np.sign(predicted - previous)).mean()
        ),
        "coverage": float(100 * (predicted != previous).mean()),
        "skill": 100 * (1 - rmse / naive) if naive else None,
    }


def compare(runs, start="", end="9999", regime="all"):
    if not runs:
        return {"rows": [], "scores": []}

    def protocol(run):
        cfg = run["config"]
        return cfg["dataset"], cfg["mode"], cfg["columns"]

    if any(protocol(run) != protocol(runs[0]) for run in runs):
        raise ValueError("نسخه داده، ترتیب ویژگی‌ها و روش ارزیابی باید یکسان باشند.")
    by_date = []
    for run in runs:
        mapping = {r["date"]: r for r in run["rows"]}
        if len(mapping) != len(run["rows"]):
            raise ValueError("تاریخ هدف تکراری است.")
        by_date.append(mapping)
    if any(m.keys() != by_date[0].keys() for m in by_date):
        raise ValueError("تاریخ‌های هدف هم‌تراز نیستند.")
    rows = []
    for day in sorted(by_date[0]):
        first = by_date[0][day]
        meta = {k: v for k, v in first.items() if k != "predicted"}
        if day <= meta["origin"] or any(
            any(m[day][k] != v for k, v in meta.items()) for m in by_date
        ):
            raise ValueError("داده مرجع ناسازگار است.")
        if start <= day <= end and regime in ("all", meta["regime"]):
            rows.append(
                dict(
                    **meta,
                    **{
                        run["config"]["model"]: m[day]["predicted"]
                        for run, m in zip(runs, by_date)
                    },
                )
            )
    names = ["Persistence"] + [run["config"]["model"] for run in runs]
    scores = []
    for name in names:
        series = [
            dict(r, predicted=r["previous" if name == "Persistence" else name])
            for r in rows
        ]
        if series:
            scores.append(dict(name=name, **metrics(series)))
    return {"rows": rows, "scores": scores}


def persistence(frame, cfg):
    """Use exactly the same eligible dates and regime thresholds as model scoring."""
    df = features(frame)
    rows = []
    for fold, split in enumerate(splits(df, cfg), 1):
        values = df.Close.iloc[split.score - 1].to_numpy()
        rows.extend(records(df, split, values, fold))
    return {
        "rows": rows,
        "scores": [dict(name="Persistence", **metrics(rows))],
        "start": rows[0]["date"],
        "end": rows[-1]["date"],
    }
