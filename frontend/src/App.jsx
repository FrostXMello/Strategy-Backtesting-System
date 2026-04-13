import { useEffect, useState } from "react";

import { getAggregateSignals, getModes, getStocks, runStrategy, scanStrategy } from "./api/client";
import ChartPanel from "./components/ChartPanel";
import CodeEditor from "./components/CodeEditor";
import MetricsPanel from "./components/MetricsPanel";

const defaultStrategy = `if close > sma(20) and rsi(14) < 60:
    buy = True

if close < sma(20) and rsi(14) > 40:
    sell = True`;

const defaultIndicator = `def my_indicator():
    return sma(10) - sma(50)`;

export default function App() {
  const [marketMode, setMarketMode] = useState("india");
  const [availableModes, setAvailableModes] = useState([
    { id: "india", label: "India (NIFTY 500)" },
    { id: "crypto", label: "Crypto (Binance USDT Spot)" },
  ]);
  const [symbols, setSymbols] = useState([]);
  const [symbol, setSymbol] = useState("");
  const [stocksLoading, setStocksLoading] = useState(false);
  const [stocksError, setStocksError] = useState("");
  const [interval, setInterval] = useState("1d");
  const [period, setPeriod] = useState("1y");
  const [strategyCode, setStrategyCode] = useState(defaultStrategy);
  const [indicatorCode, setIndicatorCode] = useState(defaultIndicator);
  const [capital, setCapital] = useState(100000);
  const [result, setResult] = useState(null);
  const [scanResults, setScanResults] = useState([]);
  const [aggregateSignals, setAggregateSignals] = useState(null);
  const [sourceLabel, setSourceLabel] = useState("");
  const [loading, setLoading] = useState(false);

  async function loadStocks(mode = marketMode) {
    setStocksLoading(true);
    setStocksError("");
    try {
      const d = await getStocks(mode);
      const list = d.symbols || [];
      setSourceLabel(d.source || "");
      setSymbols(list);
      if (list.length > 0) {
        setSymbol((prev) => (prev && list.includes(prev) ? prev : list[0]));
      } else {
        setSymbol("");
        setStocksError("No stocks returned by API.");
      }
    } catch (e) {
      setSymbols([]);
      setSymbol("");
      setStocksError("Failed to load stocks. Ensure backend is running on port 8001.");
    } finally {
      setStocksLoading(false);
    }
  }

  useEffect(() => {
    async function loadModesAndStocks() {
      try {
        const m = await getModes();
        if (Array.isArray(m?.modes) && m.modes.length > 0) {
          setAvailableModes(m.modes);
        }
      } catch {
        // Keep default mode labels if the endpoint is unavailable.
      }
      loadStocks();
    }
    loadModesAndStocks();
  }, []);

  useEffect(() => {
    setResult(null);
    setScanResults([]);
    setAggregateSignals(null);
    loadStocks(marketMode);
  }, [marketMode]);

  async function onRun() {
    setLoading(true);
    try {
      const r = await runStrategy({
        mode: marketMode,
        symbol,
        strategy_code: strategyCode,
        indicator_code: indicatorCode,
        initial_capital: Number(capital),
        interval,
        period,
      });
      setResult(r);
      const aggregate = await getAggregateSignals({
        mode: marketMode,
        symbol,
        interval,
        period,
      });
      setAggregateSignals(aggregate);
    } catch (e) {
      alert(String(e));
    } finally {
      setLoading(false);
    }
  }

  async function onScan() {
    setLoading(true);
    try {
      const r = await scanStrategy({
        mode: marketMode,
        strategy_code: strategyCode,
        indicator_code: indicatorCode,
        interval,
        period,
      });
      setScanResults(r.results || []);
    } catch (e) {
      alert(String(e));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 p-3 text-slate-100">
      <h1 className="mb-3 text-lg font-bold">Advanced Trading Strategy & Indicator Lab</h1>
      <div className="mb-3 flex gap-2 text-xs">
        <select value={marketMode} onChange={(e) => setMarketMode(e.target.value)} className="rounded bg-slate-800 p-2">
          {availableModes.map((m) => (
            <option key={m.id} value={m.id}>
              {m.label}
            </option>
          ))}
        </select>
        <select
          value={symbol}
          onChange={(e) => setSymbol(e.target.value)}
          className="min-w-44 rounded bg-slate-800 p-2"
          disabled={stocksLoading || symbols.length === 0}
        >
          {stocksLoading && <option value="">Loading stocks...</option>}
          {!stocksLoading && symbols.length === 0 && <option value="">No stocks available</option>}
          {symbols.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <button onClick={loadStocks} className="rounded bg-slate-700 px-3 py-2" disabled={stocksLoading}>
          {stocksLoading ? "Loading..." : "Reload Stocks"}
        </button>
        <select value={interval} onChange={(e) => setInterval(e.target.value)} className="rounded bg-slate-800 p-2">
          {["1m", "2m", "5m", "15m", "30m", "60m", "90m", "1h", "1d", "5d", "1wk", "1mo", "3mo"].map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        <select value={period} onChange={(e) => setPeriod(e.target.value)} className="rounded bg-slate-800 p-2">
          {["1d", "5d", "1mo", "3mo", "6mo", "1y", "2y", "5y", "10y", "ytd", "max"].map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
        <input
          type="number"
          value={capital}
          onChange={(e) => setCapital(e.target.value)}
          className="rounded bg-slate-800 p-2"
        />
        <button onClick={onRun} className="rounded bg-emerald-600 px-3 py-2" disabled={loading || !symbol}>
          Run Backtest
        </button>
        <button onClick={onScan} className="rounded bg-indigo-600 px-3 py-2" disabled={loading || !symbol}>
          Scan 500 Stocks
        </button>
      </div>
      {sourceLabel && <div className="mb-2 text-xs text-slate-400">Source: {sourceLabel}</div>}
      {stocksError && <div className="mb-3 text-xs text-rose-400">{stocksError}</div>}

      <div className="grid grid-cols-12 gap-3">
        <div className="col-span-3 space-y-3">
          <CodeEditor
            title="Strategy Editor (Python-like)"
            value={strategyCode}
            onChange={setStrategyCode}
            hint="Use: buy = True / sell = True with indicators"
          />
          <CodeEditor
            title="Custom Indicator Builder"
            value={indicatorCode}
            onChange={setIndicatorCode}
            hint="Define functions like my_indicator(), return line/bands/signals"
          />
        </div>

        <div className="col-span-6">
          <ChartPanel candles={result?.candles} signals={result?.signals} />
        </div>

        <div className="col-span-3">
          <MetricsPanel result={result} scanResults={scanResults} aggregateSignals={aggregateSignals} />
        </div>
      </div>
    </div>
  );
}

