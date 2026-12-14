import {
  addShoe,
  updateShoe,
  deleteShoe,
  setShoeStatus,
  findShoe,
  shoeStats,
  countRunsForShoe,
  formatKm,
} from '../model.js';
import { h, clear, errorBox, confirmDialog, STATUS_LABEL, shoeSubtitle } from './dom.js';

export function renderShoes(ctx) {
  const { state } = ctx;
  const active = state.shoes.filter((s) => s.status === 'active');
  const retired = state.shoes.filter((s) => s.status === 'retired');

  const view = h(
    'section',
    { class: 'view' },
    h('h1', {}, 'ניהול נעליים'),
    h('button', { type: 'button', class: 'btn primary block', onclick: () => ctx.go('#/shoe/new') }, '+ הוספת נעל')
  );

  view.append(h('h2', { class: 'section-title' }, `פעילות (${active.length})`));
  view.append(active.length ? list(ctx, active) : h('p', { class: 'muted' }, 'אין נעליים פעילות.'));

  if (retired.length) {
    view.append(h('h2', { class: 'section-title' }, `בפרישה (${retired.length})`));
    view.append(list(ctx, retired));
  }
  return view;
}

function list(ctx, shoes) {
  return h(
    'ul',
    { class: 'list' },
    shoes.map((shoe) => {
      const stats = shoeStats(ctx.state, shoe);
      const subtitle = shoeSubtitle(shoe);
      return h(
        'li',
        {},
        h(
          'a',
          { href: `#/shoe/${shoe.id}`, class: 'list-item' },
          h('div', {}, h('strong', {}, shoe.name), subtitle ? h('div', { class: 'muted' }, subtitle) : null),
          h(
            'div',
            { class: 'list-meta' },
            h('div', {}, `${formatKm(stats.totalKm)} / ${formatKm(stats.thresholdKm)} ק"מ`),
            shoe.status === 'active'
              ? h('span', { class: `chip ${stats.status}` }, STATUS_LABEL[stats.status])
              : h('span', { class: 'chip retired' }, 'בפרישה')
          )
        )
      );
    })
  );
}

export function renderShoeForm(ctx, shoeId) {
  const { state } = ctx;
  const shoe = shoeId ? findShoe(state, shoeId) : null;
  const view = h('section', { class: 'view' });

  if (shoeId && !shoe) {
    view.append(h('h1', {}, 'הנעל לא נמצאה'), h('a', { class: 'btn secondary', href: '#/shoes' }, 'חזרה לרשימה'));
    return view;
  }

  view.append(h('h1', {}, shoe ? `עריכת ${shoe.name}` : 'הוספת נעל'));

  if (shoe) {
    const stats = shoeStats(state, shoe);
    const runs = countRunsForShoe(state, shoe.id);
    view.append(
      h(
        'p',
        { class: 'muted' },
        `סה"כ ${formatKm(stats.totalKm)} ק"מ ב ${runs} ריצות. ${shoe.status === 'retired' ? 'הנעל בפרישה.' : ''}`
      )
    );
  }

  const errorsSlot = h('div', {});
  const field = (id, label, attrs) =>
    [h('label', { class: 'label', for: id }, label), h('input', { id, ...attrs })];

  const nameField = field('shoe-name', 'שם (חובה)', { type: 'text', value: shoe ? shoe.name : '', required: true, autocomplete: 'off' });
  const brandField = field('shoe-brand', 'מותג', { type: 'text', value: shoe ? shoe.brand : '', autocomplete: 'off' });
  const modelField = field('shoe-model', 'דגם', { type: 'text', value: shoe ? shoe.model : '', autocomplete: 'off' });
  const initialField = field('shoe-initial', 'קילומטרים קודמים (לפני האפליקציה)', {
    type: 'text',
    inputmode: 'decimal',
    value: shoe ? String(shoe.initialKm) : '0',
    autocomplete: 'off',
  });
  const thresholdField = field('shoe-threshold', 'סף החלפה בק"מ (חובה)', {
    type: 'text',
    inputmode: 'numeric',
    value: shoe ? String(shoe.thresholdKm) : '',
    autocomplete: 'off',
  });
  if (!shoe) nameField[1].dataset.autofocus = '';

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
    const input = {
      name: nameField[1].value,
      brand: brandField[1].value,
      model: modelField[1].value,
      initialKm: initialField[1].value,
      thresholdKm: thresholdField[1].value,
    };
    const result = ctx.commit((s) => (shoe ? updateShoe(s, shoe.id, input) : addShoe(s, input).state));
    if (!result.ok) {
      showErrors(result.errors);
      return;
    }
    ctx.toast(shoe ? 'הנעל עודכנה' : 'הנעל נוספה');
    ctx.go('#/shoes');
  }

  async function onToggleStatus() {
    const retiring = shoe.status === 'active';
    const ok = await confirmDialog({
      title: retiring ? 'העברה לפרישה' : 'החזרה לפעילות',
      message: retiring
        ? `להעביר את "${shoe.name}" לפרישה? היא לא תופיע בתיעוד ריצות חדשות, וההיסטוריה שלה תישמר.`
        : `להחזיר את "${shoe.name}" לנעליים הפעילות?`,
      confirmLabel: retiring ? 'העברה לפרישה' : 'החזרה לפעילות',
    });
    if (!ok) return;
    const result = ctx.commit((s) => setShoeStatus(s, shoe.id, retiring ? 'retired' : 'active'));
    if (!result.ok) {
      showErrors(result.errors);
      return;
    }
    ctx.toast(retiring ? 'הנעל הועברה לפרישה' : 'הנעל חזרה לפעילות');
    ctx.go('#/shoes');
  }

  async function onDelete() {
    const runs = countRunsForShoe(ctx.state, shoe.id);
    if (runs > 0) {
      showErrors([`אי אפשר למחוק נעל שיש לה ריצות (${runs}). אפשר להעביר אותה לפרישה, וההיסטוריה תישמר.`]);
      return;
    }
    const ok = await confirmDialog({
      title: 'מחיקת נעל',
      message: `למחוק את "${shoe.name}" לצמיתות?`,
      confirmLabel: 'מחיקה',
      danger: true,
    });
    if (!ok) return;
    const result = ctx.commit((s) => deleteShoe(s, shoe.id));
    if (!result.ok) {
      showErrors(result.errors);
      return;
    }
    ctx.toast('הנעל נמחקה');
    ctx.go('#/shoes');
  }

  view.append(
    h(
      'form',
      { class: 'form', novalidate: true, onsubmit: onSubmit },
      errorsSlot,
      nameField,
      brandField,
      modelField,
      initialField,
      thresholdField,
      h('button', { type: 'submit', class: 'btn primary block' }, shoe ? 'שמירת שינויים' : 'הוספה'),
      h('button', { type: 'button', class: 'btn secondary block', onclick: () => ctx.go('#/shoes') }, 'ביטול'),
      shoe
        ? h(
            'button',
            { type: 'button', class: 'btn secondary block', onclick: onToggleStatus },
            shoe.status === 'active' ? 'העברה לפרישה' : 'החזרה לפעילות'
          )
        : null,
      shoe ? h('button', { type: 'button', class: 'btn danger block', onclick: onDelete }, 'מחיקת נעל') : null
    )
  );
  return view;
}
