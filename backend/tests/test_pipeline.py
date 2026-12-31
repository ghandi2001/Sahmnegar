from typing import ClassVar

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend.app import store
from backend.app.experiment import Config, compare, metrics, records, splits, windows
from backend.app.main import app
from backend.app.market import ImportRequest, calendar, features, next_day, prepare


def sample(n=280):
    index = calendar().sessions_in_range("2021-01-04", "2023-12-01")[:n]
    c = np.arange(n) * 0.05 + 100 + np.sin(np.arange(n))
    return pd.DataFrame(
        {
            "Date": index,
            "Open": c,
            "High": c + 1,
            "Low": c - 1,
            "Close": c,
            "Volume": 100,
        }
    )


def request(df):
    return ImportRequest(
        symbol="TEST",
        start=df.Date.min().date(),
        end=df.Date.max().date(),
        source="CSV",
    )


def settings(**kwargs):
    return Config(dataset="a" * 32, model="RNN", **kwargs)


def test_quality():
    raw = sample()
    req = request(raw)
    raw.loc[1, "High"] = 0
    raw.loc[2, "Close"] = np.nan
    frame, q = prepare(pd.concat([raw.drop(5), raw.tail(1)]), req)
    assert q["duplicates"] == 1 and len(q["gaps"]) == 1 and len(q["invalid"]) == 1
    assert q["missing"]["Close"] == 2
    assert features(frame).SMA5.iloc[8] != features(frame).SMA5.iloc[8]
    with pytest.raises(ValueError):
        prepare(pd.concat([raw, raw.tail(1).assign(Close=1)]), req)
    assert next_day("2024-05-24") == "2024-05-28"


@pytest.mark.parametrize("length", [7, 14, 30, 60])
def test_leakage(length):
    df = features(sample().set_index("Date"))
    cfg = settings(length=length, columns=["Close", "SMA20"])
    s = splits(df, cfg)[0]
    get, x, y, _ = windows(df, s, cfg)
    X, Y = get(s.train)
    assert X.shape == (len(s.train), length, 2) and Y.shape == (len(s.train), 1)
    np.testing.assert_allclose(
        y.inverse_transform(Y).ravel(), df.Close.iloc[s.train], rtol=1e-6
    )
    np.testing.assert_allclose(
        x.inverse_transform(X[0])[:, 0],
        df.Close.iloc[s.train[0] - length : s.train[0]],
        rtol=1e-6,
    )
    assert s.train[-1] < s.valid[0] and s.train[0] == 79
    df.loc[df.index[s.valid[0] :], "Close"] *= 100
    get2, x2, y2, _ = windows(features(df), s, cfg)
    np.testing.assert_equal(get2(s.train)[0], X)
    np.testing.assert_equal(x.mean_, x2.mean_)
    np.testing.assert_equal(y.mean_, y2.mean_)


def test_gaps_and_folds():
    raw = sample(500).set_index("Date")
    raw.iloc[300] = np.nan
    df = features(raw)
    folds = splits(df, settings(mode="walk"))
    assert len(folds) == 3 and folds[-1].score[-1] < 425
    for s in folds:
        assert s.train[-1] < s.valid[0] <= s.valid[-1] < s.score[0]
        assert not any(300 <= i <= 360 for i in s.score)


def test_scores():
    rows = [
        {"previous": a, "actual": b, "predicted": a}
        for a, b in [(101, 105), (105, 107), (107, 106)]
    ]
    m = metrics(rows)
    assert m["rmse"] == pytest.approx(np.sqrt(7)) and m["mae"] == pytest.approx(7 / 3)
    assert m["coverage"] == m["skill"] == 0
    m = metrics([{"actual": 100, "previous": 100, "predicted": 105}])
    assert m["skill"] is None and not m["under5"]
    df = features(sample().set_index("Date"))
    cfg = settings(mode="test")
    s = splits(df, cfg)[0]
    rows = records(df, s, df.Close.iloc[s.score], 1)
    a = {"rows": rows, "config": cfg.model_dump()}
    b = {"rows": rows, "config": {**a["config"], "model": "LSTM"}}
    assert compare([a, b])["scores"][1]["mae"] == 0
    with pytest.raises(ValueError):
        compare([a, dict(b, rows=rows[1:])])


def test_api(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "ROOT", tmp_path)
    client = TestClient(app, headers={"x-sahmnegar": "local"})
    raw = sample()
    req = request(raw).model_dump(mode="json")
    assert (
        client.post("/api/datasets", json={**req, "source": "Yahoo"}).status_code == 422
    )
    result = client.post("/api/datasets", json={**req, "csv": raw.to_csv(index=False)})
    assert result.status_code == 200, result.text
    key = result.json()["id"]
    cfg = {**settings().model_dump(), "dataset": key}
    assert len(client.get(f"/api/datasets/{key}").json()) == 280
    assert client.post("/api/estimate", json=cfg).json()["steps"] > 0
    assert client.post("/api/runs", json={"config": cfg}).status_code == 403
    assert client.get("/api/state").json()["runs"] == []


def test_persistence_matches_all_lookbacks():
    from backend.app.experiment import persistence

    raw = sample(400).set_index("Date")
    a, b = [persistence(raw, settings(length=n, mode="walk")) for n in (7, 60)]
    assert a == b
    assert {r["fold"] for r in a["rows"]} == {1, 2, 3}
    assert all(r["previous"] == r["predicted"] for r in a["rows"])


def test_partial_history_preserves_internal_gap():
    raw = sample(170)
    req = request(raw)
    df, q = prepare(raw.iloc[10:150].drop(80), req)
    assert len(df) == 140 and q["gaps"] == [str(raw.Date[80].date())]
    assert q["sessions"] == 140


def test_provider_contract_offline(monkeypatch):
    import yfinance

    from backend.app.market import fetch

    class Stub:
        history_metadata: ClassVar = {
            "exchangeTimezoneName": "America/New_York",
            "instrumentType": "EQUITY",
            "currency": "USD",
        }

        def history(self, **params):
            assert params["end"] == "2021-01-08"
            assert params["actions"] and not params["auto_adjust"]
            return sample(4).set_index("Date").tz_localize("America/New_York")

    monkeypatch.setattr(yfinance, "Ticker", lambda _: Stub())
    cfg = request(sample(4)).model_copy(
        update={"source": "Yahoo", "confirm_download": True}
    )
    df, q = prepare(fetch(cfg), cfg)
    assert q["valid"] == 4 and df.index.tz is None


def test_feature_set_and_snapshot_guards(tmp_path, monkeypatch):
    monkeypatch.setattr(store, "ROOT", tmp_path)
    raw = sample(170)
    from backend.app.market import FEATURES

    assert features(raw.set_index("Date"))[FEATURES].iloc[-1].notna().all()
    req = request(raw).model_copy(update={"csv": raw.to_csv(index=False)})
    key = store.create_dataset(req, raw)["id"]
    (tmp_path / key / "daily.parquet").write_bytes(b"modified")
    with pytest.raises(ValueError):
        store.load(key)
