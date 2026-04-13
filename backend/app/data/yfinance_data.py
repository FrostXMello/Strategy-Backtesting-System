import csv
import io
from datetime import datetime
from typing import Dict, List, Tuple

import yfinance as yf
import requests

from app.schemas import OHLCV


NIFTY_500_CSV_URLS = [
    "https://www.nseindia.com/content/indices/ind_nifty500list.csv",
    "https://raw.githubusercontent.com/yogeshnarang/Nifty-Index-Clustering/master/nse-indices-symbols.csv",
]

# Common yfinance-supported intervals.
INTERVALS = ["1m", "2m", "5m", "15m", "30m", "60m", "90m", "1h", "1d", "5d", "1wk", "1mo", "3mo"]
PERIODS = ["1d", "5d", "1mo", "3mo", "6mo", "1y", "2y", "5y", "10y", "ytd", "max"]


def timeframe_catalog() -> Dict[str, object]:
    return {
        "intervals": INTERVALS,
        "periods": PERIODS,
        "notes": [
            "Intraday intervals (1m-1h) are typically limited to recent history by Yahoo.",
            "Daily/weekly/monthly intervals support longer history windows.",
        ],
    }


class YFinanceDataProvider:
    def __init__(self):
        self._symbols: List[str] = []
        self._cache: Dict[Tuple[str, str, str], List[OHLCV]] = {}
        self._bulk_cache: Dict[Tuple[str, str], Dict[str, List[OHLCV]]] = {}

    def get_symbols(self, limit: int = 500) -> List[str]:
        if not self._symbols:
            self._symbols = self._fetch_nifty500_symbols()
        return self._symbols[:limit]

    def _fetch_nifty500_symbols(self) -> List[str]:
        headers = {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36"
            )
        }
        last_error = None
        for url in NIFTY_500_CSV_URLS:
            try:
                resp = requests.get(url, headers=headers, timeout=25)
                resp.raise_for_status()
                text = resp.text
                reader = csv.DictReader(io.StringIO(text))
                out: List[str] = []

                # Official file: Symbol column. GitHub fallback: nifty500 column.
                for row in reader:
                    raw = (row.get("Symbol") or row.get("nifty500") or "").strip()
                    if not raw:
                        continue
                    symbol = raw if raw.endswith(".NS") else f"{raw}.NS"
                    if symbol not in out:
                        out.append(symbol)

                if len(out) >= 500:
                    return out[:500]
            except Exception as exc:
                last_error = exc

        raise RuntimeError(f"Unable to load NIFTY 500 symbols from configured sources: {last_error}")

    def fetch_symbol_ohlcv(self, symbol: str, interval: str = "1d", period: str = "1y") -> List[OHLCV]:
        key = (symbol, interval, period)
        if key in self._cache:
            return self._cache[key]

        df = yf.download(
            tickers=symbol,
            interval=interval,
            period=period,
            auto_adjust=False,
            progress=False,
            threads=False,
        )
        candles = self._normalize_dataframe(df)
        self._cache[key] = candles
        return candles

    def fetch_all_ohlcv(self, interval: str = "1d", period: str = "1y") -> Dict[str, List[OHLCV]]:
        bulk_key = (interval, period)
        if bulk_key in self._bulk_cache:
            return self._bulk_cache[bulk_key]

        symbols = self.get_symbols(500)
        out: Dict[str, List[OHLCV]] = {}
        for symbol in symbols:
            try:
                out[symbol] = self.fetch_symbol_ohlcv(symbol, interval=interval, period=period)
            except Exception:
                out[symbol] = []
        self._bulk_cache[bulk_key] = out
        return out

    @staticmethod
    def _normalize_dataframe(df) -> List[OHLCV]:
        if df is None or df.empty:
            return []

        # yfinance returns index as DatetimeIndex; handle both scalar and multiindex columns.
        columns = set(str(c) for c in getattr(df, "columns", []))
        if "Open" not in columns and len(columns) > 0:
            # Try flatten if columns are tuples.
            try:
                df.columns = [c[0] if isinstance(c, tuple) else c for c in df.columns]
            except Exception:
                pass

        candles: List[OHLCV] = []
        for idx, row in df.iterrows():
            dt = idx.to_pydatetime() if hasattr(idx, "to_pydatetime") else idx
            if isinstance(dt, datetime):
                t = dt.date().isoformat() if dt.hour == 0 and dt.minute == 0 else dt.isoformat()
            else:
                t = str(dt)

            o = row.get("Open")
            h = row.get("High")
            l = row.get("Low")
            c = row.get("Close")
            v = row.get("Volume")
            if o is None or h is None or l is None or c is None:
                continue
            candles.append(
                OHLCV(
                    date=t,
                    open=float(o),
                    high=float(h),
                    low=float(l),
                    close=float(c),
                    volume=float(v) if v is not None else 0.0,
                )
            )
        return candles

