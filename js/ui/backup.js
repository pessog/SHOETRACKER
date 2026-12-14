import { serializeState, parseBackup, backupFileName } from '../backup.js';
import { h, clear, errorBox, confirmDialog, formatDateTime } from './dom.js';

export function renderBackup(ctx) {
  const { state } = ctx;
  const view = h('section', { class: 'view' }, h('h1', {}, 'גיבוי ושחזור'));
  const messages = h('div', {});

  const last = state.lastExportAt ? formatDateTime(state.lastExportAt) : 'אף פעם';
  view.append(
    h(
      'p',
      {},
      `במכשיר: ${state.shoes.length} נעליים, ${state.runs.length} ריצות.`,
      h('br'),
      `גיבוי אחרון: ${last}`
    )
  );
  if (ctx.persisted === false) {
    view.append(h('p', { class: 'muted' }, 'הדפדפן לא אישר אחסון קבוע. מומלץ לגבות באופן קבוע.'));
  }

  function showErrors(list) {
    clear(messages);
    const box = errorBox(list);
    if (box) messages.append(box);
  }

  function markExported() {
    ctx.commit((s) => ({ ...s, lastExportAt: new Date().toISOString() }));
  }

  async function onExport() {
    clear(messages);
    const json = serializeState(ctx.state);
    const name = backupFileName();
    // iOS share sheet ("Save to Files"). Some browsers refuse application/json for sharing,
    // so the same content is offered as text/plain with the same .json file name.
    const candidates = [
      new File([json], name, { type: 'application/json' }),
      new File([json], name, { type: 'text/plain' }),
    ];
    const file = navigator.canShare ? candidates.find((f) => navigator.canShare({ files: [f] })) : null;

    if (file) {
      try {
        await navigator.share({ files: [file] });
        markExported();
        ctx.toast('הגיבוי יוצא');
        ctx.go('#/backup');
      } catch (err) {
        if (err && err.name === 'AbortError') return;
        download(json, name);
      }
      return;
    }
    download(json, name);
  }

  function download(json, name) {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
    const a = h('a', { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    markExported();
    ctx.toast('קובץ הגיבוי הורד');
    ctx.go('#/backup');
  }

  // No accept filter: on some iOS versions it greys out .json files in the Files picker.
  // The file is validated after it is chosen.
  const fileInput = h('input', {
    type: 'file',
    class: 'visually-hidden',
    onchange: onFileChosen,
  });

  async function onFileChosen() {
    clear(messages);
    const file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file) return;

    let imported;
    try {
      imported = parseBackup(await file.text());
    } catch (err) {
      showErrors(err.messages || ['קריאת הקובץ נכשלה.']);
      return;
    }

    const current = ctx.state;
    const hasData = current.shoes.length > 0 || current.runs.length > 0;
    const ok = await confirmDialog({
      title: 'שחזור מגיבוי',
      message: hasData
        ? `הנתונים הקיימים (${current.shoes.length} נעליים, ${current.runs.length} ריצות) יוחלפו בנתוני הקובץ (${imported.shoes.length} נעליים, ${imported.runs.length} ריצות). לא ניתן לבטל את הפעולה.`
        : `לטעון ${imported.shoes.length} נעליים ו ${imported.runs.length} ריצות מהקובץ?`,
      confirmLabel: hasData ? 'החלפת הנתונים' : 'טעינה',
      danger: hasData,
    });
    if (!ok) return;

    const result = ctx.commit(() => ({ ...imported, lastExportAt: current.lastExportAt }));
    if (!result.ok) {
      showErrors(result.errors);
      return;
    }
    ctx.toast('הנתונים שוחזרו');
    ctx.go('#/');
  }

  view.append(
    messages,
    h('button', { type: 'button', class: 'btn primary block', onclick: onExport }, 'ייצוא לקובץ JSON'),
    // A label opens the native picker directly, which is more reliable on iOS than a scripted click.
    h('label', { class: 'btn secondary block' }, 'ייבוא מקובץ JSON', fileInput),
    h('p', { class: 'muted small' }, 'ייבוא מחליף את כל הנתונים במכשיר. קובץ לא תקין נדחה והנתונים הקיימים נשארים ללא שינוי.')
  );
  return view;
}
