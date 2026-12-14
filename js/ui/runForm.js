import {
  addRun,
  updateRun,
  deleteRun,
  activeShoes,
  findShoe,
  draftTotalKm,
  formatKm,
  todayISO,
  lastUsedActiveShoeId,
  MAX_ENTRIES,
} from '../model.js';
import { h, clear, errorBox, confirmDialog, shoeLabel } from './dom.js';

export function renderRunForm(ctx, runId) {
  const { state } = ctx;
  const editing = runId ? state.runs.find((r) => r.id === runId) : null;
  const view = h('section', { class: 'view' });

  if (runId && !editing) {
    view.append(h('h1', {}, 'הריצה לא נמצאה'), h('a', { class: 'btn secondary', href: '#/history' }, 'חזרה להיסטוריה'));
    return view;
  }

  // Shoes the user may pick: active ones, plus retired shoes already in the run being edited.
  const selectable = activeShoes(state).slice();
  if (editing) {
    for (const entry of editing.entries) {
      const shoe = findShoe(state, entry.shoeId);
      if (shoe && !selectable.includes(shoe)) selectable.push(shoe);
    }
  }

  view.append(h('h1', {}, editing ? 'עריכת ריצה' : 'תיעוד ריצה'));

  if (selectable.length === 0) {
    view.append(
      h(
        'div',
        { class: 'empty' },
        h('p', {}, 'כדי לתעד ריצה צריך לפחות נעל פעילה אחת.'),
        h('button', { type: 'button', class: 'btn primary', onclick: () => ctx.go('#/shoe/new') }, 'הוספת נעל')
      )
    );
    return view;
  }

  let rows = editing
    ? editing.entries.map((e) => ({ shoeId: e.shoeId, km: String(e.km) }))
    : [{ shoeId: lastUsedActiveShoeId(state), km: '' }];

  const errorsSlot = h('div', {});
  const rowsBox = h('div', { class: 'entries' });
  const totalValue = h('span', { class: 'big' }, '0');
  const addButton = h('button', { type: 'button', class: 'btn secondary', onclick: addRow }, '+ הוספת נעל שנייה');

  const dateInput = h('input', {
    type: 'date',
    id: 'run-date',
    value: editing ? editing.date : todayISO(),
    max: todayISO(),
    required: true,
  });
  const noteInput = h('input', {
    type: 'text',
    id: 'run-note',
    value: editing ? editing.note : '',
    placeholder: 'לא חובה',
    enterkeyhint: 'done',
  });

  function syncFromInputs() {
    rows = [...rowsBox.querySelectorAll('.entry')].map((row) => ({
      shoeId: row.querySelector('select').value,
      km: row.querySelector('input').value,
    }));
  }

  function updateTotal() {
    totalValue.textContent = formatKm(draftTotalKm(rows.map((r) => r.km)));
  }

  function renderRows(focusIndex = null) {
    clear(rowsBox);
    rows.forEach((row, index) => {
      const usedElsewhere = new Set(rows.filter((_, i) => i !== index).map((r) => r.shoeId));
      const select = h(
        'select',
        { 'aria-label': `נעל ${index + 1}`, onchange: onShoeChange },
        h('option', { value: '' }, 'בחירת נעל'),
        selectable
          .filter((s) => !usedElsewhere.has(s.id))
          .map((s) => h('option', { value: s.id, selected: s.id === row.shoeId }, shoeLabel(s)))
      );
      select.value = row.shoeId;
      const km = h('input', {
        type: 'text',
        inputmode: 'decimal',
        autocomplete: 'off',
        placeholder: 'ק"מ',
        'aria-label': `קילומטרים לנעל ${index + 1}`,
        value: row.km,
        class: 'km',
        oninput: () => {
          syncFromInputs();
          updateTotal();
        },
      });
      if (index === 0 && !editing) km.dataset.autofocus = '';
      const remove =
        rows.length > 1
          ? h('button', { type: 'button', class: 'icon-btn', 'aria-label': `הסרת נעל ${index + 1}`, onclick: () => removeRow(index) }, '×')
          : null;
      rowsBox.append(h('div', { class: 'entry' }, select, km, remove));
      if (focusIndex === index) requestAnimationFrame(() => km.focus());
    });
    const chosen = new Set(rows.map((r) => r.shoeId).filter(Boolean));
    const canAdd = rows.length < MAX_ENTRIES && selectable.some((s) => !chosen.has(s.id));
    addButton.hidden = !canAdd;
    updateTotal();
  }

  function onShoeChange() {
    syncFromInputs();
    renderRows();
  }

  function addRow() {
    syncFromInputs();
    if (rows.length >= MAX_ENTRIES) return;
    const chosen = new Set(rows.map((r) => r.shoeId));
    const next = selectable.find((s) => !chosen.has(s.id));
    rows.push({ shoeId: next ? next.id : '', km: '' });
    renderRows(rows.length - 1);
  }

  function removeRow(index) {
    syncFromInputs();
    rows.splice(index, 1);
    renderRows();
  }

  function showErrors(messages) {
    clear(errorsSlot);
    const box = errorBox(messages);
    if (box) {
      errorsSlot.append(box);
      errorsSlot.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  }

  function onSubmit(event) {
    event.preventDefault();
    syncFromInputs();
    const input = { date: dateInput.value, note: noteInput.value, entries: rows };
    const result = ctx.commit((s) => (editing ? updateRun(s, editing.id, input) : addRun(s, input).state));
    if (!result.ok) {
      showErrors(result.errors);
      return;
    }
    ctx.toast(editing ? 'הריצה עודכנה' : 'הריצה נשמרה');
    ctx.go(editing ? '#/history' : '#/');
  }

  async function onDelete() {
    const ok = await confirmDialog({
      title: 'מחיקת ריצה',
      message: 'למחוק את הריצה? הקילומטרים שלה יוסרו מסיכום הנעליים.',
      confirmLabel: 'מחיקה',
      danger: true,
    });
    if (!ok) return;
    const result = ctx.commit((s) => deleteRun(s, editing.id));
    if (!result.ok) {
      showErrors(result.errors);
      return;
    }
    ctx.toast('הריצה נמחקה');
    ctx.go('#/history');
  }

  renderRows();

  const form = h(
    'form',
    { class: 'form', novalidate: true, onsubmit: onSubmit },
    errorsSlot,
    h('label', { class: 'label' }, 'נעליים וקילומטרים'),
    rowsBox,
    addButton,
    h('div', { class: 'total' }, h('span', {}, 'סה"כ בריצה: '), totalValue, h('span', {}, ' ק"מ')),
    h('label', { class: 'label', for: 'run-date' }, 'תאריך'),
    dateInput,
    h('label', { class: 'label', for: 'run-note' }, 'הערה'),
    noteInput,
    h('button', { type: 'submit', class: 'btn primary block' }, editing ? 'שמירת שינויים' : 'שמירה'),
    h('button', { type: 'button', class: 'btn secondary block', onclick: () => ctx.go(editing ? '#/history' : '#/') }, 'ביטול'),
    editing ? h('button', { type: 'button', class: 'btn danger block', onclick: onDelete }, 'מחיקת ריצה') : null
  );

  view.append(form);
  return view;
}
