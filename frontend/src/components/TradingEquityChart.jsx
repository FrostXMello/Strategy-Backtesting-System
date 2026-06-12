function parseChartPoint(r, idx) {
  const y = Number(r?.PortfolioValue ?? r?.portfolio_value ?? r?.value ?? r?.equity ?? NaN);
  const raw = r?.Date ?? r?.date ?? idx;
  const t = raw != null ? new Date(raw) : null;
  const valid = t && !Number.isNaN(t.getTime());
  return {
    y,
    t: valid ? t : null,
    label: valid ? t.toISOString() : String(raw),
  };
}

function formatMoney(n, currency) {
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: currency === "INR" ? "INR" : "USD",
      maximumFractionDigits: 0,
      notation: Math.abs(n) >= 1e7 ? "compact" : "standard",
    }).format(n);
  } catch {
    return n.toFixed(0);
  }
}

function formatAxisTime(t) {
  if (!t || Number.isNaN(t.getTime())) return "—";
  return t.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function TradingEquityChart({ primaryRows, benchmarkRows, currency = "INR", title = "Equity" }) {
  const primary = (primaryRows || [])
    .map(parseChartPoint)
    .filter((p) => Number.isFinite(p.y) && p.t);
  const bench = (benchmarkRows || [])
    .map(parseChartPoint)
    .filter((p) => Number.isFinite(p.y) && p.t);

  if (primary.length < 2) {
    return (
      <div className="trading-panel rounded-lg border border-slate-700/60 bg-slate-950/80 p-4">
        <div className="mb-1 font-mono text-[10px] uppercase tracking-widest text-slate-500">{title}</div>
        <p className="text-xs text-slate-500">Run a backtest to plot equity vs time with currency axis labels.</p>
      </div>
    );
  }

  const allY = [...primary.map((p) => p.y), ...bench.map((p) => p.y)];
  const minY = Math.min(...allY);
  const maxY = Math.max(...allY);
  const spanY = Math.max(1e-9, maxY - minY);
  const t0 = primary[0].t.getTime();
  const t1 = primary[primary.length - 1].t.getTime();
  const spanT = Math.max(1, t1 - t0);

  const w = 920;
  const h = 280;
  const padL = 72;
  const padR = 16;
  const padT = 28;
  const padB = 52;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;

  const xScale = (t) => padL + ((t - t0) / spanT) * innerW;
  const yScale = (y) => padT + innerH - ((y - minY) / spanY) * innerH;

  const toPoints = (series) =>
    series.map((p) => `${xScale(p.t.getTime())},${yScale(p.y)}`).join(" ");

  const gridYs = 5;
  const gridLines = [];
  for (let i = 0; i <= gridYs; i++) {
    const gy = minY + (spanY * i) / gridYs;
    const py = yScale(gy);
    gridLines.push(
      <g key={i}>
        <line x1={padL} y1={py} x2={w - padR} y2={py} stroke="rgba(148,163,184,0.12)" strokeWidth="1" />
        <text x={padL - 8} y={py + 4} textAnchor="end" className="fill-slate-500" style={{ fontSize: 10, fontFamily: "ui-monospace" }}>
          {formatMoney(gy, currency)}
        </text>
      </g>,
    );
  }

  const xTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => {
    const tx = t0 + spanT * f;
    const d = new Date(tx);
    return (
      <text
        key={f}
        x={xScale(tx)}
        y={h - 18}
        textAnchor="middle"
        className="fill-slate-500"
        style={{ fontSize: 10, fontFamily: "ui-monospace" }}
      >
        {formatAxisTime(d)}
      </text>
    );
  });

  const benchPts = bench.length >= 2 ? toPoints(bench) : "";

  return (
    <div className="trading-panel rounded-lg border border-slate-700/60 bg-slate-950/80 p-4">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-widest text-slate-500">{title}</div>
          <div className="text-xs text-slate-400">X: date & time · Y: portfolio value ({currency})</div>
        </div>
        <div className="flex flex-wrap gap-4 font-mono text-[10px]">
          <span className="flex items-center gap-1.5 text-emerald-400">
            <span className="h-0.5 w-6 bg-emerald-500" /> Strategy
          </span>
          {benchPts ? (
            <span className="flex items-center gap-1.5 text-amber-400/90">
              <span className="h-0.5 w-6 bg-amber-500" /> Buy &amp; hold (same window)
            </span>
          ) : null}
        </div>
      </div>
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full rounded-md bg-slate-900/50" role="img" aria-label="Equity chart">
        {gridLines}
        <line x1={padL} y1={padT} x2={padL} y2={h - padB} stroke="rgba(148,163,184,0.25)" strokeWidth="1" />
        <line x1={padL} y1={h - padB} x2={w - padR} y2={h - padB} stroke="rgba(148,163,184,0.25)" strokeWidth="1" />
        {benchPts ? (
          <polyline fill="none" stroke="#f59e0b" strokeWidth="1.5" strokeDasharray="6 4" points={benchPts} opacity={0.85} />
        ) : null}
        <polyline fill="none" stroke="#10b981" strokeWidth="2.2" points={toPoints(primary)} />
        {xTicks}
      </svg>
      <div className="mt-2 flex flex-wrap justify-between gap-2 font-mono text-[10px] text-slate-500">
        <span>Start {formatMoney(primary[0].y, currency)}</span>
        <span>End {formatMoney(primary[primary.length - 1].y, currency)}</span>
        <span>Range {formatMoney(minY, currency)} → {formatMoney(maxY, currency)}</span>
      </div>
    </div>
  );
}
