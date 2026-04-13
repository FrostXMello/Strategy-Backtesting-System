const API = "http://127.0.0.1:8001/api";

export async function getStocks(mode = "india") {
  const r = await fetch(`${API}/stocks?mode=${encodeURIComponent(mode)}`);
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

