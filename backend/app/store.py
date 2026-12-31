import hashlib
import json
import os
import sqlite3
import uuid
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path

import pandas as pd

from .market import prepare

ROOT = Path(
    os.environ.get("SAHM_HOME", Path(__file__).resolve().parents[2] / "artifacts")
)


def connect():
    ROOT.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(ROOT / "catalog.db", timeout=10, isolation_level=None)
    db.execute(
        "CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, kind TEXT, meta TEXT)"
    )
    return db


def save(kind, meta):
    with closing(connect()) as db:
        db.execute(
            "INSERT INTO items VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET meta=excluded.meta",
            (meta["id"], kind, json.dumps(meta, allow_nan=False)),
        )


def one(kind, key):
    with closing(connect()) as db:
        row = db.execute(
            "SELECT meta FROM items WHERE kind=? AND id=?", (kind, key)
        ).fetchone()
    if not row:
        raise ValueError("شناسه در فهرست موجود نیست.")
    return json.loads(row[0])


def items(kind):
    with closing(connect()) as db:
        return [
            json.loads(row[0])
            for row in db.execute(
                "SELECT meta FROM items WHERE kind=? ORDER BY rowid DESC", (kind,)
            )
        ]


def now():
    return datetime.now(UTC).isoformat()


def create_dataset(req, raw):
    df, quality = prepare(raw, req)
    key = uuid.uuid4().hex
    directory = ROOT / key
    directory.mkdir(parents=True)
    if req.source == "CSV":
        (directory / "raw.csv").write_bytes(req.csv.encode("utf-8"))
    else:
        raw.to_csv(directory / "raw.csv", index=False)
    df.to_parquet(directory / "daily.parquet")
    meta = req.model_dump(mode="json", exclude={"csv", "confirm_download"})
    meta.update(
        daily_hash=hashlib.sha256(
            (directory / "daily.parquet").read_bytes()
        ).hexdigest(),
        requested_start=meta["start"],
        requested_end=meta["end"],
        start=str(df.index[0].date()),
        end=str(df.index[-1].date()),
        id=key,
        quality=quality,
        created=now(),
        currency="USD",
        calendar="XNYS",
        timezone="America/New_York",
        fingerprint=hashlib.sha256((directory / "raw.csv").read_bytes()).hexdigest(),
    )
    save("dataset", meta)
    return meta


def load(key):
    meta = one("dataset", key)
    file = ROOT / meta["id"] / "daily.parquet"
    if (
        not file.is_file()
        or hashlib.sha256(file.read_bytes()).hexdigest() != meta["daily_hash"]
    ):
        raise ValueError("فایل داده تغییر کرده است. نسخه تازه‌ای وارد کنید.")
    return pd.read_parquet(file)


def result(key):
    run = one("run", key)
    if run["status"] != "completed":
        raise ValueError("آزمایش کامل نشده است.")
    return json.loads((ROOT / run["id"] / "results.json").read_text())
