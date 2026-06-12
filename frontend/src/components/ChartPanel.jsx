import { useEffect, useRef } from "react";
import { createChart } from "lightweight-charts";

function toChartTime(dateStr) {
  if (!dateStr) return dateStr;
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr;
  const normalized = dateStr.includes("T") ? dateStr : `${dateStr}T00:00:00`;
  const ms = Date.parse(normalized.endsWith("Z") ? normalized : `${normalized}Z`);
  if (!Number.isNaN(ms)) return Math.floor(ms / 1000);
  return dateStr;
}

function buildSeriesData(candles) {
  const candleData = [];
  const lineData = [];
  for (const c of candles) {
    const time = toChartTime(c.date);
    const open = Number(c.open);
    const high = Number(c.high);
    const low = Number(c.low);
    const close = Number(c.close);
    if (!time || !Number.isFinite(open) || !Number.isFinite(high) || !Number.isFinite(low) || !Number.isFinite(close)) {
      continue;
    }
    candleData.push({ time, open, high, low, close });
    lineData.push({ time, value: close });
  }
  return { candleData, lineData };
}

export default function ChartPanel({ candles = [], signals = [], className = "" }) {
  const ref = useRef(null);

  useEffect(() => {
    const container = ref.current;
    if (!container || candles.length === 0) return;

    container.replaceChildren();
    const { candleData, lineData } = buildSeriesData(candles);
    if (candleData.length === 0) return;

    const resolveHeight = () => Math.max(1, container.clientHeight || 1);

    const chart = createChart(container, {
      height: resolveHeight(),
      autoSize: true,
      layout: { background: { color: "#020617" }, textColor: "#cbd5e1" },
      grid: { vertLines: { color: "#1e293b" }, horzLines: { color: "#1e293b" } },
      rightPriceScale: { borderColor: "#334155" },
      timeScale: { borderColor: "#334155" },
      crosshair: { mode: 1 },
    });

    const candleSeries = chart.addCandlestickSeries({
      upColor: "#22c55e",
      downColor: "#ef4444",
      borderUpColor: "#22c55e",
      borderDownColor: "#ef4444",
      wickUpColor: "#86efac",
      wickDownColor: "#fca5a5",
    });

    const lineSeries = chart.addLineSeries({
      color: "#38bdf8",
      lineWidth: 2,
      priceLineVisible: false,
      lastValueVisible: true,
      crosshairMarkerVisible: true,
    });

    candleSeries.setData(candleData);
    lineSeries.setData(lineData);

    if (signals.length > 0) {
      candleSeries.setMarkers(
        signals.map((s) => ({
          time: toChartTime(s.date),
          position: s.signal === "BUY" ? "belowBar" : "aboveBar",
          color: s.signal === "BUY" ? "#10b981" : "#ef4444",
          shape: s.signal === "BUY" ? "arrowUp" : "arrowDown",
          text: s.signal,
        }))
      );
    }

    const fit = () => {
      const height = resolveHeight();
      if (height > 0) chart.applyOptions({ height });
      chart.timeScale().fitContent();
    };
    fit();

    const resizeObserver = new ResizeObserver(() => {
      if (container.clientWidth > 0 || container.clientHeight > 0) fit();
    });
    resizeObserver.observe(container);

    return () => {
      resizeObserver.disconnect();
      chart.remove();
    };
  }, [candles, signals]);

  return (
    <div className={`flex h-full min-h-0 flex-col overflow-hidden rounded border border-slate-700 bg-slate-900 p-3 ${className}`}>
      <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2">
        <div className="text-sm font-semibold text-slate-200">Chart + Overlays</div>
        {candles.length > 0 ? (
          <div className="flex gap-3 text-[10px] text-slate-400">
            <span className="flex items-center gap-1">
              <span className="inline-block h-0.5 w-4 bg-sky-400" /> Close price
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-sm bg-emerald-500" /> Candles
            </span>
          </div>
        ) : null}
      </div>
      <div className="relative min-h-0 w-full flex-1 overflow-hidden">
        <div ref={ref} className="h-full min-h-0 w-full" />
        {candles.length === 0 ? (
          <div className="absolute inset-0 flex items-center justify-center rounded border border-dashed border-slate-700 text-sm text-slate-400">
            Run a backtest to load price line, candlesticks, and BUY/SELL markers.
          </div>
        ) : null}
      </div>
      <div className="mt-3 shrink-0 text-xs text-slate-400">
        Drawing tools placeholder: trendline, horizontal/vertical line, rectangle, fibonacci, text labels, manual markers,
        %, time measure, zoom/pan/crosshair.
      </div>
    </div>
  );
}
