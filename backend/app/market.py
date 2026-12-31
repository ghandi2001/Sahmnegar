"""One US stock per immutable snapshot. Index by exchange session, never row number."""

from datetime import date, timedelta
from functools import lru_cache
from io import StringIO
from typing import Literal
from zoneinfo import ZoneInfo

import exchange_calendars as xc
import numpy as np
import pandas as pd
from pydantic import BaseModel, Field, StrictBool, model_validator

OHLC = ["Open", "High", "Low", "Close"]
RAW = [*OHLC, "Volume"]
EXTRA = ["AdjClose", "Dividends", "StockSplits"]
INDICATORS = [
    "SMA5",
    "SMA20",
    "EMA12",
    "Return",
    "LogReturn",
    "Momentum10",
    "RSI14",
    "Volatility20",
    "VolumeChange",
    "Range",
]
FEATURES = RAW + INDICATORS


class ImportRequest(BaseModel):
    symbol: str = Field(pattern=r"^[A-Z][A-Z0-9.-]{0,11}$")
    start: date
    end: date
    source: Literal["CSV", "Yahoo"]
    basis: Literal["close", "adjusted"] = "close"
    csv: str | None = Field(None, max_length=8_000_000)
    confirm_download: StrictBool = False

    @model_validator(mode="after")
    def dates(self):
        today = pd.Timestamp.now(tz="America/New_York").date()
        if not date(1990, 1, 1) <= self.start <= self.end <= today:
            raise ValueError("بازه باید از سال ۱۹۹۰ تا امروز باشد.")
        return self


@lru_cache
def calendar():
    return xc.get_calendar(
        "XNYS", start="1990-01-01", end=f"{date.today().year + 2}-12-31"
    )


def next_day(day):
    return calendar().next_session(pd.Timestamp(day)).date().isoformat()


def fetch(req):
    if req.source == "CSV":
        if not req.csv:
            raise ValueError("فایل CSV را انتخاب کنید.")
        return pd.read_csv(
            StringIO(req.csv), dtype=str, keep_default_na=False, na_values=[""]
        )
    if not req.confirm_download:
        raise ValueError("دریافت داده نیاز به تأیید دارد.")
    import yfinance as yf

    ticker = yf.Ticker(req.symbol)
    hist = ticker.history(
        start=str(req.start),
        end=str(req.end + timedelta(days=1)),
        interval="1d",
        auto_adjust=False,
        back_adjust=False,
        actions=True,
        keepna=True,
        repair=False,
        raise_errors=True,
    )
    meta = ticker.history_metadata
    if (
        meta.get("currency") != "USD"
        or meta.get("exchangeTimezoneName") != "America/New_York"
        or meta.get("instrumentType") != "EQUITY"
    ):
        raise ValueError("فقط سهام بازار آمریکا با واحد دلار پشتیبانی می‌شود.")
    hist.index = hist.index.tz_convert(ZoneInfo("America/New_York")).tz_localize(None)
    return hist.reset_index()


def prepare(frame, req):
    names = {k.lower(): k for k in ["Date", "Symbol", *RAW, *EXTRA]}
    frame = frame.rename(
        columns=lambda k: names.get(k.strip().lower().replace(" ", ""), k)
    )
    if frame.columns.duplicated().any() or not {"Date", *RAW}.issubset(frame):
        raise ValueError("ستون‌های Date, Open, High, Low, Close, Volume را بررسی کنید.")
    if "Symbol" in frame:
        frame = frame[frame.Symbol.str.strip().str.upper() == req.symbol]
    frame = frame.copy()
    frame["Date"] = pd.to_datetime(frame.Date, format="%Y-%m-%d", errors="coerce")
    if frame.Date.isna().any():
        raise ValueError("تاریخ نامعتبر است. قالب مورد انتظار YYYY-MM-DD است.")
    frame = frame.set_index("Date").sort_index().loc[str(req.start) : str(req.end)]
    cal = calendar()
    sessions = cal.sessions_in_range(str(req.start), str(req.end))
    now = pd.Timestamp.now(tz="UTC")
    if len(sessions) and cal.session_close(sessions[-1]) >= now:
        sessions = sessions[:-1]
    cols = RAW + [k for k in EXTRA if k in frame]
    numeric = (
        frame[cols]
        .apply(pd.to_numeric, errors="coerce")
        .replace([np.inf, -np.inf], np.nan)
    )
    repeats = numeric.index.duplicated()
    if (numeric.groupby(level=0).nunique(dropna=False) > 1).any().any():
        raise ValueError("داده‌های متناقض برای یک تاریخ تکراری یافت شد.")
    unique = numeric[~repeats]
    observed = sessions.intersection(unique.index)
    if observed.empty:
        raise ValueError("در بازه انتخابی داده معاملاتی یافت نشد.")
    # Keep internal gaps, but do not assume the stock was listed outside provider coverage.
    sessions = sessions[(sessions >= observed[0]) & (sessions <= observed[-1])]
    gaps = sessions.difference(unique.index)
    df = unique.reindex(sessions)
    missing = df[RAW].isna().sum()
    invalid = (
        (df[OHLC] <= 0).any(axis=1)
        | (df.High < df[OHLC].max(axis=1))
        | (df.Low > df[OHLC].min(axis=1))
        | (df.Volume < 0)
        | (df.Volume % 1 != 0)
    )
    invalid &= df[RAW].notna().all(axis=1)
    df.loc[invalid, RAW] = np.nan
    if df[RAW].dropna().empty:
        raise ValueError("رکورد معاملاتی معتبر در این بازه یافت نشد.")

    def dates(index):
        return index.strftime("%Y-%m-%d").tolist()

    quality = {
        "sessions": len(df),
        "valid": len(df[RAW].dropna()),
        "gaps": dates(gaps),
        "duplicates": int(repeats.sum()),
        "invalid": dates(df.index[invalid]),
        "off_session": dates(unique.index.difference(sessions)),
        "missing": missing.to_dict(),
        "incomplete": dates(df.index[df[RAW].isna().any(axis=1)]),
    }
    df.index.name = "Date"
    return df, quality


def features(df):
    # Restart every rolling calculation after an unusable session.
    out = df.copy()
    out.loc[out[RAW].isna().any(axis=1), RAW] = np.nan
    c = out.Close
    out["SMA5"] = c.rolling(5).mean()
    out["SMA20"] = c.rolling(20).mean()
    out["EMA12"] = c.groupby(c.isna().cumsum()).transform(
        lambda s: s.ewm(span=12, adjust=False, min_periods=12).mean()
    )
    out["Return"] = c.pct_change(fill_method=None)
    out["LogReturn"] = np.log(c).diff()
    out["Momentum10"] = c.pct_change(10, fill_method=None).where(
        c.rolling(11).count() == 11
    )
    gains = c.diff().clip(lower=0).rolling(14).mean()
    losses = -c.diff().clip(upper=0).rolling(14).mean()
    out["RSI14"] = (100 * gains / (gains + losses)).mask((gains + losses) == 0, 50)
    out["Volatility20"] = out.LogReturn.rolling(20).std()
    out["VolumeChange"] = out.Volume.pct_change(fill_method=None)
    out["Range"] = (out.High - out.Low) / c
    return out.replace([np.inf, -np.inf], np.nan)
