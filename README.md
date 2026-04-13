# Advanced Trading Strategy & Indicator Lab

Full-stack platform for strategy development, custom indicators, backtesting, chart overlays, and universe scanning across 500 Indian stocks fetched from yfinance.

## Project Status
Active

## Stack
- Frontend: React + Tailwind + TradingView Lightweight Charts
- Backend: FastAPI (Python)
- Data: India mode (`yfinance` + NIFTY500) and Crypto mode (`Binance` public OHLCV via `ccxt`)

## Run Backend
```bash
python -m pip install -r backend/requirements.txt
uvicorn app.main:app --reload --app-dir backend --port 8001
```

## Data Collector (Low-Timeframe History)
```bash
python backend/collector_main.py --mode crypto --timeframe 1m --period 1d --limit-symbols 50
```
This appends/upserts bars into `backend/storage/market_data.db` so you can build long-term intraday history incrementally for both India and Crypto modes.

## External Strategy Services (Multi-Factor + Sector)
- Configure optional service URLs:
  - `MULTIFACTOR_SERVICE_URL` (default: `http://127.0.0.1:8501`)
  - `SECTOR_SERVICE_URL` (default: `http://127.0.0.1:8502`)
- Main API endpoint: `GET /api/signals/aggregate?mode=india&symbol=RELIANCE.NS&interval=1d&period=1y`
- If services are unreachable, the platform automatically falls back to deterministic mock signals for demo continuity.

## Run Frontend
```bash
cd frontend
npm install
npm run dev
```
Frontend runs on `http://localhost:4444` and calls backend at `http://127.0.0.1:8001`.

## Run / Test
```bash
python -m pytest -q backend/tests
npm --prefix frontend run test
```

## API Endpoints
- `GET /api/stocks`
- `GET /api/timeframes`
- `GET /api/stocks/{symbol}/ohlcv`
- `GET /api/stocks/all-ohlcv`
- `POST /api/strategy/run`
- `POST /api/scanner`

## Architecture
- `backend/app/data` mock stock universe
- `backend/app/indicators` built-in indicators library
- `backend/app/strategy` AST-safe parser + strategy engine
- `backend/app/backtest` metrics and trade simulation
- `backend/app/scanner` multi-stock scanner
- `frontend/src/components` UI modules

