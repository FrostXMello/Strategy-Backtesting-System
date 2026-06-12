export default function RunProgressOverlay({
  open,
  title,
  subtitle,
  phases,
  currentStep,
  progressPct,
  elapsedSeconds,
  completedSteps,
  totalSteps,
}) {
  if (!open) return null;
  const total = totalSteps && totalSteps > 0 ? totalSteps : Math.max(1, phases?.length || 1);
  const stepDisplay =
    completedSteps && completedSteps > 0 ? Math.min(completedSteps, total) : Math.min(currentStep + 1, total);
  const label = phases?.[Math.min(currentStep, total - 1)] || "Working…";

  return (
    <div className="fixed bottom-3 right-3 z-[90] w-full max-w-md">
      <div className="trading-modal rounded-lg border border-emerald-500/40 bg-slate-950/95 p-4 shadow-2xl shadow-emerald-900/20 backdrop-blur-sm">
        <div className="mb-1 font-mono text-[10px] uppercase tracking-widest text-emerald-500/90">System activity</div>
        <h2 className="mb-1 text-lg font-semibold tracking-tight text-slate-50">{title}</h2>
        {subtitle && <p className="mb-4 text-xs leading-relaxed text-slate-400">{subtitle}</p>}

        <div className="mb-2 flex items-baseline justify-between gap-3 font-mono text-xs">
          <span className="text-emerald-400/90">Elapsed {elapsedSeconds.toFixed(1)}s</span>
          <span className="text-slate-400">
            Step {stepDisplay} / {total}
          </span>
          <span className="text-amber-400/90">{Math.round(progressPct)}%</span>
        </div>

        <div className="mb-4 h-2.5 overflow-hidden rounded-full bg-slate-800 ring-1 ring-slate-700/80">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-teal-500 transition-[width] duration-300 ease-out"
            style={{ width: `${Math.min(100, Math.max(0, progressPct))}%` }}
          />
        </div>

        <div className="rounded-md border border-slate-700/80 bg-slate-900/90 p-3 font-mono text-[11px] leading-relaxed text-slate-300">
          <span className="text-emerald-400/80">▸ </span>
          {label}
        </div>

        <p className="mt-3 text-[10px] leading-relaxed text-slate-500">
          Progress is estimated from elapsed time while the server runs; long Yahoo downloads or full NIFTY50
          simulations can take several minutes. The bar reaches 100% when the response returns.
        </p>
      </div>
    </div>
  );
}
