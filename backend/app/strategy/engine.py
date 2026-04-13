from typing import Dict, List, Tuple

from app.indicators.library import get_indicator_env
from app.schemas import OHLCV, SignalPoint
from app.strategy.parser import validate_code


SAFE_GLOBALS = {"__builtins__": {}}


def run_strategy(
    candles: List[OHLCV], strategy_code: str, indicator_code: str = ""
) -> Tuple[List[SignalPoint], Dict[str, object]]:
    strategy_tree = validate_code(strategy_code)
    indicator_tree = validate_code(indicator_code) if indicator_code else None
    strategy_compiled = compile(strategy_tree, "<strategy>", "exec")
    indicator_compiled = compile(indicator_tree, "<indicator>", "exec") if indicator_tree else None

    ctx = {
        "open": [c.open for c in candles],
        "high": [c.high for c in candles],
        "low": [c.low for c in candles],
        "close": [c.close for c in candles],
        "volume": [c.volume for c in candles],
    }
    signals: List[SignalPoint] = []
    custom_values: Dict[str, object] = {}

    for i, c in enumerate(candles):
        env = get_indicator_env(ctx, i)
        local_scope = dict(env)
        local_scope["buy"] = False
        local_scope["sell"] = False

        if indicator_compiled:
            exec(indicator_compiled, SAFE_GLOBALS, local_scope)
            for key, val in list(local_scope.items()):
                if key.startswith("my_") and callable(val):
                    try:
                        custom_values[key] = val()
                        local_scope[key] = val
                    except Exception:
                        pass

        exec(strategy_compiled, SAFE_GLOBALS, local_scope)

        if bool(local_scope.get("buy", False)):
            signals.append(SignalPoint(index=i, date=c.date, signal="BUY", price=c.close))
        if bool(local_scope.get("sell", False)):
            signals.append(SignalPoint(index=i, date=c.date, signal="SELL", price=c.close))

    return signals, custom_values

