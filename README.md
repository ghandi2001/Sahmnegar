# سهم‌نگار · SahmNegar

A local Persian RTL stock forecasting lab. The dashboard starts empty. No market data or example results ship with the project. Its forecasts are educational estimates and carry no guarantee or investment recommendation.

## Open the app

From the repository root, with the installed virtual environment and frontend build on this Mac, run

```sh
.venv/bin/python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

Open [the dashboard](http://127.0.0.1:8000) or [the API explorer](http://127.0.0.1:8000/docs). Use one server process. This personal workstation app has no user authentication and should stay on loopback. The server never schedules downloads, benchmarks or training at startup. The confirmation controls are intentional.

## Rebuild on another workstation

Tested with Python 3.13 and Node 26 on Apple Silicon. The Python lock file records the versions installed on this machine. Use the compatible ranges in `backend/requirements.in` to resolve a different platform if needed.

```sh
python3.13 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
cd frontend
npm ci
npm run build
cd ..
```

For hot reload, run the API as above and use `npm run dev` from `frontend/` in a second terminal. Vite proxies local API traffic to port 8000. Restart the backend after the first production build. The application uses local Vazirmatn fonts, shadcn/ui with Radix primitives and the shadcn Chart integration with Recharts.

## First study

1. Choose **افزودن نماد**. Supply an authorized CSV of US equity daily bars in USD, or review the per-symbol Yahoo confirmation. This installation has no bundled quotes. CSV is the default. Yahoo uses the unofficial yfinance client and requires access rights. It can fail or change independently of the app.
2. Select one symbol per snapshot. CSV needs `Date,Open,High,Low,Close,Volume` and ISO dates. Include `Symbol` for multi-symbol files. Headers are case-insensitive. The dashboard accepts files up to 8 MB. Check the original file and selected ticker before import. The complete input CSV is retained locally, including unselected rows. Select the adjusted basis only if all OHLC columns already use that basis.
3. Review **داده‌های تاریخی** for holes, duplicates and invalid sessions. The app uses the XNYS calendar for US regular-session equities and trims outside observed coverage. The import range fixes the experiment snapshot. Later date filters change the view, while a different training interval requires a separate snapshot.
4. Choose **مهندسی ویژگی‌ها**. Start with Close only. **آموزش مدل** offers an independent persistence benchmark. Choose validation first. Use a year or more of continuous daily history to allow for rolling feature warm-up and 60-session eligibility.
5. Press **شروع آموزش** to inspect the CPU workload, split dates and upper bounds on optimizer updates. Confirm separately to launch one CPU worker. RAM also depends on the runtime, gradients, optimizer and hidden states. No runtime guarantee is made. Stop gracefully with **توقف آموزش**. The resume button continues from the last full epoch with the recorded settings. Download the best checkpoint from **ذخیره مدل**.
6. Repeat for the other architecture with the same snapshot and feature order. Reserve **آزمون نهایی** for frozen configurations. Only a completed test run with a usable final sequence produces a next-session forecast. Verify the origin and target dates because a historical snapshot may end well before today.
7. In **مقایسه مدل‌ها**, select the experiment IDs, split and volatility group. In **گزارش عملکرد**, review all stocks, optionally limit to shared dates, and export a Persian Markdown report or JSON with predictions. Exports contain the entire selected run. The report date filters only affect the dashboard.

## Engineering map

- `backend/app/market.py` handles providers, session index, quality checks and trailing indicators.
- `backend/app/experiment.py` handles splits, sequences, training-only scaling, persistence and evaluation.
- `backend/app/engine.py` implements both independent PyTorch models and the separate job process.
- `backend/app/main.py`, `store.py` and `report.py` provide the local API, catalog and report generation.
- `frontend/src/` contains the eight pages, filters, charts, controls and shadcn/ui components.
- [Experimental protocol](docs/methods.md) explains the math, validation strategy and limitations. [Scientific report outline](docs/report-outline.md) is a writing guide.

By default, `artifacts/catalog.db` stores metadata, and UUID directories hold CSV snapshots, validated Parquet, JSON, worker logs and per-fold PyTorch checkpoints. Keep the catalog and its directories together. Set `SAHM_HOME` to use an isolated absolute storage directory. Only local worker-generated checkpoints are loaded. The dashboard serves completed run outputs and never loads arbitrary uploaded models.

## Verification

```sh
.venv/bin/ruff check backend
.venv/bin/python -m pytest -q backend/tests
cd frontend
npm run build
npm test
```

The Python tests and Playwright suite run on synthetic data and temporary storage. The browser suite uses installed Chrome on this Mac and an isolated backend on port 18421. It exercises tiny CPU runs and does not request real quotes. Real data, model accuracy, the five-dollar assignment threshold and provider availability are separate empirical checks.
