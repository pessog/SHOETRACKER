// Pure backup logic: serialize state to JSON and validate an imported JSON document.
import { SCHEMA_VERSION, MAX_ENTRIES, ValidationError, parseTenths, isValidISODate } from './model.js';

export const BACKUP_APP_ID = 'shoe-tracker';

export function serializeState(state, now = new Date()) {
  const doc = {
    app: BACKUP_APP_ID,
    exportedAt: now.toISOString(),
    schemaVersion: SCHEMA_VERSION,
    shoes: state.shoes,
    runs: state.runs,
  };
  return JSON.stringify(doc, null, 2);
}

export function backupFileName(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `shoe_tracker_${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}_${p(now.getHours())}${p(now.getMinutes())}.json`;
}

function isNonEmptyString(v) {
  return typeof v === 'string' && v.trim() !== '';
}

function isOneDecimal(v, { allowZero }) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return false;
  const tenths = parseTenths(String(v));
  if (tenths === null) return false;
  return allowZero ? tenths >= 0 : tenths > 0;
}

// Parses and validates the text of a backup file. Returns a clean state or throws ValidationError.
// Nothing is written here: the caller replaces data only after the user confirms.
export function parseBackup(text) {
  let doc;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new ValidationError('הקובץ אינו קובץ JSON תקין.');
  }
  return validateStateShape(doc);
}

export function validateStateShape(doc) {
  const errors = [];
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new ValidationError('מבנה הקובץ אינו תקין.');
  }
  if (doc.schemaVersion !== SCHEMA_VERSION) {
    throw new ValidationError(`גרסת הקובץ אינה נתמכת (נדרשת גרסה ${SCHEMA_VERSION}).`);
  }
  if (!Array.isArray(doc.shoes) || !Array.isArray(doc.runs)) {
    throw new ValidationError('בקובץ חסרות רשימות נעליים או ריצות.');
  }

  const shoeIds = new Set();
  const shoes = doc.shoes.map((s, i) => {
    const where = `נעל ${i + 1}`;
    if (!s || typeof s !== 'object') {
      errors.push(`${where}: רשומה לא תקינה.`);
      return null;
    }
    if (!isNonEmptyString(s.id)) errors.push(`${where}: חסר מזהה.`);
    else if (shoeIds.has(s.id)) errors.push(`${where}: מזהה כפול.`);
    else shoeIds.add(s.id);
    if (!isNonEmptyString(s.name)) errors.push(`${where}: חסר שם.`);
    if (s.brand !== undefined && typeof s.brand !== 'string') errors.push(`${where}: מותג לא תקין.`);
    if (s.model !== undefined && typeof s.model !== 'string') errors.push(`${where}: דגם לא תקין.`);
    if (!isOneDecimal(s.initialKm, { allowZero: true })) errors.push(`${where}: קילומטרים קודמים לא תקינים.`);
    if (!Number.isInteger(s.thresholdKm) || s.thresholdKm <= 0) errors.push(`${where}: סף החלפה לא תקין.`);
    else if (typeof s.initialKm === 'number' && s.thresholdKm <= s.initialKm) {
      errors.push(`${where}: סף ההחלפה חייב להיות גדול מהקילומטרים הקודמים.`);
    }
    if (s.status !== 'active' && s.status !== 'retired') errors.push(`${where}: סטטוס לא תקין.`);
    if (typeof s.createdAt !== 'string' || Number.isNaN(Date.parse(s.createdAt))) {
      errors.push(`${where}: תאריך יצירה לא תקין.`);
    }
    return {
      id: s.id,
      name: typeof s.name === 'string' ? s.name.trim() : '',
      brand: typeof s.brand === 'string' ? s.brand.trim() : '',
      model: typeof s.model === 'string' ? s.model.trim() : '',
      initialKm: s.initialKm,
      thresholdKm: s.thresholdKm,
      status: s.status,
      createdAt: s.createdAt,
    };
  });

  const runIds = new Set();
  const runs = doc.runs.map((r, i) => {
    const where = `ריצה ${i + 1}`;
    if (!r || typeof r !== 'object') {
      errors.push(`${where}: רשומה לא תקינה.`);
      return null;
    }
    if (!isNonEmptyString(r.id)) errors.push(`${where}: חסר מזהה.`);
    else if (runIds.has(r.id)) errors.push(`${where}: מזהה כפול.`);
    else runIds.add(r.id);
    if (!isValidISODate(r.date)) errors.push(`${where}: תאריך לא תקין.`);
    if (r.note !== undefined && typeof r.note !== 'string') errors.push(`${where}: הערה לא תקינה.`);
    if (!Array.isArray(r.entries) || r.entries.length < 1 || r.entries.length > MAX_ENTRIES) {
      errors.push(`${where}: צריכות להיות בה נעל אחת או שתיים.`);
      return null;
    }
    const used = new Set();
    r.entries.forEach((e, j) => {
      const ew = `${where}, נעל ${j + 1}`;
      if (!e || typeof e !== 'object') {
        errors.push(`${ew}: רשומה לא תקינה.`);
        return;
      }
      if (!shoeIds.has(e.shoeId)) errors.push(`${ew}: מפנה לנעל שלא קיימת.`);
      if (used.has(e.shoeId)) errors.push(`${where}: אותה נעל מופיעה פעמיים.`);
      used.add(e.shoeId);
      if (!isOneDecimal(e.km, { allowZero: false })) errors.push(`${ew}: קילומטרים לא תקינים.`);
    });
    return {
      id: r.id,
      date: r.date,
      note: typeof r.note === 'string' ? r.note.trim() : '',
      entries: r.entries.map((e) => ({ shoeId: e && e.shoeId, km: e && e.km })),
    };
  });

  if (errors.length) {
    const shown = errors.slice(0, 8);
    if (errors.length > shown.length) shown.push(`ועוד ${errors.length - shown.length} שגיאות.`);
    throw new ValidationError(shown);
  }

  return {
    schemaVersion: SCHEMA_VERSION,
    shoes,
    runs,
    lastExportAt: null,
  };
}
