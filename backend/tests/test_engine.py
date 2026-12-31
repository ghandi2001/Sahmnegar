import numpy as np
import pytest
import torch
from test_pipeline import sample

from backend.app.engine import LSTM, VanillaRNN, train_fold
from backend.app.experiment import Config, estimate, splits
from backend.app.market import features


@pytest.mark.parametrize("name,model", [("RNN", VanillaRNN), ("LSTM", LSTM)])
def test_tiny_model(name, model, tmp_path):
    torch.set_num_threads(1)
    cfg = Config(
        dataset="0" * 32,
        model=name,
        mode="test",
        length=7,
        hidden=16,
        batch=64,
        epochs=1,
    )
    raw = sample(140).set_index("Date")
    df = features(raw)
    assert estimate(raw, cfg)["parameters"] == sum(
        p.numel() for p in model(cfg).parameters()
    )
    split = splits(df, cfg)[0]
    rows, log, forecast = train_fold(
        cfg, df, split, tmp_path, 1, lambda *args: None, lambda: None
    )
    assert log["best_epoch"] == 1
    assert len(rows) == len(split.score) and np.isfinite(forecast["predicted"])
    assert forecast["date"] > rows[-1]["date"]
    with pytest.raises(InterruptedError):
        train_fold(
            cfg,
            df,
            split,
            tmp_path,
            1,
            lambda *args: None,
            lambda: (_ for _ in ()).throw(InterruptedError()),
        )


def test_resume_at_epoch(tmp_path):
    torch.set_num_threads(1)
    cfg = Config(
        dataset="0" * 32,
        model="RNN",
        mode="test",
        length=7,
        hidden=16,
        batch=64,
        epochs=2,
        dropout=0.2,
    )
    df = features(sample(140).set_index("Date"))
    s = splits(df, cfg)[0]

    def interrupt(*args):
        raise InterruptedError

    with pytest.raises(InterruptedError):
        train_fold(cfg, df, s, tmp_path, 1, interrupt, lambda: None)
    resumed = train_fold(cfg, df, s, tmp_path, 1, lambda *a: None, lambda: None)
    fresh = tmp_path / "fresh"
    fresh.mkdir()
    assert resumed == train_fold(cfg, df, s, fresh, 1, lambda *a: None, lambda: None)
