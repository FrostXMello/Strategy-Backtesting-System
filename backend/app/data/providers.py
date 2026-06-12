from __future__ import annotations

from typing import Dict, List, Literal

from app.data.crypto_data import BinanceDataProvider, crypto_timeframe_catalog
from app.data.yfinance_data import YFinanceDataProvider, timeframe_catalog
from app.schemas import OHLCV

MarketMode = Literal["india", "crypto"]


class DataProviderRegistry:
    def __init__(self) -> None:
        self._india = YFinanceDataProvider()
        self._crypto: BinanceDataProvider | None = None

    def _crypto_provider(self) -> BinanceDataProvider:
        if self._crypto is None:
            self._crypto = BinanceDataProvider()
        return self._crypto

    def get_symbols(self, mode: MarketMode, limit: int = 500) -> List[str]:
        if mode == "crypto":
            return self._crypto_provider().get_symbols(limit=limit)
        return self._india.get_symbols(limit=limit)

    def fetch_symbol_ohlcv(self, mode: MarketMode, symbol: str, interval: str, period: str) -> List[OHLCV]:
        if mode == "crypto":
            return self._crypto_provider().fetch_symbol_ohlcv(symbol=symbol, interval=interval, period=period)
        return self._india.fetch_symbol_ohlcv(symbol=symbol, interval=interval, period=period)

    def fetch_all_ohlcv(self, mode: MarketMode, interval: str, period: str) -> Dict[str, List[OHLCV]]:
        if mode == "crypto":
            return self._crypto_provider().fetch_all_ohlcv(interval=interval, period=period)
        return self._india.fetch_all_ohlcv(interval=interval, period=period)

    def source(self, mode: MarketMode) -> str:
        return "binance public api" if mode == "crypto" else "yfinance + NSE NIFTY 500 symbol list"

    def timeframes(self, mode: MarketMode) -> Dict[str, object]:
        return crypto_timeframe_catalog() if mode == "crypto" else timeframe_catalog()
