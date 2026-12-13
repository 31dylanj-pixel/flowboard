import {
  createSeedState,
  normaliseState,
  STORAGE_VERSION,
} from "./data.js";

export const STATE_KEY = "flowboard.state.v1";
export const THEME_KEY = "flowboard.theme";
export const DEFAULT_THEME = "light";

function resolveStorage(storage) {
  if (storage) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Reads saved data and always returns a usable application state.
 * "source" is useful for showing one-time recovery messages.
 */
export function loadStoredState({ storage, now = new Date() } = {}) {
  const target = resolveStorage(storage);
  const fallback = {
    state: createSeedState(now),
    source: "seed",
    warning: null,
  };

  if (!target) {
    return { ...fallback, warning: "Local storage is unavailable." };
  }

  try {
    const raw = target.getItem(STATE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    if (parsed?.version !== STORAGE_VERSION) {
      return { ...fallback, warning: "Older sample data was refreshed." };
    }
    const state = normaliseState(parsed, now);
    if (!state) {
      return { ...fallback, warning: "Saved data was unreadable and reset." };
    }
    return { state, source: "storage", warning: null };
  } catch {
    return { ...fallback, warning: "Saved data could not be loaded." };
  }
}

export function persistState(state, { storage } = {}) {
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    target.setItem(STATE_KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

export function loadStoredTheme({ storage, prefersDark = false } = {}) {
  const target = resolveStorage(storage);
  if (!target) return prefersDark ? "dark" : "light";
  try {
    const value = target.getItem(THEME_KEY);
    return value === "dark" || value === "light"
      ? value
      : prefersDark
        ? "dark"
        : "light";
  } catch {
    return prefersDark ? "dark" : "light";
  }
}

export function persistTheme(theme, { storage } = {}) {
  if (theme !== "light" && theme !== "dark") return false;
  const target = resolveStorage(storage);
  if (!target) return false;
  try {
    target.setItem(THEME_KEY, theme);
    return true;
  } catch {
    return false;
  }
}

export function resetStoredState({ storage, now = new Date() } = {}) {
  const state = createSeedState(now);
  const target = resolveStorage(storage);
  if (target) {
    try {
      target.setItem(STATE_KEY, JSON.stringify(state));
    } catch {
      // Keep the in-memory reset even if persistence is blocked.
    }
  }
  return state;
}
