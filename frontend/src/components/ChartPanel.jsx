import { useEffect, useRef } from "react";
import { createChart } from "lightweight-charts";

export default function ChartPanel({ candles = [], signals = [] }) {
  const ref = useRef(null);

  useEffect(() => {
    if (!ref.current || candles.length === 0) return;
    ref.current.innerHTML = "";

    const chart = createChart(ref.current, {
      height: 450,
      layout: { background: { color: "#020617" }, textColor: "#cbd5e1" },
      rightPriceScale: { borderColor: "#334155" },
      timeScale: { borderColor: "#334155" },
      crosshair: { mode: 1 },
    });
    const candleSeries = chart.addCandlestickSeries();
    candleSeries.setData(
      candles.map((c) => ({ time: c.date, open: c.open, high: c.high, low: c.low, close: c.close }))
    );
    candleSeries.setMarkers(
      signals.map((s) => ({
        time: s.date,
        position: s.signal === "BUY" ? "belowBar" : "aboveBar",
        color: s.signal === "BUY" ? "#10b981" : "#ef4444",
        shape: s.signal === "BUY" ? "arrowUp" : "arrowDown",
        text: s.signal,
      }))
    );
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [candles, signals]);

  return (
    <div className="rounded border border-slate-700 bg-slate-900 p-3">
      <div className="mb-2 text-sm font-semibold text-slate-200">Chart + Overlays</div>
      <div ref={ref} className="w-full" />
      <div className="mt-3 text-xs text-slate-400">
        Drawing tools placeholder: trendline, horizontal/vertical line, rectangle, fibonacci, text labels, manual markers,
        %, time measure, zoom/pan/crosshair.
      </div>
    </div>
  );
}

