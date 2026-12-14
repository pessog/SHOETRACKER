import { ValidationError } from './model.js';
import { loadState, saveState, requestPersistentStorage } from './store.js';
import { clear, toast } from './ui/dom.js';
import { renderHome } from './ui/home.js';
import { renderRunForm } from './ui/runForm.js';
import { renderShoes, renderShoeForm } from './ui/shoes.js';
import { renderHistory } from './ui/history.js';
import { renderBackup } from './ui/backup.js';

const loaded = loadState();
let state = loaded.state;
let persisted = null;

const main = document.getElementById('main');
const nav = document.getElementById('nav');

const ctx = {
  get state() {
    return state;
  },
  get persisted() {
    return persisted;
  },
  // Applies a pure mutation, saves, and returns { ok, errors }.
  commit(mutation) {
    let next;
    try {
      next = mutation(state);
    } catch (err) {
      if (err instanceof ValidationError) return { ok: false, errors: err.messages };
      throw err;
    }
    try {
      saveState(next);
    } catch {
      return { ok: false, errors: ['השמירה נכשלה: אין מקום פנוי באחסון המקומי.'] };
    }
    state = next;
    return { ok: true, errors: [] };
  },
  go,
  back(fallback = '#/') {
    go(fallback);
  },
  toast,
};

const routes = [
  { re: /^#\/$/, tab: 'home', render: () => renderHome(ctx) },
  { re: /^#\/run\/new$/, tab: 'home', render: () => renderRunForm(ctx, null) },
  { re: /^#\/run\/([\w-]+)$/, tab: 'history', render: (id) => renderRunForm(ctx, id) },
  { re: /^#\/history$/, tab: 'history', render: () => renderHistory(ctx) },
  { re: /^#\/shoes$/, tab: 'shoes', render: () => renderShoes(ctx) },
  { re: /^#\/shoe\/new$/, tab: 'shoes', render: () => renderShoeForm(ctx, null) },
  { re: /^#\/shoe\/([\w-]+)$/, tab: 'shoes', render: (id) => renderShoeForm(ctx, id) },
  { re: /^#\/backup$/, tab: 'backup', render: () => renderBackup(ctx) },
];

let renderedHash = null;

function render() {
  const hash = location.hash || '#/';
  let route = null;
  let match = null;
  for (const r of routes) {
    match = r.re.exec(hash);
    if (match) {
      route = r;
      break;
    }
  }
  if (!route) {
    location.replace('#/');
    return;
  }
  renderedHash = hash;
  clear(main);
  const view = route.render(...match.slice(1));
  main.append(view);
  for (const a of nav.querySelectorAll('a')) {
    a.classList.toggle('active', a.dataset.tab === route.tab);
    if (a.dataset.tab === route.tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
  const autofocus = main.querySelector('[data-autofocus]');
  if (autofocus) autofocus.focus();
}

// Renders synchronously so that focus happens inside the user's tap (needed for the iOS keyboard).
function go(hash) {
  if (location.hash === hash) {
    render();
    return;
  }
  history.pushState(null, '', hash);
  render();
}

window.addEventListener('hashchange', () => {
  if ((location.hash || '#/') !== renderedHash) render();
});
window.addEventListener('popstate', () => {
  if ((location.hash || '#/') !== renderedHash) render();
});

render();

if (loaded.warning) toast(loaded.warning);

requestPersistentStorage().then((result) => {
  persisted = result;
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* offline support unavailable, app still works */
    });
  });
}
