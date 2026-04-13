export default function MetricsPanel({ result, scanResults, aggregateSignals }) {
  const m = result?.metrics;
  const cards = m
    ? [
        ["Total Return", `${m.total_return_pct}%`],
        ["Win Rate", `${m.win_rate_pct}%`],
        ["Max Drawdown", `${m.max_drawdown_pct}%`],
        ["Trades", String(m.number_of_trades)],
        ["Profit Factor", String(m.profit_factor)],
      ]
    : [];

  return (
    <div className="space-y-3">
      <div className="rounded border border-slate-700 bg-slate-900 p-3">
        <div className="mb-2 text-sm font-semibold text-slate-200">Results Dashboard</div>
        <div className="grid grid-cols-1 gap-2">
          {cards.map(([k, v]) => (
            <div key={k} className="rounded bg-slate-800 p-2 text-xs">
              <div className="text-slate-400">{k}</div>
              <div className="font-semibold text-white">{v}</div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded border border-slate-700 bg-slate-900 p-3">
        <div className="mb-2 text-sm font-semibold text-slate-200">Trade History</div>
        <div className="max-h-52 overflow-auto text-xs text-slate-300">
          {(result?.trades || []).map((t, i) => (
            <div key={i} className="border-b border-slate-800 py-1">
              {t.entry_date} @ {t.entry_price} {"->"} {t.exit_date} @ {t.exit_price} ({t.pnl_pct}%)
            </div>
          ))}
        </div>
      </div>

      <div className="rounded border border-slate-700 bg-slate-900 p-3">
        <div className="mb-2 text-sm font-semibold text-slate-200">Multi-Stock Scanner</div>
        <div className="max-h-52 overflow-auto text-xs text-slate-300">
          {(scanResults || []).map((s) => (
            <div key={s.symbol} className="border-b border-slate-800 py-1">
              {s.symbol} | {s.signal} | {s.price}
            </div>
          ))}
        </div>
      </div>

      <div className="rounded border border-slate-700 bg-slate-900 p-3">
        <div className="mb-2 text-sm font-semibold text-slate-200">Cross-Service Signals</div>
        {aggregateSignals ? (
          <div className="space-y-2 text-xs">
            <div className="rounded bg-slate-800 p-2 text-slate-100">
              Final: <span className="font-semibold">{aggregateSignals.combined?.signal || "HOLD"}</span> | score{" "}
              {aggregateSignals.combined?.score ?? 0}
            </div>
            {(aggregateSignals.providers || []).map((p) => (
              <div key={p.provider} className="rounded bg-slate-800 p-2 text-slate-200">
                {p.provider}: {p.signal} ({p.confidence}) [{p.status}] - {p.reason}
              </div>
            ))}
          </div>
        ) : (
          <div className="text-xs text-slate-400">Run backtest to fetch aggregated external signals.</div>
        )}
      </div>
    </div>
  );
}

