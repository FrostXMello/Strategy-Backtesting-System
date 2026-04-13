from __future__ import annotations

import sqlite3
from pathlib import Path
from typing import Iterable, Sequence

from app.schemas import OHLCV

DB_PATH = Path(__file__).resolve().parents[2] / "storage" / "market_data.db"


def ensure_db() -> sqlite3.Connection:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS ohlcv_bars (
            market_mode TEXT NOT NULL,
            symbol TEXT NOT NULL,
            timeframe TEXT NOT NULL,
            ts TEXT NOT NULL,
            open REAL NOT NULL,
            high REAL NOT NULL,
            low REAL NOT NULL,
            close REAL NOT NULL,
            volume REAL NOT NULL,
            PRIMARY KEY (market_mode, symbol, timeframe, ts)
        )
        """
    )
    conn.execute(
        """
        CREATE TABLE IF NOT EXISTS collector_runs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            market_mode TEXT NOT NULL,
            timeframe TEXT NOT NULL,
            symbols_count INTEGER NOT NULL,
            bars_written INTEGER NOT NULL,
            started_at TEXT NOT NULL,
            finished_at TEXT NOT NULL
        )
        """
    )
    conn.commit()
    return conn


def upsert_bars(conn: sqlite3.Connection, market_mode: str, symbol: str, timeframe: str, bars: Sequence[OHLCV]) -> int:
    payload = [
        (market_mode, symbol, timeframe, b.date, b.open, b.high, b.low, b.close, b.volume)
        for b in bars
    ]
    conn.executemany(
        """
        INSERT INTO ohlcv_bars (market_mode, symbol, timeframe, ts, open, high, low, close, volume)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(market_mode, symbol, timeframe, ts) DO UPDATE SET
            open=excluded.open,
            high=excluded.high,
            low=excluded.low,
            close=excluded.close,
            volume=excluded.volume
        """,
        payload,
    )
    conn.commit()
    return len(payload)


def latest_timestamps(conn: sqlite3.Connection, market_mode: str, timeframe: str, symbols: Iterable[str]) -> dict[str, str]:
    out: dict[str, str] = {}
    for symbol in symbols:
        row = conn.execute(
            """
            SELECT ts FROM ohlcv_bars
            WHERE market_mode = ? AND symbol = ? AND timeframe = ?
            ORDER BY ts DESC LIMIT 1
            """,
            (market_mode, symbol, timeframe),
        ).fetchone()
        if row and row[0]:
            out[symbol] = str(row[0])
    return out
