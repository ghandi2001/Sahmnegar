import json
import os
import subprocess
import sys
import uuid
from pathlib import Path
from threading import Lock, Thread

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, StrictBool
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import store
from .experiment import Config, compare, estimate, persistence
from .market import FEATURES, ImportRequest, features, fetch

app = FastAPI(title="SahmNegar")
app.add_middleware(
    TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1", "testserver"]
)
lock = Lock()


@app.exception_handler(ValueError)
async def problem(request: Request, e):
    return JSONResponse(status_code=422, content={"detail": str(e)[:300]})


@app.exception_handler(RequestValidationError)
async def invalid(request: Request, e):
    error = e.errors()[0]
    return JSONResponse(
        status_code=422,
        content={"detail": f"ورودی نامعتبر • {error['loc'][-1]} • {error['msg']}"},
    )


@app.middleware("http")
async def local_only(request: Request, call_next):
    if request.method == "POST" and request.headers.get("x-sahmnegar") != "local":
        return JSONResponse(
            status_code=403, content={"detail": "درخواست محلی لازم است."}
        )
    return await call_next(request)


@app.get("/api/v1/health")
def health():
    return {"ok": True}


PROVIDERS = {
    "CSV": {
        "name": "CSV / Kaggle",
        "network": False,
        "fields": ["Date", "Open", "High", "Low", "Close", "Volume"],
        "currency": "USD",
    },
    "Yahoo": {
        "name": "Yahoo Finance",
        "network": True,
        "requires_confirmation": True,
        "currency": "USD",
        "auto_adjust": False,
        "interval": "1d",
        "actions": True,
    },
}


@app.get("/api/v1/providers")
def providers():
    return PROVIDERS


@app.get("/api/v1/providers/{name}")
def provider(name: str):
    if name not in PROVIDERS:
        raise HTTPException(404, "منبع پیدا نشد.")
    return PROVIDERS[name]


@app.post("/api/baseline")
def baseline(cfg: Config):
    return persistence(store.load(cfg.dataset), cfg)


@app.get("/api/state")
def state():
    runs = store.items("run")
    for run in runs:
        if (
            run["status"] in ("running", "queued")
            and (store.ROOT / run["id"] / "stop").exists()
        ):
            run["status"] = "stopping"
    return {"datasets": store.items("dataset"), "runs": runs, "features": FEATURES}


@app.post("/api/datasets")
def dataset(req: ImportRequest):
    if req.source == "Yahoo" and req.basis != "close":
        raise ValueError("برای یاهو از قیمت پایانی استفاده کنید.")
    try:
        raw = fetch(req)
    except ValueError:
        raise
    except Exception as e:
        raise HTTPException(
            422, "خواندن داده ممکن نشد. نماد، مجوز دسترسی و قالب داده را بررسی کنید."
        ) from e
    return store.create_dataset(req, raw)


@app.get("/api/datasets/{key}")
def history(key: str):
    df = features(store.load(key)).reset_index()
    df["Date"] = df["Date"].dt.strftime("%Y-%m-%d")
    return json.loads(df.to_json(orient="records"))


@app.post("/api/estimate")
def cost(cfg: Config):
    return estimate(store.load(cfg.dataset), cfg)


class Launch(BaseModel):
    config: Config
    confirm_training: StrictBool = False
    resume_id: str | None = None


def watch(proc, key):
    proc.wait()
    item = store.one("run", key)
    if item["status"] in ("queued", "running"):
        item.update(status="failed", error="پردازش متوقف شد.", finished=store.now())
        store.save("run", item)


@app.post("/api/runs")
def start(body: Launch):
    if not body.confirm_training:
        raise HTTPException(403, "آموزش نیاز به تأیید دارد.")
    cfg = body.config
    budget = cost(cfg)
    with lock:
        if any(x["status"] in ("queued", "running") for x in store.items("run")):
            raise HTTPException(409, "ابتدا آموزش جاری را متوقف کنید.")
        if body.resume_id:
            item = store.one("run", body.resume_id)
            if item["status"] != "stopped" or item["config"] != cfg.model_dump():
                raise HTTPException(
                    409, "فقط آموزش متوقف‌شده با همان تنظیمات ادامه پیدا می‌کند."
                )
            key = item["id"]
            folder = store.ROOT / key
            (folder / "stop").unlink(missing_ok=True)
            item.pop("finished", None)
            item.update(status="queued", resumed=store.now())
        else:
            key = uuid.uuid4().hex
            folder = store.ROOT / key
            folder.mkdir()
            item = {
                "id": key,
                "config": cfg.model_dump(),
                "created": store.now(),
                "estimate": budget,
                "status": "queued",
            }
        store.save("run", item)
        try:
            with (folder / "worker.log").open("w") as log:
                proc = subprocess.Popen(
                    [sys.executable, "-m", "backend.app.engine", key],
                    cwd=Path(__file__).resolve().parents[2],
                    env={**os.environ, "SAHM_HOME": str(store.ROOT.resolve())},
                    stdout=log,
                    stderr=subprocess.STDOUT,
                )
            Thread(target=watch, args=(proc, key), daemon=True).start()
        except OSError:
            item.update(status="failed", error="اجرای پردازش ممکن نشد.")
            store.save("run", item)
            raise
        return item


@app.post("/api/runs/{key}/stop")
def stop(key: str):
    item = store.one("run", key)
    if item["status"] in ("queued", "running"):
        (store.ROOT / item["id"] / "stop").touch()
    return {"ok": True}


@app.get("/api/runs/{key}")
def results(key: str):
    return store.result(key)


@app.get("/api/runs/{key}/model/{fold}")
def checkpoint(key: str, fold: int):
    item = store.one("run", key)
    if item["status"] != "completed" or not 1 <= fold <= item["estimate"]["folds"]:
        raise ValueError("مدل ذخیره‌شده در دسترس نیست.")
    return FileResponse(
        store.ROOT / item["id"] / f"best-{fold}.pt",
        filename=f"{item['config']['model']}-{key}-{fold}.pt",
    )


@app.get("/api/compare")
def comparison(ids: str, start: str = "", end: str = "9999", regime: str = "all"):
    keys = ids.split(",")
    if len(keys) > 2:
        raise ValueError("حداکثر دو مدل را انتخاب کنید.")
    runs = [store.result(key) for key in keys]
    if len({r["config"]["model"] for r in runs}) != len(runs):
        raise ValueError("از هر معماری یک مدل را انتخاب کنید.")
    return compare(runs, start, end or "9999", regime)


@app.get("/api/runs/{key}/report")
def report(key: str):
    from .report import markdown

    return Response(
        markdown(store.one("run", key), store.result(key)),
        media_type="text/markdown",
        headers={"Content-Disposition": f'attachment; filename="sahmnegar-{key}.md"'},
    )


@app.get("/api/portfolio")
def portfolio(
    start: str = "",
    end: str = "9999",
    regime: str = "all",
    mode: str = "test",
    shared: bool = False,
):
    rows = []
    results = []
    for run in store.items("run"):
        if run["status"] != "completed" or run["config"]["mode"] != mode:
            continue
        result = store.result(run["id"])
        results.append((run["id"], result))
    if shared and results:
        dates = set.intersection(
            *[
                {p["date"] for p in item["rows"] if regime in ("all", p["regime"])}
                for _, item in results
            ]
        )
        for _, item in results:
            item["rows"] = [p for p in item["rows"] if p["date"] in dates]
    for key, result in results:
        output = compare([result], start, end or "9999", regime)
        if output["rows"]:
            rows.append(
                {
                    "id": key,
                    "symbol": result["dataset"]["symbol"],
                    "basis": result["dataset"]["basis"],
                    "start": output["rows"][0]["date"],
                    "end": output["rows"][-1]["date"],
                    "scores": output["scores"],
                }
            )
    return rows


dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
if dist.is_dir():
    app.mount("/", StaticFiles(directory=dist, html=True), name="dashboard")
