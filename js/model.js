// Pure data and logic layer. No DOM, no storage. Every mutation returns a new state.
// All kilometer arithmetic is done in integer tenths to avoid floating point drift.

export const SCHEMA_VERSION = 1;
export const MAX_ENTRIES = 2;
export const WARNING_RATIO_NUM = 8; // 80% expressed as 8/10
export const WARNING_RATIO_DEN = 10;

export class ValidationError extends Error {
  constructor(messages) {
    const list = Array.isArray(messages) ? messages : [messages];
    super(list.join('\n'));
    this.name = 'ValidationError';
    this.messages = list;
  }
}

export function emptyState() {
  return { schemaVersion: SCHEMA_VERSION, shoes: [], runs: [], lastExportAt: null };
}

export function newId() {
  return crypto.randomUUID();
}

// ---------- number helpers ----------

const DECIMAL_RE = /^(\d+(\.\d?)?|\.\d)$/;
const INTEGER_RE = /^\d+$/;

function normalizeNumberText(value) {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  if (typeof value !== 'string') return '';
  return value.trim().replace(',', '.');
}

// Parses a value with at most one decimal place. Returns tenths (integer) or null if invalid.
export function parseTenths(value) {
  const text = normalizeNumberText(value);
  if (!DECIMAL_RE.test(text)) return null;
  const [whole, frac = ''] = text.split('.');
  const tenths = Number(whole || '0') * 10 + Number(frac || '0');
  return Number.isSafeInteger(tenths) ? tenths : null;
}

export function tenthsToKm(tenths) {
  return tenths / 10;
}

export function kmToTenths(km) {
  return Math.round(km * 10);
}

export function formatKm(km) {
  const tenths = kmToTenths(km);
  const sign = tenths < 0 ? '-' : '';
  const abs = Math.abs(tenths);
  const whole = Math.floor(abs / 10);
  const frac = abs % 10;
  return sign + whole.toLocaleString('he-IL') + (frac ? '.' + frac : '');
}

// ---------- date helpers ----------

const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function todayISO(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isValidISODate(text) {
  if (typeof text !== 'string') return false;
  const match = DATE_RE.exec(text);
  if (!match) return false;
  const [, y, m, d] = match.map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

// ---------- shoe validation ----------

function cleanText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// Validates raw shoe form input. Returns normalized fields or throws ValidationError.
export function validateShoeInput(input) {
  const errors = [];
  const name = cleanText(input.name);
  if (!name) errors.push('יש להזין שם לנעל.');

  const initialRaw = normalizeNumberText(input.initialKm);
  let initialTenths = 0;
  if (initialRaw !== '') {
    initialTenths = parseTenths(initialRaw);
    if (initialTenths === null) {
      errors.push('קילומטרים קודמים: מספר 0 ומעלה, עם ספרה אחת לכל היותר אחרי הנקודה.');
    }
  }

  const thresholdRaw = normalizeNumberText(input.thresholdKm);
  let threshold = null;
  if (thresholdRaw === '') {
    errors.push('יש להזין סף החלפה.');
  } else if (!INTEGER_RE.test(thresholdRaw) || Number(thresholdRaw) <= 0) {
    errors.push('סף החלפה: מספר שלם גדול מ 0.');
  } else {
    threshold = Number(thresholdRaw);
  }

  if (threshold !== null && initialTenths !== null && threshold * 10 <= initialTenths) {
    errors.push('סף ההחלפה חייב להיות גדול מהקילומטרים הקודמים.');
  }

  if (errors.length) throw new ValidationError(errors);

  return {
    name,
    brand: cleanText(input.brand),
    model: cleanText(input.model),
    initialKm: tenthsToKm(initialTenths),
    thresholdKm: threshold,
  };
}

// ---------- shoe operations ----------

export function findShoe(state, id) {
  return state.shoes.find((s) => s.id === id) || null;
}

export function addShoe(state, input, now = new Date()) {
  const fields = validateShoeInput(input);
  const shoe = {
    id: newId(),
    ...fields,
    status: 'active',
    createdAt: now.toISOString(),
  };
  return { state: { ...state, shoes: [...state.shoes, shoe] }, shoe };
}

export function updateShoe(state, id, input) {
  const existing = findShoe(state, id);
  if (!existing) throw new ValidationError('הנעל לא נמצאה.');
  const fields = validateShoeInput(input);
  const shoe = { ...existing, ...fields };
  return { ...state, shoes: state.shoes.map((s) => (s.id === id ? shoe : s)) };
}

export function setShoeStatus(state, id, status) {
  if (status !== 'active' && status !== 'retired') throw new ValidationError('סטטוס לא חוקי.');
  if (!findShoe(state, id)) throw new ValidationError('הנעל לא נמצאה.');
  return {
    ...state,
    shoes: state.shoes.map((s) => (s.id === id ? { ...s, status } : s)),
  };
}

export function countRunsForShoe(state, id) {
  return state.runs.filter((r) => r.entries.some((e) => e.shoeId === id)).length;
}

export function deleteShoe(state, id) {
  if (!findShoe(state, id)) throw new ValidationError('הנעל לא נמצאה.');
  const runCount = countRunsForShoe(state, id);
  if (runCount > 0) {
    throw new ValidationError(
      `אי אפשר למחוק נעל שיש לה ריצות (${runCount}). אפשר להעביר אותה לפרישה, וההיסטוריה תישמר.`
    );
  }
  return { ...state, shoes: state.shoes.filter((s) => s.id !== id) };
}

// ---------- run validation ----------

// input: { date, note, entries: [{ shoeId, km }] }, km may be string or number.
// options.editingRunId allows retired shoes that were already part of that run.
export function validateRunInput(state, input, { editingRunId = null, today = todayISO() } = {}) {
  const errors = [];

  const date = cleanText(input.date);
  if (!isValidISODate(date)) {
    errors.push('יש לבחור תאריך תקין.');
  } else if (date > today) {
    errors.push('אי אפשר לתעד ריצה בתאריך עתידי.');
  }

  const rawEntries = Array.isArray(input.entries) ? input.entries : [];
  const entries = rawEntries.filter((e) => e && (cleanText(e.shoeId) || normalizeNumberText(e.km)));

  if (entries.length === 0) errors.push('יש לבחור לפחות נעל אחת.');
  if (entries.length > MAX_ENTRIES) errors.push('אפשר לבחור עד שתי נעליים בריצה.');

  let allowedRetired = new Set();
  if (editingRunId) {
    const original = state.runs.find((r) => r.id === editingRunId);
    if (!original) {
      errors.push('הריצה לא נמצאה.');
    } else {
      allowedRetired = new Set(original.entries.map((e) => e.shoeId));
    }
  }

  const seen = new Set();
  const normalized = [];
  entries.slice(0, MAX_ENTRIES).forEach((entry, index) => {
    const label = entries.length > 1 ? `נעל ${index + 1}: ` : '';
    const shoeId = cleanText(entry.shoeId);
    const shoe = shoeId ? findShoe(state, shoeId) : null;

    if (!shoeId) {
      errors.push(`${label}יש לבחור נעל.`);
    } else if (!shoe) {
      errors.push(`${label}הנעל לא נמצאה.`);
    } else if (shoe.status !== 'active' && !allowedRetired.has(shoeId)) {
      errors.push(`${label}הנעל "${shoe.name}" בפרישה ולא ניתן לבחור בה.`);
    } else if (seen.has(shoeId)) {
      errors.push('אי אפשר לבחור את אותה נעל פעמיים.');
    }
    if (shoeId) seen.add(shoeId);

    const tenths = parseTenths(entry.km);
    if (tenths === null || tenths <= 0) {
      errors.push(`${label}קילומטרים: מספר גדול מ 0, עם ספרה אחת לכל היותר אחרי הנקודה.`);
    }

    normalized.push({ shoeId, km: tenths === null ? 0 : tenthsToKm(tenths) });
  });

  if (errors.length) throw new ValidationError([...new Set(errors)]);

  return { date, note: cleanText(input.note), entries: normalized };
}

// ---------- run operations ----------

export function addRun(state, input, options = {}) {
  const fields = validateRunInput(state, input, { ...options, editingRunId: null });
  const run = { id: newId(), ...fields };
  return { state: { ...state, runs: [...state.runs, run] }, run };
}

export function updateRun(state, id, input, options = {}) {
  const fields = validateRunInput(state, input, { ...options, editingRunId: id });
  return {
    ...state,
    runs: state.runs.map((r) => (r.id === id ? { ...r, ...fields } : r)),
  };
}

export function deleteRun(state, id) {
  if (!state.runs.some((r) => r.id === id)) throw new ValidationError('הריצה לא נמצאה.');
  return { ...state, runs: state.runs.filter((r) => r.id !== id) };
}

// ---------- derived values ----------

export function runTotalTenths(run) {
  return run.entries.reduce((sum, e) => sum + kmToTenths(e.km), 0);
}

export function runTotalKm(run) {
  return tenthsToKm(runTotalTenths(run));
}

// Live total for an unsaved form: invalid values count as 0.
export function draftTotalKm(kmValues) {
  const tenths = kmValues.reduce((sum, v) => {
    const t = parseTenths(v);
    return sum + (t === null ? 0 : t);
  }, 0);
  return tenthsToKm(tenths);
}

export function shoeTotalTenths(state, shoe) {
  let total = kmToTenths(shoe.initialKm);
  for (const run of state.runs) {
    for (const entry of run.entries) {
      if (entry.shoeId === shoe.id) total += kmToTenths(entry.km);
    }
  }
  return total;
}

export function statusFor(totalTenths, thresholdKm) {
  const thresholdTenths = thresholdKm * 10;
  if (totalTenths >= thresholdTenths) return 'replace';
  if (totalTenths * WARNING_RATIO_DEN >= thresholdTenths * WARNING_RATIO_NUM) return 'warning';
  return 'ok';
}

export function shoeStats(state, shoe) {
  const totalTenths = shoeTotalTenths(state, shoe);
  const thresholdTenths = shoe.thresholdKm * 10;
  return {
    totalKm: tenthsToKm(totalTenths),
    thresholdKm: shoe.thresholdKm,
    remainingKm: tenthsToKm(thresholdTenths - totalTenths),
    percent: thresholdTenths > 0 ? (totalTenths / thresholdTenths) * 100 : 0,
    status: statusFor(totalTenths, shoe.thresholdKm),
  };
}

export function activeShoes(state) {
  return state.shoes.filter((s) => s.status === 'active');
}

// Runs newest first. Same date keeps reverse insertion order (latest logged first).
export function sortedRuns(state) {
  return state.runs
    .map((run, index) => ({ run, index }))
    .sort((a, b) => (a.run.date === b.run.date ? b.index - a.index : a.run.date < b.run.date ? 1 : -1))
    .map((x) => x.run);
}

// The first shoe of the most recently logged run, if still active. Used to preselect the form.
export function lastUsedActiveShoeId(state) {
  for (let i = state.runs.length - 1; i >= 0; i--) {
    for (const entry of state.runs[i].entries) {
      const shoe = findShoe(state, entry.shoeId);
      if (shoe && shoe.status === 'active') return shoe.id;
    }
  }
  const active = activeShoes(state);
  return active.length ? active[0].id : '';
}
