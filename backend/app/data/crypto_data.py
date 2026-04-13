from __future__ import annotations

from datetime import datetime, timezone
from typing import Dict, List, Tuple

import ccxt

from app.schemas import OHLCV

CRYPTO_INTERVALS = ["1m", "3m", "5m", "15m", "30m", "1h", "4h", "1d", "1w"]
CRYPTO_PERIODS = ["1d", "3d", "7d", "14d", "30d", "90d", "180d", "365d"]


def crypto_timeframe_catalog() -> Dict[str, object]:
    return {
        "intervals": CRYPTO_INTERVALS,
        "periods": CRYPTO_PERIODS,
        "notes": [
            "Low timeframes are available from Binance but should be stored continuously for deep history.",
            "Use collector jobs to persist 1m data daily and aggregate upward.",
        ],
    }


class BinanceDataProvider:
    def __init__(self) -> None:
        self._exchange = ccxt.binance({"enableRateLimit": True})
        self._exchange.load_markets()
        self._cache: Dict[Tuple[str, str, str], List[OHLCV]] = {}
        self._symbols: List[str] = []

    def get_symbols(self, limit: int = 500) -> List[str]:
        if not self._symbols:
            quotes = []
            for symbol, market in self._exchange.markets.items():
                if not market.get("active"):
                    continue
                if market.get("spot") and market.get("quote") == "USDT":
                    quotes.append(symbol)
            self._symbols = sorted(quotes)
        return self._symbols[:limit]

    def fetch_symbol_ohlcv(self, symbol: str, interval: str = "1h", period: str = "30d") -> List[OHLCV]:
        key = (symbol, interval, period)
        if key in self._cache:
            return self._cache[key]

        days = _period_days(period)
        bars = _bars_from_days(interval=interval, days=days)
        rows = self._exchange.fetch_ohlcv(symbol, timeframe=interval, limit=bars)
        out: List[OHLCV] = []
        for ts_ms, opn, high, low, close, volume in rows:
            dt = datetime.fromtimestamp(ts_ms / 1000.0, tz=timezone.utc).isoformat()
            out.append(OHLCV(date=dt, open=float(opn), high=float(high), low=float(low), close=float(close), volume=float(volume)))
        self._cache[key] = out
        return out

    def fetch_all_ohlcv(self, interval: str = "1h", period: str = "30d") -> Dict[str, List[OHLCV]]:
        out: Dict[str, List[OHLCV]] = {}
        for symbol in self.get_symbols(limit=100):
            try:
                out[symbol] = self.fetch_symbol_ohlcv(symbol, interval=interval, period=period)
            except Exception:
                out[symbol] = []
        return out


def _period_days(period: str) -> int:
    if period.endswith("d"):
        return max(1, int(period[:-1]))
    return {
        "1mo": 30,
        "3mo": 90,
        "6mo": 180,
        "1y": 365,
    }.get(period, 30)


def _bars_from_days(interval: str, days: int) -> int:
    minutes_per_bar = {
        "1m": 1,
        "3m": 3,
        "5m": 5,
        "15m": 15,
        "30m": 30,
        "1h": 60,
        "4h": 240,
        "1d": 1440,
        "1w": 10080,
    }.get(interval, 60)
    bars = (days * 24 * 60) // minutes_per_bar
    return int(max(50, min(1500, bars)))
