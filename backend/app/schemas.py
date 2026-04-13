from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class OHLCV(BaseModel):
    date: str
    open: float
    high: float
    low: float
    close: float
    volume: float


class StrategyRunRequest(BaseModel):
    mode: str = "india"
    symbol: str
    strategy_code: str
    indicator_code: Optional[str] = ""
    initial_capital: float = 100000
    interval: str = "1d"
    period: str = "1y"


class SignalPoint(BaseModel):
    index: int
    date: str
    signal: str
    price: float


class Trade(BaseModel):
    entry_date: str
    entry_price: float
    exit_date: str
    exit_price: float
    pnl: float
    pnl_pct: float


class BacktestMetrics(BaseModel):
    total_return_pct: float
    win_rate_pct: float
    max_drawdown_pct: float
    number_of_trades: int
    profit_factor: float


class StrategyRunResponse(BaseModel):
    symbol: str
    candles: List[OHLCV]
    signals: List[SignalPoint]
    trades: List[Trade]
    metrics: BacktestMetrics
    equity_curve: List[float]
    custom_indicator_values: Dict[str, Any] = Field(default_factory=dict)


class ScannerRequest(BaseModel):
    mode: str = "india"
    strategy_code: str
    indicator_code: Optional[str] = ""
    interval: str = "1d"
    period: str = "6mo"

