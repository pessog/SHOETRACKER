import { activeShoes, shoeStats, formatKm } from '../model.js';
import { h, STATUS_LABEL, shoeSubtitle } from './dom.js';

const STATUS_ORDER = { replace: 0, warning: 1, ok: 2 };

export function renderHome(ctx) {
  const { state } = ctx;
  const shoes = activeShoes(state).map((shoe) => ({ shoe, stats: shoeStats(state, shoe) }));
  shoes.sort((a, b) => STATUS_ORDER[a.stats.status] - STATUS_ORDER[b.stats.status] || b.stats.percent - a.stats.percent);

  const view = h('section', { class: 'view' }, h('h1', {}, 'הנעליים שלי'));

  if (shoes.length === 0) {
    view.append(
      h(
        'div',
        { class: 'empty' },
        h('p', {}, state.shoes.length ? 'אין נעליים פעילות.' : 'עדיין לא הוספת נעליים.'),
        h('button', { type: 'button', class: 'btn primary', onclick: () => ctx.go('#/shoe/new') }, 'הוספת נעל')
      )
    );
    return view;
  }

  const replace = shoes.filter((s) => s.stats.status === 'replace');
  const warning = shoes.filter((s) => s.stats.status === 'warning');
  if (replace.length) {
    view.append(
      h('div', { class: 'banner replace', role: 'alert' }, `הגיע הזמן להחליף: ${replace.map((s) => s.shoe.name).join(', ')}`)
    );
  }
  if (warning.length) {
    view.append(
      h('div', { class: 'banner warning', role: 'status' }, `מתקרבות לסף ההחלפה: ${warning.map((s) => s.shoe.name).join(', ')}`)
    );
  }

  view.append(h('div', { class: 'cards' }, shoes.map(({ shoe, stats }) => shoeCard(ctx, shoe, stats))));

  view.append(
    h(
      'button',
      { type: 'button', class: 'btn primary fab', onclick: () => ctx.go('#/run/new') },
      '+ תיעוד ריצה'
    )
  );
  return view;
}

function shoeCard(ctx, shoe, stats) {
  const remaining =
    stats.remainingKm > 0
      ? `נותרו ${formatKm(stats.remainingKm)} ק"מ`
      : stats.remainingKm === 0
        ? 'הגעת לסף'
        : `חריגה של ${formatKm(-stats.remainingKm)} ק"מ`;
  const width = Math.min(100, Math.max(0, stats.percent));
  const subtitle = shoeSubtitle(shoe);

  return h(
    'article',
    { class: `card status-${stats.status}`, onclick: () => ctx.go(`#/shoe/${shoe.id}`) },
    h(
      'div',
      { class: 'card-head' },
      h('div', {}, h('h2', {}, shoe.name), subtitle ? h('div', { class: 'muted' }, subtitle) : null),
      h('span', { class: `chip ${stats.status}` }, STATUS_LABEL[stats.status])
    ),
    h(
      'div',
      { class: 'card-numbers' },
      h('span', { class: 'big' }, formatKm(stats.totalKm)),
      h('span', { class: 'muted' }, ` / ${formatKm(stats.thresholdKm)} ק"מ`)
    ),
    h(
      'div',
      {
        class: 'bar',
        role: 'progressbar',
        'aria-valuemin': '0',
        'aria-valuemax': '100',
        'aria-valuenow': String(Math.round(width)),
        'aria-label': `${Math.floor(stats.percent)}% מהסף`,
      },
      h('div', { class: 'bar-fill', style: `width:${width}%` })
    ),
    h('div', { class: 'card-foot' }, h('span', {}, remaining), h('span', { class: 'muted' }, `${Math.floor(stats.percent)}%`))
  );
}
