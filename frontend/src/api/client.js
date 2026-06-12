const API = "/api";

export async function getStocks(mode = "india") {
  const r = await fetch(`${API}/stocks?mode=${encodeURIComponent(mode)}`);
  return r.json();
}

export async function getOhlcv({ mode, symbol, interval, period }) {
  const q = new URLSearchParams({ mode, interval, period });
  const r = await fetch(`${API}/stocks/${encodeURIComponent(symbol)}/ohlcv?${q.toString()}`);
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function runStrategy(payload) {
  const r = await fetch(`${API}/strategy/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function scanStrategy(payload) {
  const r = await fetch(`${API}/scanner`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function getModes() {
  const r = await fetch(`${API}/modes`);
  return r.json();
}

export async function getAggregateSignals({ mode, symbol, interval, period }) {
  const q = new URLSearchParams({
    mode,
    symbol,
    interval,
    period,
  });
  const r = await fetch(`${API}/signals/aggregate?${q.toString()}`);
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function getExternalSettingsSchema(provider) {
  const r = await fetch(`${API}/external/${encodeURIComponent(provider)}/settings/schema`);
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function getExternalSettingsCurrent(provider) {
  const r = await fetch(`${API}/external/${encodeURIComponent(provider)}/settings/current`);
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function applyExternalSettings(provider, settings) {
  const r = await fetch(`${API}/external/${encodeURIComponent(provider)}/settings/apply`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ settings }),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function runExternalSignal(provider, payload) {
  const r = await fetch(`${API}/external/${encodeURIComponent(provider)}/signals`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function runExternalBacktest(provider, payload) {
  const r = await fetch(`${API}/external/${encodeURIComponent(provider)}/backtest/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function runExternalPortfolioBacktest(provider, payload) {
  const r = await fetch(`${API}/external/${encodeURIComponent(provider)}/backtest/portfolio/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function startExternalBacktest(provider, payload) {
  const r = await fetch(`${API}/external/${encodeURIComponent(provider)}/backtest/start`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function getExternalBacktestJob(provider, jobId) {
  const r = await fetch(`${API}/external/${encodeURIComponent(provider)}/backtest/jobs/${encodeURIComponent(jobId)}`);
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

export async function runExternalLive(provider, payload) {
  const r = await fetch(`${API}/external/${encodeURIComponent(provider)}/live/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

