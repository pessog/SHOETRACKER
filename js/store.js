// Persistence: the whole state is one JSON document under a single localStorage key.
import { emptyState } from './model.js';
import { validateStateShape } from './backup.js';

const KEY = 'shoeTracker.v1';
const CORRUPT_KEY = 'shoeTracker.corrupt';

export function loadState() {
  let raw;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return { state: emptyState(), warning: 'האחסון המקומי אינו זמין. הנתונים לא יישמרו.' };
  }
  if (!raw) return { state: emptyState(), warning: null };

  try {
    const parsed = JSON.parse(raw);
    const state = validateStateShape(parsed);
    state.lastExportAt = typeof parsed.lastExportAt === 'string' ? parsed.lastExportAt : null;
    return { state, warning: null };
  } catch {
    // Keep the unreadable data aside instead of destroying it, then start clean.
    try {
      localStorage.setItem(CORRUPT_KEY, raw);
    } catch {
      /* ignore */
    }
    return {
      state: emptyState(),
      warning: 'הנתונים השמורים פגומים ולא נטענו. אפשר לשחזר מקובץ גיבוי.',
    };
  }
}

export function saveState(state) {
  localStorage.setItem(KEY, JSON.stringify(state));
}

// Asks the browser to exempt this origin's storage from automatic eviction where supported.
export async function requestPersistentStorage() {
  try {
    if (navigator.storage && navigator.storage.persist) {
      if (await navigator.storage.persisted()) return true;
      return await navigator.storage.persist();
    }
  } catch {
    /* unsupported */
  }
  return null;
}
