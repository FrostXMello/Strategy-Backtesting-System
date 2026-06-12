export const LIBRARY_KEY = "sbs.strategyLibrary.v1";
export const DRAFT_KEY = "sbs.draft.v1";

export function loadLibrary() {
  try {
    const raw = localStorage.getItem(LIBRARY_KEY);
    if (!raw) return { strategies: [] };
    const parsed = JSON.parse(raw);
    const strategies = Array.isArray(parsed?.strategies) ? parsed.strategies : [];
    return { strategies };
  } catch {
    return { strategies: [] };
  }
}

export function saveLibrary(library) {
  localStorage.setItem(LIBRARY_KEY, JSON.stringify(library));
}

export function loadDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.strategyCode !== "string") return null;
    return {
      strategyCode: parsed.strategyCode,
      indicatorCode: typeof parsed.indicatorCode === "string" ? parsed.indicatorCode : "",
    };
  } catch {
    return null;
  }
}

export function saveDraft({ strategyCode, indicatorCode }) {
  localStorage.setItem(
    DRAFT_KEY,
    JSON.stringify({
      strategyCode,
      indicatorCode,
    }),
  );
}

export function createStrategyEntry({ name, strategyCode, indicatorCode, tags = [] }) {
  const now = new Date().toISOString();
  const id =
    typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `strategy-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  return {
    id,
    name,
    strategyCode,
    indicatorCode,
    createdAt: now,
    updatedAt: now,
    tags: Array.isArray(tags) ? tags : [],
  };
}
