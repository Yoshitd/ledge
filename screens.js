// Journal, Trash and Settings.
import { el, toast, when, isToday, jxa } from './kit.js';
import { ROOT } from './pages.js';
import { btn, icon, menu, langOf, keys, confirmBox } from './ui.js';
import { emptyPlace } from './cover.js';
import { iconOf } from './sidebar.js';
import { pageMenu } from './page.js';
import { CHOOSE_FOLDER } from './mac.js';

const dayName = (iso) => { const d = new Date(iso), y = new Date(); y.setDate(y.getDate() - 1); return isToday(iso) ? 'Today' : d.toDateString() === y.toDateString() ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getFullYear() !== y.getFullYear() && { year: 'numeric' }) }); };
const some = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const clock = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

export function journal(app) {
  const list = el('div.days');
  const add = () => { const d = new Date(); app.newPage({ kind: 'journal', title: `${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).replace(',', '')}, ${clock(d.toISOString())}` }); };
  function draw() {
    const all = app.store.live().filter((p) => p.kind === 'journal').sort((a, b) => (a.created < b.created ? 1 : -1));
    if (!all.length) { list.replaceChildren(emptyPlace('No Entries Yet', 'Write one here, or say it: Open Mic records your voice and puts the words in this journal.')); return; }
    const days = Map.groupBy ? Map.groupBy(all, (p) => new Date(p.created).toDateString()) : all.reduce((m, p) => { const k = new Date(p.created).toDateString(); m.set(k, [...(m.get(k) || []), p]); return m; }, new Map());
    list.replaceChildren(...[...days.values()].map((ps) => el('section.day', {}, el('h2', {}, dayName(ps[0].created)), ps.map((p) => {
      const text = app.index.text(p);
      return el('button.entry', { type: 'button', onclick: () => app.openPage(p.id), oncontextmenu: (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, pageMenu(app, p.id)); } }, el('time.mono', { dateTime: p.created }, clock(p.created)), el('span', { lang: langOf(text) }, text.slice(0, 400) || 'Empty entry', text.length > 400 ? '…' : ''));
    }))));
  }
  draw();
  return { el: el('div.screen', {}, el('div.screen-head', {}, el('h1.ct-title', {}, 'Journal'), btn('New Entry', add, { ic: 'plus' })), el('p.ct-note', {}, 'Voice entries are recorded with Open Mic and appear here.'), list), crumbs: () => [{ label: 'Journal' }], update: draw };
}

export function trash(app) {
  const { store } = app, list = el('div.rows'), empty = btn('Empty Trash', async () => {
    const n = store.all().filter((p) => p.trashed).length;
    if (!await confirmBox('Empty Trash?', `${n} ${n === 1 ? 'page goes' : 'pages go'} to the Mac's own Trash. You can still get the files back from there until you empty that one too.`, 'Empty Trash')) return;
    const failed = await store.emptyTrash();
    toast(failed ? `${failed} ${failed === 1 ? 'page' : 'pages'} could not be moved and stayed here.` : 'Trash is empty');
  }, { ic: 'trash' });
  function draw() {
    const all = store.all().filter((p) => p.trashed), ids = new Set(all.map((p) => p.id));
    // A page thrown away together with its parent is shown once, under the parent's name.
    const tops = all.filter((p) => !(p.parent && ids.has(p.parent) && store.get(p.parent).trashed === p.trashed)).sort((a, b) => (a.trashed < b.trashed ? 1 : -1));
    const inTop = new Map(); // how many pages went with each of them
    for (const p of all) { let q = p; const seen = new Set(); while (q.parent && ids.has(q.parent) && store.get(q.parent).trashed === p.trashed && !seen.has(q.id)) { seen.add(q.id); q = store.get(q.parent); } if (q !== p) inTop.set(q.id, (inTop.get(q.id) ?? 0) + 1); }
    empty.hidden = !all.length;
    list.replaceChildren(...(tops.length ? tops.map((p) => {
      const n = inTop.get(p.id) ?? 0;
      return el('div.line.with-tools', {}, el('button.line-hit', { type: 'button', onclick: () => app.openPage(p.id) }, icon(iconOf(p)), el('span.line-main', {}, el('strong', { lang: langOf(p.title) }, p.title || 'Untitled'), n ? el('small', {}, `with ${n} ${n === 1 ? 'page' : 'pages'} inside`) : null), el('time.mono', { dateTime: p.trashed }, when(p.trashed))), btn('Restore', () => { store.restore(p.id); toast('Restored', { label: 'Open', run: () => app.openPage(p.id) }); }));
    }) : [emptyPlace('Trash Is Empty', 'Pages you delete wait here until you empty it.')]));
  }
  draw();
  return { el: el('div.screen', {}, el('div.screen-head', {}, el('h1.ct-title', {}, 'Trash'), empty), list), crumbs: () => [{ label: 'Trash' }], update: draw };
}

export function settings(app) {
  const { store } = app, box = el('div.settings');
  const row = (title, detail, ...right) => el('div.set', {}, el('div', {}, el('h2', {}, title), detail && el('p', {}, detail)), el('div.row', {}, right.filter(Boolean)));
  async function pickFolder() {
    try { const dir = (await jxa(app.desk, CHOOSE_FOLDER, ['Folder with your screenshots'])).replace(/\/+$/, ''); if (dir) { await app.shots.choose(dir); draw(); } }
    catch (e) { if (!/-128|cancel/i.test(e.message)) toast(`The folder was not chosen: ${e.message}`); }
  }
  /** Waits for the next key press with two modifiers. */
  function recordKeys(b) {
    b.textContent = 'Press the keys'; b.dataset.on = '1';
    const stop = () => { removeEventListener('keydown', on, true); draw(); };
    const on = async (e) => {
      e.preventDefault(); e.stopPropagation();
      if (e.key === 'Escape') { stop(); return; }
      const k = /^(?:Key|Digit)(\w)$/.exec(e.code)?.[1] ?? (/^F\d+$/.test(e.code) ? e.code : null); if (!k) return;
      const mods = [e.metaKey && 'Command', e.ctrlKey && 'Control', e.altKey && 'Alt', e.shiftKey && 'Shift'].filter(Boolean);
      if (mods.length < 2) { toast('Use two of Command, Control, Option and Shift with a letter or number.'); return; }
      if (e.ctrlKey && e.altKey) { toast('Control with Option belongs to VoiceOver. Try another pair.'); return; }
      stop();
      const next = [...mods, k].join('+'), r = await app.registerShortcut(next).catch(() => 'taken');
      if (r === 'on') { app.setPrefs({ shortcut: next }); toast(`${keys(next)} opens a quick note now`); } else { await app.registerShortcut().catch(() => {}); toast(r === 'denied' ? 'Shortcuts are not allowed yet.' : 'Another app uses these keys. Try others.'); }
      draw();
    };
    addEventListener('keydown', on, true);
  }
  async function draw() {
    const p = app.preview, live = store.live(), n = (k) => live.filter((x) => (k === 'page' ? x.kind === 'page' || x.kind === 'list' : x.kind === k)).length;
    const keysOn = p || (await app.desk.d.permissions.state('shortcuts').catch(() => 'denied')) === 'granted';
    box.replaceChildren(...[
      row('Theme', null, el('div.seg.themes', { role: 'group', 'aria-label': 'Theme' }, app.themes.map((t) => el('button', { type: 'button', 'aria-pressed': String(document.body.dataset.theme === t), onclick: () => { app.setTheme(t); draw(); } }, el('span.swatch', { 'data-theme': t }), t[0].toUpperCase() + t.slice(1))))),
      row('Your Pages', `${some(n('page'), 'page')}, ${n('saved')} saved to read, ${some(n('journal'), 'journal entry', 'journal entries')}. Each is a Markdown file in ${ROOT}.`, !p && btn('Open The Folder', () => app.reveal(ROOT), { ic: 'finder' }), btn('Import', () => app.importFiles(), { ic: 'import' })),
      store.unreadable.size ? el('div.set.bad-set', {}, el('div', {}, el('h2', {}, 'Files Ledge Could Not Read'), el('p', {}, 'They are left exactly as they are. Open one in another app to see what is wrong, then come back.'), el('ul.bad-files', {}, [...store.unreadable].map(([path, why]) => el('li', {}, el('button.k-link.mono', { type: 'button', onclick: () => app.reveal(path) }, path.replace(`${ROOT}/`, '')), ` ${why}`))))) : null,
      row('Quick Note Keys', keysOn ? 'Opens a small note from any app.' : 'macOS has not allowed the shortcut yet.', p ? el('kbd', {}, keys(app.prefs.shortcut)) : keysOn ? el('button.ct-btn.ct-btn--outline.k-sm.mono', { type: 'button', 'aria-label': `Change the keys, now ${keys(app.prefs.shortcut)}`, onclick: (e) => recordKeys(e.currentTarget) }, keys(app.prefs.shortcut)) : btn('Allow', async () => { await app.desk.d.permissions.request(['shortcuts']); if (await app.registerShortcut() !== 'on') await app.desk.d.permissions.manage(); draw(); })),
      app.mac || p ? row('Screenshot Folder', app.prefs.shotsFolder ? `${app.prefs.shotsFolder}, every picture in it` : 'Where the Mac saves screenshots, pictures named as screenshots only', !p && btn('Choose Folder', pickFolder), !p && app.prefs.shotsFolder && btn('Use The Usual One', async () => { await app.shots.choose(null); draw(); })) : null,
      row('Claude', app.sample ? 'On. Text goes to Claude only when you ask for it.' : 'Not available in this window.'),
    ].filter(Boolean));
  }
  draw();
  return { el: el('div.screen', {}, el('h1.ct-title', {}, 'Settings'), box), crumbs: () => [{ label: 'Settings' }], update: (c) => { if (c.source !== 'local') draw(); } };
}
