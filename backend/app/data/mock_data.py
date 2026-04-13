import math
from datetime import date, timedelta
from typing import Dict, List

from app.schemas import OHLCV


LARGE_COUNT = 100
MID_COUNT = 150
SMALL_COUNT = 250
TOTAL = LARGE_COUNT + MID_COUNT + SMALL_COUNT


def _symbol_name(i: int) -> str:
    if i < LARGE_COUNT:
        return f"LARGE_{i + 1:03d}"
    if i < LARGE_COUNT + MID_COUNT:
        return f"MID_{i - LARGE_COUNT + 1:03d}"
    return f"SMALL_{i - LARGE_COUNT - MID_COUNT + 1:03d}"


def ordered_symbols() -> List[str]:
    return [_symbol_name(i) for i in range(TOTAL)]


def market_cap_bucket(symbol: str) -> str:
    if symbol.startswith("LARGE_"):
        return "large_cap"
    if symbol.startswith("MID_"):
        return "mid_cap"
    return "small_cap"


def _series(symbol_seed: int, points: int = 220) -> List[OHLCV]:
    start = date.today() - timedelta(days=points * 2)
    out: List[OHLCV] = []
    px = 100 + (symbol_seed % 70)

    for i in range(points):
        d = start + timedelta(days=i)
        drift = math.sin((i + symbol_seed) / 18) * 0.7
        noise = ((i * (symbol_seed + 3)) % 11 - 5) * 0.09
        change = drift + noise
        open_px = px
        close_px = max(1.0, px + change)
        high_px = max(open_px, close_px) + abs(change) * 0.8 + 0.2
        low_px = min(open_px, close_px) - abs(change) * 0.8 - 0.2
        vol = 100000 + ((symbol_seed * 101 + i * 37) % 250000)
        out.append(
            OHLCV(
                date=d.isoformat(),
                open=round(open_px, 2),
                high=round(high_px, 2),
                low=round(low_px, 2),
                close=round(close_px, 2),
                volume=float(vol),
            )
        )
        px = close_px
    return out


def build_universe() -> Dict[str, List[OHLCV]]:
    return {symbol: _series(i + 1) for i, symbol in enumerate(ordered_symbols())}

