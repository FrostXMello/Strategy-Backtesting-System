export default function MetricsPanel({
  result,
  scanResults,
  aggregateSignals,
  symbol = "",
  onSelectSymbol,
  onAnalyzeSelected,
  analyzeDisabled = false,
  view = "all",
}) {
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

  const showMetrics = view === "all" || view === "tester" || view === "metrics";
  const showTrades = view === "all" || view === "tester" || view === "trades";
  const showScanner = view === "all" || view === "scanner";
  const showLogs = view === "all" || view === "logs";
  const matchCount = (scanResults || []).length;

  return (
    <div className="space-y-3">
      {showMetrics && (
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
      )}

      {showTrades && (
      <div className="rounded border border-slate-700 bg-slate-900 p-3">
        <div className="mb-2 text-sm font-semibold text-slate-200">Trade History</div>
        <div className="overflow-visible text-xs text-slate-300">
          {(result?.trades || []).map((t, i) => (
            <div key={i} className="border-b border-slate-800 py-1">
              {t.entry_date} @ {t.entry_price} {"->"} {t.exit_date} @ {t.exit_price} ({t.pnl_pct}%)
            </div>
          ))}
        </div>
      </div>
      )}

      {showScanner && (
      <div className="rounded border border-slate-700 bg-slate-900 p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm font-semibold text-slate-200">Multi-Stock Scanner</div>
          <button
            type="button"
            onClick={() => onAnalyzeSelected?.()}
            disabled={analyzeDisabled}
            className="trading-btn-primary rounded px-3 py-1.5 font-mono text-[10px] disabled:opacity-40"
          >
            Analyze Selected
          </button>
        </div>
        <div className="mb-2 font-mono text-[10px] text-slate-400">Results: {matchCount} matches</div>
        <div className="overflow-visible text-xs text-slate-300">
          {matchCount === 0 ? (
            <div className="py-2 text-slate-400">No recent scanner matches.</div>
          ) : (
            (scanResults || []).map((s, i) => {
              const active = symbol === s.symbol;
              return (
                <button
                  key={s.symbol}
                  type="button"
                  onClick={() => onSelectSymbol?.(s.symbol)}
                  className={`flex w-full items-center gap-2 border py-2 px-2 text-left transition-colors hover:bg-slate-800/60 ${
                    active
                      ? "border-indigo-400/80 bg-indigo-950/70 text-indigo-50 ring-2 ring-indigo-400/50"
                      : "border-transparent border-b-slate-800"
                  }`}
                >
                  <span className="shrink-0 font-mono text-[10px] text-slate-500">#{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate font-medium">{s.symbol}</span>
                  <span className="shrink-0">{s.signal}</span>
                  <span className="shrink-0 tabular-nums">{s.price}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
      )}

      {showLogs && (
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
      )}
    </div>
  );
}
