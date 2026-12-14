import { sortedRuns, findShoe, runTotalKm, formatKm } from '../model.js';
import { h, formatDate, shoeLabel } from './dom.js';

export function renderHistory(ctx) {
  const { state } = ctx;
  const runs = sortedRuns(state);
  const view = h('section', { class: 'view' }, h('h1', {}, 'היסטוריית ריצות'));

  if (runs.length === 0) {
    view.append(h('div', { class: 'empty' }, h('p', {}, 'עדיין לא תועדו ריצות.')));
  } else {
    view.append(
      h(
        'ul',
        { class: 'list' },
        runs.map((run) =>
          h(
            'li',
            {},
            h(
              'a',
              { href: `#/run/${run.id}`, class: 'list-item run-item' },
              h(
                'div',
                { class: 'run-top' },
                h('strong', {}, formatDate(run.date)),
                h('strong', {}, `${formatKm(runTotalKm(run))} ק"מ`)
              ),
              h(
                'div',
                { class: 'muted' },
                run.entries.map((e) => `${shoeLabel(findShoe(state, e.shoeId))}: ${formatKm(e.km)}`).join(' · ')
              ),
              run.note ? h('div', { class: 'note' }, run.note) : null
            )
          )
        )
      )
    );
  }

  if (state.shoes.some((s) => s.status === 'active')) {
    view.append(
      h('button', { type: 'button', class: 'btn primary fab', onclick: () => ctx.go('#/run/new') }, '+ תיעוד ריצה')
    );
  }
  return view;
}
