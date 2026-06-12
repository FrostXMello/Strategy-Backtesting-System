import csv
import io
from datetime import datetime, timezone
from typing import Dict, List, Tuple

import certifi
import requests
import yfinance as yf

from app.schemas import OHLCV


NIFTY_500_CSV_URLS = [
    "https://www.nseindia.com/content/indices/ind_nifty500list.csv",
    "https://raw.githubusercontent.com/yogeshnarang/Nifty-Index-Clustering/master/nse-indices-symbols.csv",
]

YAHOO_CHART_URL = "https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"

# Common yfinance-supported intervals.
INTERVALS = ["1m", "2m", "5m", "15m", "30m", "60m", "90m", "1h", "1d", "5d", "1wk", "1mo", "3mo"]
PERIODS = ["1d", "5d", "1mo", "3mo", "6mo", "1y", "2y", "5y", "10y", "ytd", "max"]

_DAILY_INTERVALS = {"1d", "5d", "1wk", "1mo", "3mo"}
_INTERVAL_ALIASES = {"1h": "60m"}

_HTTP_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36"
    )
}


def timeframe_catalog() -> Dict[str, object]:
    return {
        "intervals": INTERVALS,
        "periods": PERIODS,
        "notes": [
            "Intraday intervals (1m-1h) are typically limited to recent history by Yahoo.",
            "Daily/weekly/monthly intervals support longer history windows.",
        ],
    }


def _yahoo_interval(interval: str) -> str:
    return _INTERVAL_ALIASES.get(interval, interval)


def _format_candle_time(ts: int, interval: str) -> str:
    dt = datetime.fromtimestamp(ts, tz=timezone.utc)
    if interval in _DAILY_INTERVALS:
        return dt.date().isoformat()
    return dt.strftime("%Y-%m-%dT%H:%M:%S")


def _fetch_yahoo_chart(symbol: str, interval: str, period: str) -> List[OHLCV]:
    """Fetch OHLCV via Yahoo chart API using requests (avoids curl_cffi SSL issues on Windows)."""
    yahoo_interval = _yahoo_interval(interval)
    resp = requests.get(
        YAHOO_CHART_URL.format(symbol=symbol),
        params={
            "interval": yahoo_interval,
            "range": period,
            "includePrePost": "false",
            "events": "div,splits",
        },
        headers=_HTTP_HEADERS,
        timeout=30,
        verify=certifi.where(),
    )
    resp.raise_for_status()
    chart = resp.json().get("chart", {})
    error = chart.get("error")
    if error:
        raise RuntimeError(error.get("description") or "Yahoo chart API error")

    results = chart.get("result") or []
    if not results:
        return []

    block = results[0]
    timestamps = block.get("timestamp") or []
    quote = (block.get("indicators", {}).get("quote") or [{}])[0]
    opens = quote.get("open") or []
    highs = quote.get("high") or []
    lows = quote.get("low") or []
    closes = quote.get("close") or []
    volumes = quote.get("volume") or []

    candles: List[OHLCV] = []
    for i, ts in enumerate(timestamps):
        o, h, l, c = opens[i], highs[i], lows[i], closes[i]
        if o is None or h is None or l is None or c is None:
            continue
        vol = volumes[i] if i < len(volumes) and volumes[i] is not None else 0.0
        candles.append(
            OHLCV(
                date=_format_candle_time(ts, yahoo_interval),
                open=float(o),
                high=float(h),
                low=float(l),
                close=float(c),
                volume=float(vol),
            )
        )
    return candles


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
        last_error = None
        for url in NIFTY_500_CSV_URLS:
            try:
                resp = requests.get(url, headers=_HTTP_HEADERS, timeout=25, verify=certifi.where())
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

        candles: List[OHLCV] = []
        try:
            candles = _fetch_yahoo_chart(symbol, interval, period)
        except Exception:
            candles = []

        if not candles:
            try:
                df = yf.download(
                    tickers=symbol,
                    interval=interval,
                    period=period,
                    auto_adjust=False,
                    progress=False,
                    threads=False,
                )
                candles = self._normalize_dataframe(df, interval)
            except Exception:
                candles = []

        if candles:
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
    def _normalize_dataframe(df, interval: str = "1d") -> List[OHLCV]:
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

        yahoo_interval = _yahoo_interval(interval)
        candles: List[OHLCV] = []
        for idx, row in df.iterrows():
            dt = idx.to_pydatetime() if hasattr(idx, "to_pydatetime") else idx
            if isinstance(dt, datetime):
                if yahoo_interval in _DAILY_INTERVALS:
                    t = dt.date().isoformat()
                else:
                    t = dt.strftime("%Y-%m-%dT%H:%M:%S")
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

