from functools import lru_cache
from typing import Dict, List

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from app.backtest.engine import run_backtest
from app.data.collector import run_collection_once
from app.data.providers import DataProviderRegistry, MarketMode
from app.integrations.signal_services import aggregate_external_signals, proxy_external
from app.scanner.engine import scan_universe
from app.schemas import ScannerRequest, StrategyRunRequest, StrategyRunResponse
from app.strategy.engine import run_strategy

app = FastAPI(title="Advanced Trading Strategy & Indicator Lab")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@lru_cache(maxsize=1)
def _providers() -> DataProviderRegistry:
    return DataProviderRegistry()


def _ensure_mode(mode: str) -> MarketMode:
    value = (mode or "india").strip().lower()
    if value not in {"india", "crypto"}:
        raise HTTPException(status_code=400, detail="mode must be 'india' or 'crypto'")
    return value  # type: ignore[return-value]


@app.get("/api/stocks")
def stocks(mode: str = "india"):
    safe_mode = _ensure_mode(mode)
    symbols = _providers().get_symbols(safe_mode, 500)
    return {
        "mode": safe_mode,
        "count": len(symbols),
        "symbols": symbols,
        "source": _providers().source(safe_mode),
        "timeframes": _providers().timeframes(safe_mode),
    }


@app.get("/api/stocks/all-ohlcv")
def all_ohlcv(mode: str = "india", interval: str = "1d", period: str = "1y"):
    safe_mode = _ensure_mode(mode)
    symbols = _providers().get_symbols(safe_mode, 500)
    data = _providers().fetch_all_ohlcv(safe_mode, interval=interval, period=period)
    return {
        "mode": safe_mode,
        "count": len(symbols),
        "interval": interval,
        "period": period,
        "stocks": [
            {
                "symbol": symbol,
                "ohlcv": data.get(symbol, []),
            }
            for symbol in symbols
        ],
    }


@app.get("/api/stocks/{symbol}/ohlcv")
def ohlcv(symbol: str, mode: str = "india", interval: str = "1d", period: str = "1y"):
    safe_mode = _ensure_mode(mode)
    symbols = _providers().get_symbols(safe_mode, 500)
    if symbol not in symbols:
        raise HTTPException(status_code=404, detail=f"Symbol not found in {safe_mode} universe")
    return _providers().fetch_symbol_ohlcv(safe_mode, symbol, interval=interval, period=period)


@app.get("/api/timeframes")
def timeframes(mode: str = "india"):
    safe_mode = _ensure_mode(mode)
    return _providers().timeframes(safe_mode)


@app.post("/api/strategy/run", response_model=StrategyRunResponse)
def strategy_run(req: StrategyRunRequest):
    safe_mode = _ensure_mode(req.mode)
    symbols = _providers().get_symbols(safe_mode, 500)
    if req.symbol not in symbols:
        raise HTTPException(status_code=404, detail=f"Symbol not found in {safe_mode} universe")
    candles = _providers().fetch_symbol_ohlcv(safe_mode, req.symbol, interval=req.interval, period=req.period)
    if not candles:
        raise HTTPException(
            status_code=422,
            detail=(
                f"No OHLCV data for {req.symbol} ({req.interval}/{req.period}). "
                "Try interval=1d and period=1y, or pick a different symbol."
            ),
        )
    signals, custom_values = run_strategy(candles, req.strategy_code, req.indicator_code or "")
    trades, metrics, curve = run_backtest(signals, req.initial_capital)
    return StrategyRunResponse(
        symbol=req.symbol,
        candles=candles,
        signals=signals,
        trades=trades,
        metrics=metrics,
        equity_curve=curve,
        custom_indicator_values=custom_values,
    )


@app.post("/api/scanner")
def scanner(req: ScannerRequest):
    safe_mode = _ensure_mode(req.mode)
    universe: Dict[str, List] = _providers().fetch_all_ohlcv(safe_mode, interval=req.interval, period=req.period)
    return {"results": scan_universe(universe, req.strategy_code, req.indicator_code or "")}


@app.get("/api/modes")
def modes():
    return {
        "modes": [
            {"id": "india", "label": "India (NIFTY 500)"},
            {"id": "crypto", "label": "Crypto (Binance USDT Spot)"},
        ]
    }


@app.post("/api/collector/run-once")
def collector_run_once(mode: str = "india", timeframe: str = "1m", period: str = "1d", limit_symbols: int = 50):
    safe_mode = _ensure_mode(mode)
    summary = run_collection_once(mode=safe_mode, timeframe=timeframe, period=period, limit_symbols=limit_symbols)
    return summary.__dict__


@app.get("/api/signals/aggregate")
def signals_aggregate(symbol: str, mode: str = "india", interval: str = "1d", period: str = "1y"):
    safe_mode = _ensure_mode(mode)
    symbols = _providers().get_symbols(safe_mode, 500)
    if symbol not in symbols:
        raise HTTPException(status_code=404, detail=f"Symbol not found in {safe_mode} universe")
    return aggregate_external_signals(mode=safe_mode, symbol=symbol, interval=interval, period=period)


@app.get("/api/external/{provider}/settings/schema")
def external_settings_schema(provider: str):
    return proxy_external(provider, "GET", "/api/settings/schema")


@app.get("/api/external/{provider}/settings/current")
def external_settings_current(provider: str):
    return proxy_external(provider, "GET", "/api/settings/current")


@app.post("/api/external/{provider}/settings/apply")
def external_settings_apply(provider: str, payload: Dict):
    return proxy_external(provider, "POST", "/api/settings/apply", payload)


@app.post("/api/external/{provider}/signals")
def external_signals(provider: str, payload: Dict):
    return proxy_external(provider, "POST", "/api/signals", payload)


@app.post("/api/external/{provider}/backtest/run")
def external_backtest(provider: str, payload: Dict):
    return proxy_external(provider, "POST", "/api/backtest/run", payload, timeout_s=1800)


@app.post("/api/external/{provider}/backtest/portfolio/run")
def external_backtest_portfolio(provider: str, payload: Dict):
    return proxy_external(provider, "POST", "/api/backtest/portfolio/run", payload, timeout_s=1800)


@app.post("/api/external/{provider}/backtest/start")
def external_backtest_start(provider: str, payload: Dict):
    return proxy_external(provider, "POST", "/api/backtest/start", payload, timeout_s=30)


@app.get("/api/external/{provider}/backtest/jobs/{job_id}")
def external_backtest_job(provider: str, job_id: str):
    return proxy_external(provider, "GET", f"/api/backtest/jobs/{job_id}", None, timeout_s=30)


@app.post("/api/external/{provider}/live/run")
def external_live(provider: str, payload: Dict):
    return proxy_external(provider, "POST", "/api/live/run", payload)

