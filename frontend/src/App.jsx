import { useEffect, useRef, useState } from "react";

import {
  applyExternalSettings,
  getExternalBacktestJob,
  getAggregateSignals,
  getExternalSettingsCurrent,
  getExternalSettingsSchema,
  getModes,
  getOhlcv,
  getStocks,
  runExternalBacktest,
  runExternalPortfolioBacktest,
  runExternalLive,
  runExternalSignal,
  startExternalBacktest,
  runStrategy,
  scanStrategy,
} from "./api/client";
import ChartPanel from "./components/ChartPanel";
import CodeEditor from "./components/CodeEditor";
import InfoTip from "./components/InfoTip";
import MetricsPanel from "./components/MetricsPanel";
import RunProgressOverlay from "./components/RunProgressOverlay";
import TradingEquityChart from "./components/TradingEquityChart";
import {
  createStrategyEntry,
  loadDraft,
  loadLibrary,
  saveDraft,
  saveLibrary,
} from "./strategyLibrary";

const defaultStrategy = `if close > sma(20) and rsi(14) < 60:
    buy = True

if close < sma(20) and rsi(14) > 40:
    sell = True`;

const defaultIndicator = `def my_indicator():
    return sma(10) - sma(50)`;

const EXTERNAL_PAGES = {
  multi_factor: { id: "multi_factor", label: "Multi-Factor System" },
  sector_based: { id: "sector_based", label: "Sector-based System" },
};

const PHASES = {
  sbs_run: [
    "Requesting OHLCV candles from SBS data providers",
    "Parsing strategy and custom indicator code",
    "Computing signals bar-by-bar",
    "Running portfolio backtest simulation",
    "Loading aggregate Multi-Factor + Sector signals",
  ],
  sbs_scan: [
    "Requesting full-universe OHLCV batch",
    "Evaluating strategy on each symbol",
    "Ranking scan hits and building result table",
  ],
  ext_load: ["Contacting external service for settings schema", "Fetching current in-memory configuration"],
  ext_apply: ["Sending settings payload to external service", "Merging into server-side configuration store"],
  mf_signal: [
    "SBS proxy → Multi-Factor API",
    "Downloading Yahoo multi-timeframe OHLCV",
    "Building aligned feature matrix",
    "Training / scoring classifier and latest bar",
    "Applying risk gates and trade-frequency rules",
  ],
  mf_live: [
    "SBS proxy → Multi-Factor live snapshot endpoint",
    "Refreshing data and model output for latest session",
  ],
  mf_backtest: [
    "SBS proxy → Multi-Factor backtest endpoint",
    "Full pipeline: data → model → signals → long/cash simulation",
    "Computing metrics and optional buy & hold benchmark curve",
  ],
  mf_portfolio_backtest: [
    "SBS proxy → Multi-Factor portfolio backtest endpoint",
    "Downloading + aligning candles for selected basket",
    "Running per-ticker model + signal generation",
    "Combining equal-weight portfolio equity and ticker summary",
  ],
  sector_signal: [
    "SBS proxy → Sector service (signal runs full engine)",
    "Downloading NIFTY50 + calendar; building features",
    "Walk-forward shared model training / inference",
    "Sector-ranked simulation and trade log",
  ],
  sector_backtest: [
    "SBS proxy → Sector backtest endpoint",
    "Multi-strategy NIFTY50 download and feature pipeline",
    "Per-day simulation with sector momentum filters",
    "Aggregating equity curve and per-strategy metrics",
  ],
};

const UI_HELP = {
  tab_sbs: "Code-first backtest lab: your strategy runs on SBS data; charts and metrics update after Run Backtest.",
  tab_mf: "Dedicated Multi-Factor control desk: tweak model parameters, then run signal, live snapshot, or full backtest via the service API.",
  tab_sector: "Dedicated sector-based multi-strategy desk: same as Streamlit engine, controlled from here.",
  marketMode: "Data universe: India uses NIFTY-500 list; Crypto uses Binance spot pairs from the SBS backend.",
  symbol: "Instrument used for SBS charting and passed through to external signal/backtest requests.",
  reload_stocks: "Refreshes the tradable list from the SBS API for the current market mode.",
  interval: "Bar size for SBS OHLCV fetch and forwarded as execution interval to Multi-Factor.",
  period: "Lookback window string passed to Yahoo-style providers (e.g. 1y, 6mo).",
  capital: "Starting cash for the SBS built-in backtest only.",
  run_backtest: "Runs your editor strategy on the selected symbol, then fetches aggregate external signals for the same context.",
  scan: "Runs the same strategy across the full mode universe (can take a while).",
  reload_settings: "GET schema + current settings from the external service (re-reads server defaults if you restarted it).",
  apply_tweaks: "POST merged settings to the service process so subsequent runs use them (persists until service restart).",
  run_signal: "POST /api/signals — lightweight latest-bar style output (Multi-Factor); Sector path still runs the heavy engine once.",
  run_live: "Same as signal for Multi-Factor snapshot; use when you want an explicit “live” action in your workflow.",
  run_backtest_ext: "POST /api/backtest/run — full simulation on the server; may take minutes for Sector / Yahoo slowness.",
  mf_portfolio_symbols:
    "Pick multiple symbols for basket backtest. If you pick 2+, Run backtest uses portfolio mode automatically for Multi-Factor.",
  mf_allocation:
    "Allocation table method: Equal gives same weight to all selected; Confidence-weighted tilts by latest model probability.",
};

function toInputValue(v) {
  if (Array.isArray(v) || (v && typeof v === "object")) return JSON.stringify(v, null, 2);
  return String(v ?? "");
}

function parseInputValue(raw, type) {
  const t = String(type || "").toLowerCase();
  if (t.includes("bool")) return String(raw).toLowerCase() === "true";
  if (t.includes("int")) return Number.parseInt(raw, 10);
  if (t.includes("float") || t.includes("number")) return Number.parseFloat(raw);
  if (t.includes("array")) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return String(raw)
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
    }
  }
  if (t.includes("object")) {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  return raw;
}

function optionLabel(field, opt) {
  const m = field?.option_labels;
  if (m && typeof m === "object" && m[opt] != null) return String(m[opt]);
  return String(opt);
}

function mapEquityCurveRows(equityCurve, candles, trades) {
  if (!Array.isArray(equityCurve) || equityCurve.length < 2) return [];
  const firstDate = candles?.[0]?.date;
  if (!firstDate) return [];

  const rows = [{ date: firstDate, PortfolioValue: equityCurve[0] }];
  for (let n = 1; n < equityCurve.length; n++) {
    const exitDate = trades?.[n - 1]?.exit_date;
    if (!exitDate) break;
    rows.push({ date: exitDate, PortfolioValue: equityCurve[n] });
  }
  return rows.length >= 2 ? rows : [];
}

function formatMetricLabel(k) {
  return String(k).replace(/_/g, " ");
}

function formatMetricValue(k, v, currency) {
  if (typeof v !== "number" || !Number.isFinite(v)) return "—";
  const key = String(k).toLowerCase();
  if (key.includes("_pct") || key.endsWith("pct")) {
    return `${v.toFixed(2)}%`;
  }
  if (key.includes("total return") || key.includes("max drawdown") || key.includes("win rate")) {
    return `${(v * 100).toFixed(2)}%`;
  }
  if (key.includes("sharpe")) {
    return v.toFixed(2);
  }
  if (key.includes("value") || key.includes("capital") || key.includes("cash") || key.includes("pnl")) {
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency,
        maximumFractionDigits: 0,
      }).format(v);
    } catch {
      return v.toFixed(0);
    }
  }
  return v.toFixed(3);
}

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
  const [strategyCode, setStrategyCode] = useState(() => loadDraft()?.strategyCode ?? defaultStrategy);
  const [indicatorCode, setIndicatorCode] = useState(() => loadDraft()?.indicatorCode ?? defaultIndicator);
  const [strategyLibrary, setStrategyLibrary] = useState(() => loadLibrary());
  const [activeStrategyId, setActiveStrategyId] = useState(null);
  const [librarySelectId, setLibrarySelectId] = useState("");
  const [capital, setCapital] = useState(100000);
  const [chartCandles, setChartCandles] = useState([]);
  const [result, setResult] = useState(null);
  const [scanResults, setScanResults] = useState([]);
  const [selectedScanSymbol, setSelectedScanSymbol] = useState(null);
  const [chartLoading, setChartLoading] = useState(false);
  const [aggregateSignals, setAggregateSignals] = useState(null);
  const [sourceLabel, setSourceLabel] = useState("");
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("sbs");
  const [sbsDeskTab, setSbsDeskTab] = useState("strategy");
  const [externalState, setExternalState] = useState({
    multi_factor: { schema: null, settings: {}, response: null, busy: false, message: "" },
    sector_based: { schema: null, settings: {}, response: null, busy: false, message: "" },
  });
  const [mfPortfolioSymbols, setMfPortfolioSymbols] = useState([]);
  const [mfAllocationMethod, setMfAllocationMethod] = useState("equal");

  const [overlay, setOverlay] = useState(null);
  const progressTimerRef = useRef(null);
  /** Latest form settings per provider (avoids a stale closure if Run is triggered unusually fast). */
  const externalSettingsRef = useRef({ multi_factor: {}, sector_based: {} });

  const chartCurrency = marketMode === "india" ? "INR" : "USD";

  useEffect(() => {
    externalSettingsRef.current.multi_factor = externalState.multi_factor.settings;
    externalSettingsRef.current.sector_based = externalState.sector_based.settings;
  }, [externalState.multi_factor.settings, externalState.sector_based.settings]);

  function clearProgressTimer() {
    if (progressTimerRef.current) {
      clearInterval(progressTimerRef.current);
      progressTimerRef.current = null;
    }
  }

  function startProgress({ title, subtitle, phases }) {
    clearProgressTimer();
    const startedAt = Date.now();
    setOverlay({
      open: true,
      title,
      subtitle,
      phases,
      startedAt,
      step: 0,
      pct: 3,
      elapsed: 0,
      completedSteps: 0,
      totalSteps: 0,
      done: false,
    });
    progressTimerRef.current = setInterval(() => {
      setOverlay((o) => {
        if (!o || o.done) return o;
        const elapsed = (Date.now() - o.startedAt) / 1000;
        const n = Math.max(1, o.phases.length);
        const step = Math.min(n - 1, Math.floor(elapsed / 2.0));
        const pct = Math.min(
          96,
          Math.round(5 + (step / Math.max(1, n - 1)) * 55 + (1 - Math.exp(-elapsed / 40)) * 36),
        );
        return { ...o, step, pct, elapsed };
      });
    }, 160);
  }

  function finishProgress() {
    clearProgressTimer();
    setOverlay((o) =>
      o ? { ...o, done: true, pct: 100, step: Math.max(0, o.phases.length - 1), elapsed: (Date.now() - o.startedAt) / 1000 } : o,
    );
    setTimeout(() => {
      setOverlay(null);
      clearProgressTimer();
    }, 750);
  }

  function cancelProgressOverlay() {
    clearProgressTimer();
    setOverlay(null);
  }

  useEffect(() => () => clearProgressTimer(), []);

  useEffect(() => {
    saveDraft({ strategyCode, indicatorCode });
  }, [strategyCode, indicatorCode]);

  function persistLibrary(nextStrategies) {
    const library = { strategies: nextStrategies };
    saveLibrary(library);
    setStrategyLibrary(library);
  }

  function applyStrategyEntry(entry) {
    setStrategyCode(entry.strategyCode);
    setIndicatorCode(entry.indicatorCode ?? "");
    setActiveStrategyId(entry.id);
    setLibrarySelectId(entry.id);
  }

  function promptStrategyName(defaultName = "My Strategy") {
    const name = window.prompt("Strategy name:", defaultName);
    if (name == null) return null;
    const trimmed = name.trim();
    return trimmed || null;
  }

  function onSaveStrategy() {
    if (activeStrategyId) {
      const existing = strategyLibrary.strategies.find((s) => s.id === activeStrategyId);
      if (existing) {
        const updated = {
          ...existing,
          strategyCode,
          indicatorCode,
          updatedAt: new Date().toISOString(),
        };
        persistLibrary(strategyLibrary.strategies.map((s) => (s.id === activeStrategyId ? updated : s)));
        return;
      }
    }
    onSaveStrategyAs();
  }

  function onSaveStrategyAs() {
    const name = promptStrategyName();
    if (!name) return;
    const entry = createStrategyEntry({ name, strategyCode, indicatorCode });
    persistLibrary([...strategyLibrary.strategies, entry]);
    setActiveStrategyId(entry.id);
    setLibrarySelectId(entry.id);
  }

  function onLoadStrategy() {
    const id = librarySelectId || activeStrategyId;
    if (!id) return;
    const entry = strategyLibrary.strategies.find((s) => s.id === id);
    if (!entry) return;
    applyStrategyEntry(entry);
  }

  function onDuplicateStrategy() {
    const id = librarySelectId || activeStrategyId;
    if (!id) return;
    const source = strategyLibrary.strategies.find((s) => s.id === id);
    if (!source) return;
    const name = promptStrategyName(`Copy of ${source.name}`);
    if (!name) return;
    const entry = createStrategyEntry({
      name,
      strategyCode: source.strategyCode,
      indicatorCode: source.indicatorCode,
      tags: [...(source.tags || [])],
    });
    persistLibrary([...strategyLibrary.strategies, entry]);
    applyStrategyEntry(entry);
  }

  function onDeleteStrategy() {
    const id = librarySelectId || activeStrategyId;
    if (!id) return;
    const entry = strategyLibrary.strategies.find((s) => s.id === id);
    if (!entry) return;
    if (!window.confirm(`Delete strategy "${entry.name}"?`)) return;
    persistLibrary(strategyLibrary.strategies.filter((s) => s.id !== id));
    if (activeStrategyId === id) setActiveStrategyId(null);
    if (librarySelectId === id) setLibrarySelectId("");
  }

  function onResetStrategyDefaults() {
    setStrategyCode(defaultStrategy);
    setIndicatorCode(defaultIndicator);
    setActiveStrategyId(null);
    setLibrarySelectId("");
  }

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
        // ignore
      }
      loadStocks();
    }
    loadModesAndStocks();
  }, []);

  useEffect(() => {
    setScanResults([]);
    setAggregateSignals(null);
    loadStocks(marketMode);
  }, [marketMode]);

  useEffect(() => {
    setResult(null);
    setAggregateSignals(null);
    setChartLoading(true);

    if (!symbol) {
      setChartCandles([]);
      setChartLoading(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const data = await getOhlcv({ mode: marketMode, symbol, interval, period });
        if (!cancelled) {
          setChartCandles(Array.isArray(data) ? data : []);
        }
      } catch {
        if (!cancelled) {
          setChartCandles([]);
        }
      } finally {
        if (!cancelled) {
          setChartLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [marketMode, symbol, interval, period]);

  useEffect(() => {
    if (!Array.isArray(symbols) || symbols.length === 0) return;
    setMfPortfolioSymbols((prev) => {
      const existing = (prev || []).filter((s) => symbols.includes(s));
      if (existing.length >= 2) return existing;
      const seed = [...new Set([...existing, ...symbols.slice(0, 5)])];
      return seed.slice(0, 5);
    });
  }, [symbols]);

  async function onRun(runSymbol = symbol) {
    setLoading(true);
    startProgress({
      title: "SBS — Run backtest",
      subtitle: `Symbol ${runSymbol} · ${interval} · ${period} · mode ${marketMode}`,
      phases: PHASES.sbs_run,
    });
    try {
      const r = await runStrategy({
        mode: marketMode,
        symbol: runSymbol,
        strategy_code: strategyCode,
        indicator_code: indicatorCode,
        initial_capital: Number(capital),
        interval,
        period,
      });
      setResult(r);
      const aggregate = await getAggregateSignals({
        mode: marketMode,
        symbol: runSymbol,
        interval,
        period,
      });
      setAggregateSignals(aggregate);
      finishProgress();
      return true;
    } catch (e) {
      cancelProgressOverlay();
      alert(String(e));
      return false;
    } finally {
      setLoading(false);
    }
  }

  async function handleAnalyzeSelected() {
    if (!selectedScanSymbol) return;
    if (symbol !== selectedScanSymbol) {
      setSymbol(selectedScanSymbol);
    }
    const success = await onRun(selectedScanSymbol);
    if (success) {
      setSbsDeskTab("tester");
    }
  }

  function onSelectSymbol(nextSymbol) {
    setSelectedScanSymbol(nextSymbol);
    setSymbol(nextSymbol);
  }

  async function onScan() {
    setLoading(true);
    startProgress({
      title: "SBS — Universe scan",
      subtitle: `Evaluating strategy across full ${marketMode} universe`,
      phases: PHASES.sbs_scan,
    });
    try {
      const r = await scanStrategy({
        mode: marketMode,
        strategy_code: strategyCode,
        indicator_code: indicatorCode,
        interval,
        period,
      });
      setScanResults(r.results || []);
      setSbsDeskTab("scanner");
      finishProgress();
    } catch (e) {
      cancelProgressOverlay();
      alert(String(e));
    } finally {
      setLoading(false);
    }
  }

  async function loadExternalSettings(provider) {
    startProgress({
      title: `Load settings — ${EXTERNAL_PAGES[provider].label}`,
      subtitle: "Read-only: pulls schema metadata and current server-side values.",
      phases: PHASES.ext_load,
    });
    setExternalState((prev) => ({
      ...prev,
      [provider]: { ...prev[provider], busy: true, message: "Loading settings..." },
    }));
    try {
      const [schema, current] = await Promise.all([
        getExternalSettingsSchema(provider),
        getExternalSettingsCurrent(provider),
      ]);
      setExternalState((prev) => ({
        ...prev,
        [provider]: {
          ...prev[provider],
          schema: schema || null,
          settings: current?.settings || schema?.defaults || {},
          busy: false,
          message: "Settings loaded",
        },
      }));
      finishProgress();
    } catch (e) {
      cancelProgressOverlay();
      alert(String(e));
      setExternalState((prev) => ({
        ...prev,
        [provider]: { ...prev[provider], busy: false, message: "Load failed" },
      }));
    }
  }

  async function onApplyExternalSettings(provider) {
    startProgress({
      title: `Apply tweaks — ${EXTERNAL_PAGES[provider].label}`,
      subtitle: "Writes your form values into the running service process.",
      phases: PHASES.ext_apply,
    });
    setExternalState((prev) => ({
      ...prev,
      [provider]: { ...prev[provider], busy: true, message: "Applying settings..." },
    }));
    try {
      const snap = externalSettingsRef.current[provider] || externalState[provider].settings;
      const out = await applyExternalSettings(provider, snap);
      setExternalState((prev) => ({
        ...prev,
        [provider]: { ...prev[provider], response: out, busy: false, message: "Settings applied" },
      }));
      finishProgress();
    } catch (e) {
      cancelProgressOverlay();
      alert(String(e));
      setExternalState((prev) => ({
        ...prev,
        [provider]: { ...prev[provider], busy: false, message: "Apply failed" },
      }));
    }
  }

  async function onExternalRun(provider, kind) {
    const useMfPortfolio =
      provider === "multi_factor" && kind === "backtest" && Array.isArray(mfPortfolioSymbols) && mfPortfolioSymbols.length > 1;
    const phaseKey =
      provider === "multi_factor"
        ? kind === "signal"
          ? "mf_signal"
          : kind === "live"
            ? "mf_live"
            : useMfPortfolio
              ? "mf_portfolio_backtest"
              : "mf_backtest"
        : kind === "signal"
          ? "sector_signal"
          : kind === "live"
            ? "sector_signal"
            : "sector_backtest";
    startProgress({
      title: `${EXTERNAL_PAGES[provider].label} — ${kind}`,
      subtitle: `${symbol || "—"} · ${interval} · ${period} · forwarded via SBS proxy`,
      phases: PHASES[phaseKey],
    });
    setExternalState((prev) => ({
      ...prev,
      [provider]: { ...prev[provider], busy: true, message: `Running ${kind}...` },
    }));
    try {
      const settingsNow = externalSettingsRef.current[provider] || externalState[provider].settings || {};
      const payload = {
        mode: marketMode,
        symbol,
        interval,
        period,
        settings: settingsNow,
      };
      let out;
      if (kind === "signal") {
        out = await runExternalSignal(provider, payload);
      } else if (kind === "live") {
        out = await runExternalLive(provider, payload);
      } else if (provider === "sector_based") {
        const start = await startExternalBacktest(provider, payload);
        const jobId = start?.job_id;
        if (!jobId) {
          throw new Error("Sector backtest start did not return a job id.");
        }
        let done = false;
        while (!done) {
          await new Promise((resolve) => setTimeout(resolve, 1200));
          const job = await getExternalBacktestJob(provider, jobId);
          const p = Number(job?.progress ?? 0);
          const msg = String(job?.message ?? "Running...");
          const elapsed = Number(job?.elapsed_seconds ?? 0);
          const stepsDone = Number(job?.completed_steps ?? 0);
          const stepsTotal = Number(job?.total_steps ?? 0);

          setOverlay((o) =>
            o
              ? {
                  ...o,
                  pct: Math.max(o.pct, Math.min(99, Math.round(p * 100))),
                  elapsed,
                  completedSteps: stepsDone,
                  totalSteps: stepsTotal,
                }
              : o,
          );
          setExternalState((prev) => ({
            ...prev,
            [provider]: {
              ...prev[provider],
              message:
                stepsTotal > 0
                  ? `${msg} (${stepsDone}/${stepsTotal}, ${Math.round(p * 100)}%)`
                  : `${msg} (${Math.round(p * 100)}%)`,
              response: {
                ...(prev[provider].response || {}),
                provider: "sector_based",
                status: "running",
                job_id: jobId,
                progress: p,
                elapsed_seconds: elapsed,
                completed_steps: stepsDone,
                total_steps: stepsTotal,
                equity_curve: Array.isArray(job?.equity_curve_partial) ? job.equity_curve_partial : [],
                metrics: prev[provider].response?.metrics || {},
              },
            },
          }));
          if (job?.status === "completed") {
            out = job?.result || {};
            done = true;
          } else if (job?.status === "failed") {
            throw new Error(job?.error || "Sector backtest job failed");
          }
        }
      } else {
        if (useMfPortfolio) {
          out = await runExternalPortfolioBacktest(provider, {
            symbols: mfPortfolioSymbols,
            period,
            settings: settingsNow,
            allocation_method: mfAllocationMethod,
          });
        } else {
          out = await runExternalBacktest(provider, payload);
        }
      }
      setExternalState((prev) => ({
        ...prev,
        [provider]: { ...prev[provider], response: out, busy: false, message: `${kind} complete` },
      }));
      finishProgress();
    } catch (e) {
      cancelProgressOverlay();
      alert(String(e));
      setExternalState((prev) => ({
        ...prev,
        [provider]: { ...prev[provider], busy: false, message: `${kind} failed` },
      }));
    }
  }

  useEffect(() => {
    async function silentLoad(provider) {
      try {
        const [schema, current] = await Promise.all([
          getExternalSettingsSchema(provider),
          getExternalSettingsCurrent(provider),
        ]);
        setExternalState((prev) => ({
          ...prev,
          [provider]: {
            ...prev[provider],
            schema: schema || null,
            settings: current?.settings || schema?.defaults || {},
            busy: false,
            message: "",
          },
        }));
      } catch {
        setExternalState((prev) => ({
          ...prev,
          [provider]: { ...prev[provider], message: "Service offline — start uvicorn on 8501/8502" },
        }));
      }
    }
    silentLoad("multi_factor");
    silentLoad("sector_based");
  }, []);

  function updateExternalSetting(provider, key, value) {
    setExternalState((prev) => ({
      ...prev,
      [provider]: {
        ...prev[provider],
        settings: {
          ...prev[provider].settings,
          [key]: value,
        },
      },
    }));
  }

  function toggleMultiselect(provider, key, option, currentList) {
    const cur = Array.isArray(currentList) ? [...currentList] : [];
    const i = cur.indexOf(option);
    if (i >= 0) cur.splice(i, 1);
    else cur.push(option);
    updateExternalSetting(provider, key, cur);
  }

  function renderSchemaControl(provider, key, field) {
    const meta = field || {};
    const label = meta.label || key;
    const help = meta.help || "";
    const fieldType = meta.type || "string";
    const val = externalState[provider].settings?.[key];
    const control = meta.control || (Array.isArray(meta.options) ? "select" : null);

    const rowClass =
      "flex flex-col gap-1.5 rounded-md border border-slate-700/50 bg-slate-900/60 p-3 transition-colors hover:border-emerald-500/20";

    if (control === "json" || fieldType === "object") {
      return (
        <div key={key} className={rowClass}>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium tracking-wide text-slate-200">{label}</span>
            <InfoTip text={help} />
          </div>
          <textarea
            className="trading-input min-h-[88px] w-full resize-y rounded border border-slate-600 bg-slate-950 p-2 font-mono text-[11px] text-slate-200"
            value={toInputValue(val)}
            onChange={(e) => {
              try {
                updateExternalSetting(provider, key, parseInputValue(e.target.value, "object"));
              } catch {
                /* keep typing */
              }
            }}
          />
        </div>
      );
    }

    if (control === "multiselect" && Array.isArray(meta.options)) {
      const selected = Array.isArray(val) ? val : [];
      return (
        <div key={key} className={rowClass}>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium tracking-wide text-slate-200">{label}</span>
            <InfoTip text={help} />
          </div>
          <div className="flex flex-wrap gap-2">
            {meta.options.map((opt) => {
              const on = selected.includes(opt);
              return (
                <button
                  key={String(opt)}
                  type="button"
                  onClick={() => toggleMultiselect(provider, key, opt, selected)}
                  className={`rounded border px-2.5 py-1 font-mono text-[10px] ${
                    on
                      ? "border-emerald-500/60 bg-emerald-950/50 text-emerald-200"
                      : "border-slate-600 bg-slate-950 text-slate-400 hover:border-slate-500"
                  }`}
                >
                  {optionLabel(meta, opt)}
                </button>
              );
            })}
          </div>
        </div>
      );
    }

    if (control === "select" && Array.isArray(meta.options)) {
      return (
        <div key={key} className={rowClass}>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium tracking-wide text-slate-200">{label}</span>
            <InfoTip text={help} />
          </div>
          <select
            value={String(val ?? meta.options[0] ?? "")}
            onChange={(e) => updateExternalSetting(provider, key, parseInputValue(e.target.value, fieldType))}
            className="trading-input w-full rounded border border-slate-600 bg-slate-950 p-2 font-mono text-[11px]"
          >
            {meta.options.map((opt) => (
              <option key={String(opt)} value={String(opt)}>
                {optionLabel(meta, opt)}
              </option>
            ))}
          </select>
        </div>
      );
    }

    if (control === "toggle" || fieldType === "bool") {
      const b = Boolean(val);
      return (
        <div key={key} className={rowClass}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium tracking-wide text-slate-200">{label}</span>
              <InfoTip text={help} />
            </div>
            <div className="flex rounded border border-slate-600 p-0.5">
              <button
                type="button"
                onClick={() => updateExternalSetting(provider, key, true)}
                className={`rounded px-3 py-1 font-mono text-[10px] ${b ? "bg-emerald-600 text-white" : "text-slate-500"}`}
              >
                On
              </button>
              <button
                type="button"
                onClick={() => updateExternalSetting(provider, key, false)}
                className={`rounded px-3 py-1 font-mono text-[10px] ${!b ? "bg-slate-600 text-white" : "text-slate-500"}`}
              >
                Off
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (control === "slider" && (meta.min != null || meta.max != null)) {
      const min = Number(meta.min ?? 0);
      const max = Number(meta.max ?? 100);
      const step = meta.step != null ? Number(meta.step) : fieldType.includes("int") ? 1 : 0.01;
      const num = typeof val === "number" ? val : Number(val);
      const safe = Number.isFinite(num) ? num : min;
      return (
        <div key={key} className={rowClass}>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-[11px] font-medium tracking-wide text-slate-200">{label}</span>
              <InfoTip text={help} />
            </div>
            <span className="font-mono text-[11px] text-emerald-400">{fieldType.includes("int") ? Math.round(safe) : safe.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={safe}
            onChange={(e) =>
              updateExternalSetting(
                provider,
                key,
                fieldType.includes("int") ? Number.parseInt(e.target.value, 10) : Number.parseFloat(e.target.value),
              )
            }
            className="w-full accent-emerald-500"
          />
        </div>
      );
    }

    if (control === "number" || fieldType === "int" || fieldType === "float") {
      return (
        <div key={key} className={rowClass}>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-medium tracking-wide text-slate-200">{label}</span>
            <InfoTip text={help} />
          </div>
          <input
            type="number"
            min={meta.min}
            max={meta.max}
            step={meta.step != null ? meta.step : fieldType.includes("int") ? 1 : "any"}
            value={typeof val === "number" ? val : val ?? ""}
            onChange={(e) => updateExternalSetting(provider, key, parseInputValue(e.target.value, fieldType))}
            className="trading-input w-full rounded border border-slate-600 bg-slate-950 p-2 font-mono text-[11px]"
          />
        </div>
      );
    }

    return (
      <div key={key} className={rowClass}>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-medium tracking-wide text-slate-200">{label}</span>
          <InfoTip text={help} />
        </div>
        <input
          value={toInputValue(val)}
          onChange={(e) => updateExternalSetting(provider, key, parseInputValue(e.target.value, fieldType))}
          className="trading-input w-full rounded border border-slate-600 bg-slate-950 p-2 font-mono text-[11px]"
        />
      </div>
    );
  }

  const sharedControls = (
    <div className="trading-panel mb-3 flex flex-wrap items-center gap-2 p-3 text-xs">
      <div className="flex items-center gap-1">
        <label className="text-[10px] uppercase tracking-wider text-slate-500">Market</label>
        <InfoTip text={UI_HELP.marketMode} />
      </div>
      <select
        value={marketMode}
        onChange={(e) => setMarketMode(e.target.value)}
        className="trading-input rounded border border-slate-600 bg-slate-950 px-2 py-1.5 font-mono text-[11px]"
      >
        {availableModes.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label}
          </option>
        ))}
      </select>
      <div className="flex items-center gap-1">
        <label className="text-[10px] uppercase tracking-wider text-slate-500">Symbol</label>
        <InfoTip text={UI_HELP.symbol} />
      </div>
      <select
        value={symbol}
        onChange={(e) => setSymbol(e.target.value)}
        className="trading-input min-w-[10rem] rounded border border-slate-600 bg-slate-950 px-2 py-1.5 font-mono text-[11px]"
        disabled={stocksLoading || symbols.length === 0}
      >
        {stocksLoading && <option value="">Loading…</option>}
        {!stocksLoading && symbols.length === 0 && <option value="">No symbols</option>}
        {symbols.map((s) => (
          <option key={s} value={s}>
            {s}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => loadStocks()}
        className="trading-btn rounded border border-slate-600 bg-slate-800 px-2 py-1.5 font-mono text-[11px] hover:bg-slate-700"
        disabled={stocksLoading}
      >
        Reload list
      </button>
      <InfoTip text={UI_HELP.reload_stocks} />
      <div className="flex items-center gap-1">
        <span className="text-[10px] uppercase tracking-wider text-slate-500">Interval</span>
        <InfoTip text={UI_HELP.interval} />
      </div>
      <select
        value={interval}
        onChange={(e) => setInterval(e.target.value)}
        className="trading-input rounded border border-slate-600 bg-slate-950 px-2 py-1.5 font-mono text-[11px]"
      >
        {["1m", "2m", "5m", "15m", "30m", "60m", "90m", "1h", "1d", "5d", "1wk", "1mo", "3mo"].map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
      <div className="flex items-center gap-1">
        <span className="text-[10px] uppercase tracking-wider text-slate-500">Period</span>
        <InfoTip text={UI_HELP.period} />
      </div>
      <select
        value={period}
        onChange={(e) => setPeriod(e.target.value)}
        className="trading-input rounded border border-slate-600 bg-slate-950 px-2 py-1.5 font-mono text-[11px]"
      >
        {["1d", "5d", "1mo", "3mo", "6mo", "1y", "2y", "5y", "10y", "ytd", "max"].map((v) => (
          <option key={v} value={v}>
            {v}
          </option>
        ))}
      </select>
    </div>
  );

  function renderExternalPage(provider) {
    const page = EXTERNAL_PAGES[provider];
    const state = externalState[provider];
    const schemaFields = state.schema?.fields || {};
    const metrics = state.response?.metrics || {};
    const benchMetrics = state.response?.benchmark_metrics || {};
    const rawEquity =
      state.response?.equity_curve || state.response?.backtest?.equity_curve || [];
    const rawBench = state.response?.benchmark_equity_curve || [];
    const summaryItems = Object.entries(metrics).filter(([, v]) => typeof v === "number");
    const benchSummaryItems = Object.entries(benchMetrics).filter(
      ([, v]) => typeof v === "number" && Number.isFinite(v),
    );

    const fieldKeys = Object.keys(schemaFields);

    return (
      <div className="space-y-4 text-xs">
        <header className="trading-panel border-l-4 border-l-emerald-500 p-4">
          <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-emerald-500/80">Desk</div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-50">{page.label}</h2>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
            Adjust parameters on the left; each control has an “i” tooltip. Actions below push runs through the SBS backend proxy to
            your local service on port {provider === "multi_factor" ? "8501" : "8502"}.
          </p>
        </header>

        {sharedControls}

        {provider === "multi_factor" &&
        state.response?.mode === "portfolio" &&
        state.response?.effective_run_params?.period_requested &&
        state.response?.effective_run_params?.period_used &&
        String(state.response.effective_run_params.period_requested) !==
          String(state.response.effective_run_params.period_used) ? (
          <div className="rounded-md border border-amber-500/40 bg-amber-950/25 px-3 py-2 font-mono text-[11px] text-amber-100/90">
            Portfolio stability: requested period{" "}
            <span className="text-amber-50">{String(state.response.effective_run_params.period_requested)}</span>, using{" "}
            <span className="text-amber-50">{String(state.response.effective_run_params.period_used)}</span> for data &amp; training.
          </div>
        ) : null}

        {provider === "multi_factor" && (
          <div className="trading-panel flex flex-col gap-2 p-3">
            <div className="flex items-center gap-2 text-[10px] uppercase tracking-widest text-slate-500">
              Portfolio Mode
              <InfoTip text={UI_HELP.mf_portfolio_symbols} />
            </div>
            <div className="flex flex-wrap gap-2">
              <select
                value=""
                onChange={(e) => {
                  const v = e.target.value;
                  if (!v) return;
                  setMfPortfolioSymbols((prev) => {
                    const merged = [...new Set([...(prev || []), v])];
                    return merged.slice(0, 30);
                  });
                }}
                className="trading-input min-w-[12rem] rounded border border-slate-600 bg-slate-950 px-2 py-1.5 font-mono text-[11px]"
              >
                <option value="">Add symbol to portfolio...</option>
                {symbols
                  .filter((s) => !mfPortfolioSymbols.includes(s))
                  .slice(0, 400)
                  .map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
              </select>
              <button
                type="button"
                className="trading-btn rounded border border-slate-600 bg-slate-900 px-2 py-1.5 font-mono text-[11px]"
                onClick={() => setMfPortfolioSymbols([])}
              >
                Clear
              </button>
              <button
                type="button"
                className="trading-btn rounded border border-slate-600 bg-slate-900 px-2 py-1.5 font-mono text-[11px]"
                onClick={() => setMfPortfolioSymbols(symbols.slice(0, 10))}
              >
                Top 10 from list
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {(mfPortfolioSymbols || []).map((s) => (
                <button
                  type="button"
                  key={s}
                  onClick={() => setMfPortfolioSymbols((prev) => (prev || []).filter((x) => x !== s))}
                  className="rounded border border-emerald-500/30 bg-emerald-950/20 px-2 py-1 font-mono text-[10px] text-emerald-200"
                >
                  {s} ×
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <label className="text-[10px] uppercase tracking-widest text-slate-500">Allocation method</label>
              <InfoTip text={UI_HELP.mf_allocation} />
              <select
                value={mfAllocationMethod}
                onChange={(e) => setMfAllocationMethod(e.target.value)}
                className="trading-input rounded border border-slate-600 bg-slate-950 px-2 py-1.5 font-mono text-[11px]"
              >
                <option value="equal">Equal-weight allocation</option>
                <option value="confidence_weighted">Confidence-weighted allocation</option>
              </select>
              <span className="font-mono text-[10px] text-slate-500">
                Selected: {mfPortfolioSymbols.length} (Run backtest uses portfolio mode when 2+)
              </span>
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => loadExternalSettings(provider)}
            className="trading-btn-primary flex items-center gap-2 rounded px-3 py-2 font-mono text-[11px]"
            disabled={state.busy}
          >
            Reload settings
            <InfoTip text={UI_HELP.reload_settings} />
          </button>
          <button
            type="button"
            onClick={() => onApplyExternalSettings(provider)}
            className="trading-btn flex items-center gap-2 rounded border border-indigo-500/50 bg-indigo-950/40 px-3 py-2 font-mono text-[11px] text-indigo-100 hover:bg-indigo-900/50"
            disabled={state.busy}
          >
            Apply tweaks
            <InfoTip text={UI_HELP.apply_tweaks} />
          </button>
          <button
            type="button"
            onClick={() => onExternalRun(provider, "signal")}
            className="trading-btn flex items-center gap-2 rounded border border-emerald-500/50 bg-emerald-950/30 px-3 py-2 font-mono text-[11px] text-emerald-100 hover:bg-emerald-900/40"
            disabled={state.busy}
          >
            Run signal
            <InfoTip text={UI_HELP.run_signal} />
          </button>
          <button
            type="button"
            onClick={() => onExternalRun(provider, "live")}
            className="trading-btn flex items-center gap-2 rounded border border-teal-500/50 bg-teal-950/30 px-3 py-2 font-mono text-[11px] text-teal-100 hover:bg-teal-900/40"
            disabled={state.busy}
          >
            Live snapshot
            <InfoTip text={UI_HELP.run_live} />
          </button>
          <button
            type="button"
            onClick={() => onExternalRun(provider, "backtest")}
            className="trading-btn flex items-center gap-2 rounded border border-violet-500/50 bg-violet-950/30 px-3 py-2 font-mono text-[11px] text-violet-100 hover:bg-violet-900/40"
            disabled={state.busy}
          >
            Run backtest
            <InfoTip text={UI_HELP.run_backtest_ext} />
          </button>
          <span className="self-center font-mono text-[10px] text-slate-500">{state.message}</span>
        </div>

        <div className="grid grid-cols-12 gap-4">
          <aside className="col-span-12 lg:col-span-5">
            <div className="trading-panel overflow-visible p-4">
              <div className="mb-3 flex items-center gap-2 border-b border-slate-700/60 pb-2">
                <span className="font-mono text-[10px] uppercase tracking-widest text-slate-500">Parameters</span>
                <InfoTip text="Each field maps to the service SETTINGS object. Run signal / live / backtest sends these values on every request (no need to Apply first). Apply tweaks still updates the service default store until restart." />
              </div>
              <div className="space-y-2">
                {fieldKeys.length === 0 && <p className="text-[11px] text-slate-500">No schema — is the service running?</p>}
                {fieldKeys.map((k) => renderSchemaControl(provider, k, schemaFields[k]))}
              </div>
            </div>
          </aside>

          <section className="col-span-12 space-y-4 lg:col-span-7">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {summaryItems.map(([k, v]) => (
                <div key={k} className="trading-panel rounded-md p-3">
                  <div className="flex items-start justify-between gap-1">
                    <span className="text-[10px] uppercase tracking-wide text-slate-500">{formatMetricLabel(k)}</span>
                    <InfoTip text={`Metric from last successful response: ${k}`} />
                  </div>
                  <div className="mt-1 font-mono text-sm font-semibold text-emerald-400">{formatMetricValue(k, v, chartCurrency)}</div>
                </div>
              ))}
            </div>

            {benchSummaryItems.length > 0 ? (
              <div className="space-y-2">
                <div className="font-mono text-[10px] uppercase tracking-widest text-amber-500/80">
                  Buy &amp; hold benchmark (equal-weight basket, dotted on chart)
                  <InfoTip text="Passive benchmark: same tickers and test window as the strategy; each leg is buy-and-hold with 1/N of initial capital." />
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {benchSummaryItems.map(([k, v]) => (
                    <div key={`bh-${k}`} className="trading-panel rounded-md border border-amber-900/30 p-3">
                      <div className="flex items-start justify-between gap-1">
                        <span className="text-[10px] uppercase tracking-wide text-slate-500">{formatMetricLabel(k)}</span>
                        <InfoTip text={`Buy & hold benchmark: ${k}`} />
                      </div>
                      <div className="mt-1 font-mono text-sm font-semibold text-amber-200/90">{formatMetricValue(k, v, chartCurrency)}</div>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <TradingEquityChart
              title="Strategy equity"
              currency={chartCurrency}
              primaryRows={rawEquity}
              benchmarkRows={rawBench}
            />

            {provider === "multi_factor" && Array.isArray(state.response?.allocation_table) && state.response.allocation_table.length > 0 ? (
              <div className="trading-panel p-4">
                <div className="mb-2 flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-slate-500">
                  Portfolio allocation table
                  <InfoTip text="Recommended portfolio weights from selected allocation method for your selected symbols." />
                </div>
                <div className="overflow-visible rounded border border-slate-700/60">
                  <table className="w-full text-left font-mono text-[10px] text-slate-300">
                    <thead className="bg-slate-900 text-slate-500">
                      <tr>
                        {Object.keys(state.response.allocation_table[0] || {}).map((h) => (
                          <th key={h} className="p-2">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {state.response.allocation_table.map((row, i) => (
                        <tr key={i} className="border-t border-slate-800">
                          {Object.values(row).map((cell, j) => (
                            <td key={j} className="p-2">
                              {String(cell)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {provider === "multi_factor" && Array.isArray(state.response?.portfolio_table) && state.response.portfolio_table.length > 0 ? (
              <div className="trading-panel p-4">
                <div className="mb-2 flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-slate-500">
                  Per-ticker model summary
                  <InfoTip text="Latest signal/probability and test stats for each selected ticker in the Multi-Factor basket run." />
                </div>
                <div className="overflow-visible rounded border border-slate-700/60">
                  <table className="w-full text-left font-mono text-[10px] text-slate-300">
                    <thead className="bg-slate-900 text-slate-500">
                      <tr>
                        {Object.keys(state.response.portfolio_table[0] || {}).map((h) => (
                          <th key={h} className="p-2">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {state.response.portfolio_table.map((row, i) => (
                        <tr key={i} className="border-t border-slate-800">
                          {Object.values(row).map((cell, j) => (
                            <td key={j} className="p-2">
                              {String(cell)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            {provider === "sector_based" && state.response?.strategy_summary ? (
              <div className="trading-panel p-4">
                <div className="mb-2 flex items-center gap-2 font-mono text-[10px] uppercase tracking-widest text-slate-500">
                  Per-strategy sleeve
                  <InfoTip text="Rows from sector engine strategy_summary: cash, open positions, PnL proxy per sleeve." />
                </div>
                <div className="overflow-visible rounded border border-slate-700/60">
                  <table className="w-full text-left font-mono text-[10px] text-slate-300">
                    <thead className="bg-slate-900 text-slate-500">
                      <tr>
                        {(state.response.strategy_summary[0] ? Object.keys(state.response.strategy_summary[0]) : []).map((h) => (
                          <th key={h} className="p-2">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {(state.response.strategy_summary || []).map((row, i) => (
                        <tr key={i} className="border-t border-slate-800">
                          {Object.values(row).map((cell, j) => (
                            <td key={j} className="p-2">
                              {String(cell)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            ) : null}

            <div className="trading-panel p-4">
              <div className="mb-2 flex items-center gap-2">
                <span className="font-mono text-[10px] uppercase tracking-widest text-slate-500">Raw payload</span>
                <InfoTip text="Full JSON for debugging, copying into notebooks, or verifying server responses." />
                <button
                  type="button"
                  className="ml-auto rounded border border-slate-600 bg-slate-900 px-2 py-1 font-mono text-[10px] text-slate-300 hover:bg-slate-800"
                  onClick={async () => {
                    const txt = JSON.stringify(state.response, null, 2);
                    try {
                      await navigator.clipboard.writeText(txt);
                      setExternalState((prev) => ({
                        ...prev,
                        [provider]: { ...prev[provider], message: "Raw payload copied to clipboard" },
                      }));
                    } catch {
                      setExternalState((prev) => ({
                        ...prev,
                        [provider]: { ...prev[provider], message: "Clipboard copy failed" },
                      }));
                    }
                  }}
                >
                  Copy JSON
                </button>
              </div>
              <pre className="overflow-visible rounded border border-slate-800 bg-slate-950 p-3 font-mono text-[10px] leading-relaxed text-slate-400">
                {JSON.stringify(state.response, null, 2)}
              </pre>
            </div>
          </section>
        </div>
      </div>
    );
  }

  const tabBtn = (id, label, helpKey) => (
    <button
      type="button"
      onClick={() => setActiveTab(id)}
      className={`flex items-center gap-2 rounded-t border border-b-0 px-4 py-2.5 font-mono text-[11px] transition-colors ${
        activeTab === id
          ? "border-emerald-500/50 bg-slate-900 text-emerald-300"
          : "border-transparent bg-slate-950/50 text-slate-500 hover:bg-slate-900/80 hover:text-slate-300"
      }`}
    >
      {label}
      <InfoTip text={UI_HELP[helpKey]} />
    </button>
  );

  const deskTabBtn = (id, label) => (
    <button
      type="button"
      onClick={() => setSbsDeskTab(id)}
      className={`rounded-t border border-b-0 px-3 py-2 font-mono text-[10px] transition-colors ${
        sbsDeskTab === id
          ? "border-slate-600 bg-slate-900 text-emerald-300"
          : "border-transparent bg-slate-950/50 text-slate-500 hover:bg-slate-900/80 hover:text-slate-300"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-[#0a0e14] bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-slate-900/80 via-[#0a0e14] to-[#0a0e14] text-slate-100">
      <RunProgressOverlay
        open={Boolean(overlay?.open)}
        title={overlay?.title || ""}
        subtitle={overlay?.subtitle}
        phases={overlay?.phases || []}
        currentStep={overlay?.step ?? 0}
        progressPct={overlay?.pct ?? 0}
        elapsedSeconds={overlay?.elapsed ?? 0}
        completedSteps={overlay?.completedSteps ?? 0}
        totalSteps={overlay?.totalSteps ?? 0}
      />

      <header className="sticky top-0 z-50 flex shrink-0 flex-col gap-2 border-b border-emerald-500/20 bg-[#0a0e14] px-3 py-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="font-mono text-[10px] uppercase tracking-[0.25em] text-emerald-500/70">Strategy &amp; Indicator Lab</div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-50 sm:text-2xl">Advanced Trading Lab</h1>
        </div>
        <div className="font-mono text-[10px] text-slate-500">SBS API · 8001 · External MF 8501 · Sector 8502</div>
      </header>

      <nav className="sticky top-16 z-40 flex shrink-0 flex-wrap gap-1 border-b border-slate-800 bg-[#0a0e14] px-3 py-1">
        {tabBtn("sbs", "SBS Lab", "tab_sbs")}
        {tabBtn("multi_factor", "Multi-Factor", "tab_mf")}
        {tabBtn("sector_based", "Sector-based", "tab_sector")}
      </nav>

      <div className="flex flex-1 flex-col border-slate-800 bg-slate-950/40 backdrop-blur-sm">
        {activeTab === "sbs" && (
            <div className="flex flex-col gap-2 p-3">
              <div className="sticky top-[6.25rem] z-30 -mx-3 shrink-0 space-y-2 border-b border-slate-800/80 bg-[#0a0e14] px-3 pb-2">
                {sharedControls}
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] uppercase tracking-wider text-slate-500">Capital</span>
                    <InfoTip text={UI_HELP.capital} />
                  </div>
                  <input
                    type="number"
                    value={capital}
                    onChange={(e) => setCapital(e.target.value)}
                    className="trading-input w-32 rounded border border-slate-600 bg-slate-950 px-2 py-1.5 font-mono text-[11px]"
                  />
                  <button
                    type="button"
                    onClick={() => onRun()}
                    className="trading-btn-primary flex items-center gap-2 rounded px-4 py-2 font-mono text-[11px]"
                    disabled={loading || !symbol}
                  >
                    Run backtest
                    <InfoTip text={UI_HELP.run_backtest} />
                  </button>
                  <button
                    type="button"
                    onClick={onScan}
                    className="trading-btn flex items-center gap-2 rounded border border-indigo-500/40 bg-indigo-950/30 px-4 py-2 font-mono text-[11px] text-indigo-100 hover:bg-indigo-900/40"
                    disabled={loading || !symbol}
                  >
                    Scan universe
                    <InfoTip text={UI_HELP.scan} />
                  </button>
                </div>
                {sourceLabel && (
                  <div className="font-mono text-[10px] text-slate-500">
                    Source: {sourceLabel}
                    <InfoTip text="Data vendor label returned by the SBS backend for this mode." className="ml-1" />
                  </div>
                )}
                {stocksError && <div className="font-mono text-[11px] text-rose-400">{stocksError}</div>}
              </div>

              <div className="relative flex h-[100vh] min-h-[48rem] max-h-none shrink-0 flex-col">
                <ChartPanel className="h-full" candles={chartCandles} signals={result?.signals ?? []} />
                {chartLoading ? (
                  <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-slate-950/55 backdrop-blur-[1px]">
                    <span className="rounded border border-slate-600 bg-slate-900/90 px-3 py-1.5 font-mono text-[11px] text-slate-200">
                      Loading chart…
                    </span>
                  </div>
                ) : null}
              </div>

              <div className="shrink-0">
                <nav className="flex flex-wrap gap-1 border-b border-slate-800">
                  {deskTabBtn("strategy", "Strategy")}
                  {deskTabBtn("indicator", "Indicator")}
                  {deskTabBtn("tester", "Tester")}
                  {deskTabBtn("scanner", "Scanner")}
                  {deskTabBtn("logs", "Logs")}
                </nav>
                <div className="h-auto overflow-visible border border-t-0 border-slate-800 bg-slate-950/60 p-3">
                  {sbsDeskTab === "strategy" && (
                    <div className="space-y-3">
                      <div className="rounded border border-slate-700 bg-slate-900 p-3">
                        <div className="mb-2 text-sm font-semibold text-slate-200">Strategy Library</div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={onSaveStrategy}
                            className="trading-btn-primary rounded px-3 py-1.5 font-mono text-[10px]"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={onSaveStrategyAs}
                            className="trading-btn rounded border border-slate-600 bg-slate-800 px-3 py-1.5 font-mono text-[10px] hover:bg-slate-700"
                          >
                            Save As
                          </button>
                          <select
                            value={librarySelectId}
                            onChange={(e) => setLibrarySelectId(e.target.value)}
                            className="trading-input min-w-[10rem] rounded border border-slate-600 bg-slate-950 px-2 py-1.5 font-mono text-[10px]"
                          >
                            <option value="">Select saved strategy…</option>
                            {strategyLibrary.strategies.map((s) => (
                              <option key={s.id} value={s.id}>
                                {s.name}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={onLoadStrategy}
                            disabled={!librarySelectId && !activeStrategyId}
                            className="trading-btn rounded border border-slate-600 bg-slate-800 px-3 py-1.5 font-mono text-[10px] hover:bg-slate-700 disabled:opacity-40"
                          >
                            Load
                          </button>
                          <button
                            type="button"
                            onClick={onDuplicateStrategy}
                            disabled={!librarySelectId && !activeStrategyId}
                            className="trading-btn rounded border border-slate-600 bg-slate-800 px-3 py-1.5 font-mono text-[10px] hover:bg-slate-700 disabled:opacity-40"
                          >
                            Duplicate
                          </button>
                          <button
                            type="button"
                            onClick={onDeleteStrategy}
                            disabled={!librarySelectId && !activeStrategyId}
                            className="trading-btn rounded border border-rose-500/40 bg-rose-950/30 px-3 py-1.5 font-mono text-[10px] text-rose-100 hover:bg-rose-900/40 disabled:opacity-40"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={onResetStrategyDefaults}
                            className="trading-btn rounded border border-slate-600 bg-slate-800 px-3 py-1.5 font-mono text-[10px] hover:bg-slate-700"
                          >
                            Reset Defaults
                          </button>
                        </div>
                        {activeStrategyId ? (
                          <div className="mt-2 font-mono text-[10px] text-slate-500">
                            Active: {strategyLibrary.strategies.find((s) => s.id === activeStrategyId)?.name || "—"}
                          </div>
                        ) : (
                          <div className="mt-2 font-mono text-[10px] text-slate-500">Active: unsaved draft</div>
                        )}
                      </div>
                      <CodeEditor
                        title="Strategy Editor (Python-like)"
                        value={strategyCode}
                        onChange={(v) => {
                          setStrategyCode(v);
                          setActiveStrategyId(null);
                        }}
                        hint="Use: buy = True / sell = True with indicators"
                      />
                    </div>
                  )}
                  {sbsDeskTab === "indicator" && (
                    <CodeEditor
                      title="Custom Indicator Builder"
                      value={indicatorCode}
                      onChange={(v) => {
                        setIndicatorCode(v);
                        setActiveStrategyId(null);
                      }}
                      hint="Define functions like my_indicator(), return line/bands/signals"
                    />
                  )}
                  {sbsDeskTab === "tester" && (
                    <div className="space-y-3">
                      <TradingEquityChart
                        title="Strategy equity"
                        currency={chartCurrency}
                        primaryRows={mapEquityCurveRows(result?.equity_curve, chartCandles, result?.trades)}
                      />
                      <MetricsPanel result={result} scanResults={scanResults} aggregateSignals={aggregateSignals} symbol={symbol} onSelectSymbol={onSelectSymbol} onAnalyzeSelected={handleAnalyzeSelected} analyzeDisabled={loading || !selectedScanSymbol} view="metrics" />
                      <MetricsPanel result={result} scanResults={scanResults} aggregateSignals={aggregateSignals} symbol={symbol} onSelectSymbol={onSelectSymbol} onAnalyzeSelected={handleAnalyzeSelected} analyzeDisabled={loading || !selectedScanSymbol} view="trades" />
                    </div>
                  )}
                  {sbsDeskTab === "scanner" && (
                    <MetricsPanel result={result} scanResults={scanResults} aggregateSignals={aggregateSignals} symbol={symbol} onSelectSymbol={onSelectSymbol} onAnalyzeSelected={handleAnalyzeSelected} analyzeDisabled={loading || !selectedScanSymbol} view="scanner" />
                  )}
                  {sbsDeskTab === "logs" && (
                    <MetricsPanel result={result} scanResults={scanResults} aggregateSignals={aggregateSignals} symbol={symbol} onSelectSymbol={onSelectSymbol} onAnalyzeSelected={handleAnalyzeSelected} analyzeDisabled={loading || !selectedScanSymbol} view="logs" />
                  )}
                </div>
              </div>
            </div>
        )}
        {activeTab === "multi_factor" && (
          <div className="flex flex-col p-3">{renderExternalPage("multi_factor")}</div>
        )}
        {activeTab === "sector_based" && (
          <div className="flex flex-col p-3">{renderExternalPage("sector_based")}</div>
        )}
      </div>
    </div>
  );
}
