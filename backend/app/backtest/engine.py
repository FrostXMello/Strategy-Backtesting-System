from typing import List, Tuple

from app.schemas import BacktestMetrics, SignalPoint, Trade


BROKERAGE = 0.001
SLIPPAGE = 0.0005


def run_backtest(signals: List[SignalPoint], initial_capital: float) -> Tuple[List[Trade], BacktestMetrics, List[float]]:
    in_position = False
    entry_price = 0.0
    entry_date = ""
    trades: List[Trade] = []
    equity = initial_capital
    curve = [equity]

    for s in signals:
        if s.signal == "BUY" and not in_position:
            entry_price = s.price * (1 + SLIPPAGE + BROKERAGE)
            entry_date = s.date
            in_position = True
        elif s.signal == "SELL" and in_position:
            exit_price = s.price * (1 - SLIPPAGE - BROKERAGE)
            pnl_pct = (exit_price - entry_price) / entry_price
            pnl = equity * pnl_pct
            equity += pnl
            trades.append(
                Trade(
                    entry_date=entry_date,
                    entry_price=round(entry_price, 2),
                    exit_date=s.date,
                    exit_price=round(exit_price, 2),
                    pnl=round(pnl, 2),
                    pnl_pct=round(pnl_pct * 100, 2),
                )
            )
            curve.append(equity)
            in_position = False

    wins = [t for t in trades if t.pnl > 0]
    losses = [t for t in trades if t.pnl <= 0]
    gross_profit = sum(t.pnl for t in wins)
    gross_loss = abs(sum(t.pnl for t in losses))
    profit_factor = gross_profit / gross_loss if gross_loss else float(gross_profit > 0)

    peak = curve[0]
    max_dd = 0.0
    for p in curve:
        peak = max(peak, p)
        dd = (peak - p) / peak if peak > 0 else 0
        max_dd = max(max_dd, dd)

    metrics = BacktestMetrics(
        total_return_pct=round(((equity - initial_capital) / initial_capital) * 100, 2),
        win_rate_pct=round((len(wins) / len(trades) * 100), 2) if trades else 0.0,
        max_drawdown_pct=round(max_dd * 100, 2),
        number_of_trades=len(trades),
        profit_factor=round(profit_factor, 2),
    )
    return trades, metrics, curve

