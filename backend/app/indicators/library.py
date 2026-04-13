from typing import Dict, List


def _slice(values: List[float], i: int, n: int) -> List[float]:
    start = max(0, i - n + 1)
    return values[start : i + 1]


def sma(values: List[float], i: int, period: int = 14) -> float:
    win = _slice(values, i, period)
    return sum(win) / len(win)


def ema(values: List[float], i: int, period: int = 14) -> float:
    if i == 0:
        return values[0]
    k = 2 / (period + 1)
    prev = ema(values, i - 1, period)
    return values[i] * k + prev * (1 - k)


def wma(values: List[float], i: int, period: int = 14) -> float:
    win = _slice(values, i, period)
    weights = list(range(1, len(win) + 1))
    den = sum(weights)
    return sum(v * w for v, w in zip(win, weights)) / den


def rsi(values: List[float], i: int, period: int = 14) -> float:
    if i == 0:
        return 50.0
    start = max(1, i - period + 1)
    gains, losses = [], []
    for j in range(start, i + 1):
        diff = values[j] - values[j - 1]
        gains.append(max(diff, 0))
        losses.append(abs(min(diff, 0)))
    avg_gain = sum(gains) / max(1, len(gains))
    avg_loss = sum(losses) / max(1, len(losses))
    if avg_loss == 0:
        return 100.0
    rs = avg_gain / avg_loss
    return 100 - (100 / (1 + rs))


def atr(high: List[float], low: List[float], close: List[float], i: int, period: int = 14) -> float:
    trs = []
    start = max(1, i - period + 1)
    for j in range(start, i + 1):
        tr = max(high[j] - low[j], abs(high[j] - close[j - 1]), abs(low[j] - close[j - 1]))
        trs.append(tr)
    return sum(trs) / max(1, len(trs))


def bollinger_bands(values: List[float], i: int, period: int = 20, mult: float = 2.0):
    win = _slice(values, i, period)
    m = sum(win) / len(win)
    var = sum((x - m) ** 2 for x in win) / len(win)
    std = var ** 0.5
    return {"upper": m + mult * std, "middle": m, "lower": m - mult * std}


def macd(values: List[float], i: int):
    fast = ema(values, i, 12)
    slow = ema(values, i, 26)
    line = fast - slow
    return {"macd": line, "signal": line, "hist": 0.0}


def stub_indicator(*_args, **_kwargs):
    return 0.0


def get_indicator_env(ctx: Dict[str, List[float]], i: int) -> Dict[str, object]:
    close = ctx["close"]
    high = ctx["high"]
    low = ctx["low"]
    volume = ctx["volume"]
    return {
        "close": close[i],
        "open": ctx["open"][i],
        "high": high[i],
        "low": low[i],
        "volume_raw": volume[i],
        "sma": lambda p=14: sma(close, i, p),
        "ema": lambda p=14: ema(close, i, p),
        "wma": lambda p=14: wma(close, i, p),
        "vwap": lambda: sma(close, i, 20),
        "supertrend": lambda: ema(close, i, 10) - atr(high, low, close, i, 10),
        "ichimoku": lambda: {"tenkan": sma(close, i, 9), "kijun": sma(close, i, 26)},
        "rsi": lambda p=14: rsi(close, i, p),
        "macd": lambda: macd(close, i),
        "stochastic": lambda: stub_indicator(),
        "cci": lambda: stub_indicator(),
        "bollinger_bands": lambda: bollinger_bands(close, i),
        "atr": lambda p=14: atr(high, low, close, i, p),
        "keltner_channels": lambda: bollinger_bands(close, i, 20, 1.5),
        "volume": lambda: volume[i],
        "volume_sma": lambda p=20: sma(volume, i, p),
        "obv": lambda: stub_indicator(),
        "pivot_points": lambda: stub_indicator(),
        "support_resistance": lambda: {"support": min(_slice(low, i, 20)), "resistance": max(_slice(high, i, 20))},
        "fibonacci_levels": lambda: stub_indicator(),
        "adx": lambda: stub_indicator(),
        "parabolic_sar": lambda: stub_indicator(),
        "donchian_channels": lambda: {"upper": max(_slice(high, i, 20)), "lower": min(_slice(low, i, 20))},
    }

