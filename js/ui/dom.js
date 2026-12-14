// Small DOM helpers. Text is always set through textContent, never innerHTML.

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === null || value === undefined || value === false) continue;
    if (key === 'class') el.className = value;
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
    else if (key in el && typeof value !== 'string') el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
}

const dateFormatter = new Intl.DateTimeFormat('he-IL', { weekday: 'short', day: 'numeric', month: 'numeric', year: 'numeric' });

export function formatDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return dateFormatter.format(new Date(y, m - 1, d));
}

export function formatDateTime(isoTimestamp) {
  return new Date(isoTimestamp).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' });
}

export const STATUS_LABEL = {
  ok: 'תקין',
  warning: 'לקראת החלפה',
  replace: 'להחליף',
};

export function errorBox(messages) {
  if (!messages || !messages.length) return null;
  return h('div', { class: 'errors', role: 'alert' }, h('ul', {}, messages.map((m) => h('li', {}, m))));
}

let toastTimer = null;
export function toast(message) {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

// Promise based confirmation dialog. Resolves true when the user confirms.
export function confirmDialog({ title, message, confirmLabel = 'אישור', danger = false }) {
  return new Promise((resolve) => {
    const dialog = h(
      'dialog',
      { class: 'confirm' },
      h('h2', {}, title),
      h('p', {}, message),
      h(
        'div',
        { class: 'actions' },
        h('button', { type: 'button', class: 'btn secondary', onclick: () => close(false) }, 'ביטול'),
        h('button', { type: 'button', class: danger ? 'btn danger' : 'btn primary', onclick: () => close(true) }, confirmLabel)
      )
    );
    function close(result) {
      dialog.close();
      dialog.remove();
      resolve(result);
    }
    dialog.addEventListener('cancel', (e) => {
      e.preventDefault();
      close(false);
    });
    document.body.append(dialog);
    dialog.showModal();
  });
}

export function shoeLabel(shoe) {
  if (!shoe) return 'נעל שנמחקה';
  return shoe.status === 'retired' ? `${shoe.name} (בפרישה)` : shoe.name;
}

export function shoeSubtitle(shoe) {
  return [shoe.brand, shoe.model].filter(Boolean).join(' ');
}
