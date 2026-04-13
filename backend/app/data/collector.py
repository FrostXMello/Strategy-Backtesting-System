from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from typing import List

from app.data.providers import DataProviderRegistry
from app.data.storage import ensure_db, upsert_bars


@dataclass
class CollectorSummary:
    mode: str
    timeframe: str
    symbols_count: int
    bars_written: int
    started_at: str
    finished_at: str


def run_collection_once(mode: str, timeframe: str = "1m", period: str = "1d", limit_symbols: int = 50) -> CollectorSummary:
    started_at = datetime.now(timezone.utc).isoformat()
    providers = DataProviderRegistry()
    symbols: List[str] = providers.get_symbols(mode, limit=limit_symbols)
    conn = ensure_db()
    bars_written = 0

    for symbol in symbols:
        try:
            bars = providers.fetch_symbol_ohlcv(mode, symbol=symbol, interval=timeframe, period=period)
            bars_written += upsert_bars(conn, market_mode=mode, symbol=symbol, timeframe=timeframe, bars=bars)
        except Exception:
            continue

    finished_at = datetime.now(timezone.utc).isoformat()
    conn.execute(
        """
        INSERT INTO collector_runs (market_mode, timeframe, symbols_count, bars_written, started_at, finished_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (mode, timeframe, len(symbols), bars_written, started_at, finished_at),
    )
    conn.commit()
    conn.close()

    return CollectorSummary(
        mode=mode,
        timeframe=timeframe,
        symbols_count=len(symbols),
        bars_written=bars_written,
        started_at=started_at,
        finished_at=finished_at,
    )
