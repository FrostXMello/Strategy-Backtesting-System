from typing import Dict, List

from app.schemas import OHLCV
from app.strategy.engine import run_strategy


def scan_universe(universe: Dict[str, List[OHLCV]], strategy_code: str, indicator_code: str = ""):
    out = []
    for symbol, candles in universe.items():
        signals, _ = run_strategy(candles, strategy_code, indicator_code)
        last = signals[-1] if signals else None
        if last and last.index >= len(candles) - 5:
            out.append({"symbol": symbol, "signal": last.signal, "price": last.price})
    ranked = sorted(out, key=lambda x: (x["signal"], -x["price"]))
    return ranked[:100]

