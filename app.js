// Starts Ledge and holds the one state object. Screens get `app` and never talk to each other.
import { openDesk, askAccess, setTheme, savedTheme, setIcon, installStrip, setupList, jsonFile, run, abs, toast, el, SUPPORT, THEMES } from './kit.js';
import { ROOT } from './pages.js';
import { createStore } from './store.js';
import { createIndex } from './search.js';
import { createAssets } from './assets.js';
import { createShots } from './shots.js';
import { TEMPLATES } from './templates.js';
import { drawSidebar } from './sidebar.js';
import { cover, drawIcon } from './cover.js';
import { home } from './home.js';
import { page } from './page.js';
import { saved } from './savedview.js';
import { journal, trash, settings } from './screens.js';
import { shotsScreen } from './shotsview.js';
import { palette } from './palette.js';
import { quickNote } from './quick.js';
import { importFiles } from './importview.js';
import { btn, iconBtn, keys, closeMenu, langOf } from './ui.js';

const $ = (id) => document.getElementById(id);
const SCREENS = { home, page, saved, journal, shots: shotsScreen, trash, settings };
const parsePrefs = (v) => ({ shotsFolder: typeof v?.shotsFolder === 'string' ? v.shotsFolder : null, shortcut: typeof v?.shortcut === 'string' ? v.shortcut : 'Alt+Shift+N', askSeen: v?.askSeen === true });

export const app = {
  /** 'opening' | 'setup' | 'ready' | 'failed' */
  phase: 'opening',
  desk: null,          // the installed window, or the in-memory one of the preview
  preview: true,       // sample pages in memory, nothing on a Mac
  mac: false,
  store: null, index: createIndex(), assets: null, shots: null,
  sample: null,        // Claude, or null
  prefs: parsePrefs(), prefsFile: null,
  route: { name: 'home' }, back: [], forward: [], view: null,
  sideOpen: innerWidth >= 760,

  go(route, how = 'push') {
    if (app.phase !== 'ready') return;
    if (how === 'push' && !same(route, app.route)) { app.back.push(app.route); app.back.splice(0, app.back.length - 100); app.forward = []; }
    closeMenu();
    app.store.settle({ closing: true }); // the screen goes away; text in its open fields goes into its pages
    app.view?.destroy?.();
    app.route = route;
    const view = $('view');
    view.replaceChildren(); view.scrollTop = 0;
    if (innerWidth < 760) app.sideOpen = false;
    app.view = SCREENS[route.name](app, route);
    view.append(app.view.el);
    draw();
    app.view.ready?.();
    if (document.activeElement === document.body) view.focus({ preventScroll: true }); // the button that led here may be gone
  },
  goBack() { const r = app.back.pop(); if (r) { app.forward.push(app.route); app.go(r, 'step'); } },
  goForward() { const r = app.forward.pop(); if (r) { app.back.push(app.route); app.go(r, 'step'); } },
  openPage: (id) => app.go({ name: 'page', id }),
  /** Every link in a page goes through here. */
  open(href) {
    const id = /^ledge:([a-z0-9]{6})$/.exec(href)?.[1];
    if (id) { if (app.store.get(id)) app.openPage(id); else toast('That page is not in Ledge any more.'); return; }
    if (!/^(https?:|mailto:)/i.test(href)) { toast('Ledge opens web links and its own pages only.'); return; }
    if (app.preview) window.open(href, '_blank', 'noopener');
    else run(app.desk, app.mac ? 'open' : 'explorer', [href]).catch((e) => toast(`The link did not open: ${e.message}`));
  },
  reveal: (path) => app.desk.d.shell.showItemInFolder(abs(app.desk, path)).catch((e) => toast(`Finder did not open: ${e.message}`)),

  newPage(fields = {}, { open = true } = {}) {
    const p = app.store.create(fields);
    if (fields.parent) app.expand(fields.parent);
    if (open) app.openPage(p.id);
    return p;
  },
  /** Turns an empty page into what a template describes. */
  useTemplate(id, templateId) {
    const { fields, rows = [] } = TEMPLATES.find((t) => t.id === templateId).make(new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }));
    const p = app.store.get(id);
    app.store.update(id, { ...fields, title: p.title || fields.title || '', tags: p.tags.length ? p.tags : fields.tags || [] });
    rows.forEach((r, i) => app.store.create({ ...r, parent: id, order: i * 1024 }));
  },
  remove(id) {
    const p = app.store.get(id), up = p.parent && app.store.get(p.parent) ? p.parent : null;
    app.store.settle();
    const ids = app.store.trash(id);
    if (app.route.name === 'page' && ids.includes(app.route.id)) app.go(up ? { name: 'page', id: up } : { name: p.kind === 'saved' ? 'saved' : p.kind === 'journal' ? 'journal' : 'home' }, 'replace');
    toast(ids.length > 1 ? `Moved ${ids.length} pages to Trash` : 'Moved to Trash', { label: 'Undo', run: () => app.store.restore(id) });
  },
  duplicate(id) {
    app.store.settle();
    const copy = (p, parent, title) => { const { id: _, created, updated, order, ...rest } = structuredClone(p); const n = app.store.create({ ...rest, parent, title, order: p.order + 0.5 }); for (const c of app.store.children(p.id)) copy(c, n.id, c.title); return n; };
    const p = app.store.get(id);
    app.openPage(copy(p, p.parent, `${p.title || 'Untitled'} copy`).id);
  },

  expanded: new Set(readLocal('ledge.expanded', [])),
  expand(id, on = true) { if (on) app.expanded.add(id); else app.expanded.delete(id); try { localStorage.setItem('ledge.expanded', JSON.stringify([...app.expanded].slice(-400))); } catch { /* this visit only */ } drawSoon(); },
  toggleSide() { app.sideOpen = !app.sideOpen; draw(); if (app.sideOpen) $('side').querySelector('button')?.focus(); },
  setPrefs(patch) { app.prefs = { ...app.prefs, ...patch }; app.prefsFile?.save(app.prefs).catch((e) => toast(`Settings were not saved: ${e.message}`)); },
  setTheme(name) { setTheme(name); drawSoon(); },
  themes: THEMES,
  palette: (o) => palette(app, o),
  importFiles: (files, parent) => importFiles(app, files, parent),
  async registerShortcut(next = app.prefs.shortcut) {
    if (app.preview) return 'preview';
    if (await app.desk.d.permissions.state('shortcuts') !== 'granted') return 'denied';
    await app.desk.d.globalShortcut.unregisterAll();
    return (await app.desk.d.globalShortcut.register(next, async () => { await app.desk.d.window.show().catch(() => {}); quickNote(app); })) ? 'on' : 'taken';
  },
};

const same = (a, b) => a.name === b.name && a.id === b.id;
function readLocal(k, or) { try { return JSON.parse(localStorage.getItem(k)) ?? or; } catch { return or; } }

// ---------- commands: the menu bar, the keyboard and Command+K use the same list ----------

export const COMMANDS = [
  { id: 'new', name: 'New Page', keys: 'Mod+N', ic: 'plus', run: () => app.newPage() },
  { id: 'quick', name: 'Quick Note', ic: 'edit', run: () => quickNote(app) },
  { id: 'jump', name: 'Search Or Jump', keys: 'Mod+K', ic: 'search', hidden: true, run: () => app.palette() },
  { id: 'find', name: 'Search All Text', keys: 'Mod+Shift+F', ic: 'search', run: () => app.palette({ mode: 'text' }) },
  { id: 'back', name: 'Back', keys: 'Mod+[', ic: 'back', hidden: true, run: () => app.goBack() },
  { id: 'forward', name: 'Forward', keys: 'Mod+]', ic: 'forward', hidden: true, run: () => app.goForward() },
  { id: 'side', name: 'Show Or Hide Sidebar', keys: 'Mod+\\', ic: 'sidebar', run: () => app.toggleSide() },
  { id: 'home', name: 'Home', ic: 'home', run: () => app.go({ name: 'home' }) },
  { id: 'saved', name: 'Read Later', ic: 'saved', run: () => app.go({ name: 'saved' }) },
  { id: 'journal', name: 'Journal', ic: 'journal', run: () => app.go({ name: 'journal' }) },
  { id: 'shots', name: 'Screenshots', ic: 'shots', run: () => app.go({ name: 'shots' }) },
  { id: 'trash', name: 'Trash', ic: 'trash', run: () => app.go({ name: 'trash' }) },
  { id: 'settings', name: 'Settings', keys: 'Mod+,', ic: 'settings', run: () => app.go({ name: 'settings' }) },
  { id: 'import', name: 'Import Markdown Files', ic: 'import', run: () => importFiles(app) },
];
let lastRun = { id: '', at: 0 };
/** The menu bar and the page can both hear one key press; the second is ignored. */
export function command(id) {
  if (app.phase !== 'ready' || (lastRun.id === id && performance.now() - lastRun.at < 80)) return;
  lastRun = { id, at: performance.now() };
  COMMANDS.find((c) => c.id === id).run();
}
addEventListener('keydown', (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
  const pressed = `Mod+${e.shiftKey ? 'Shift+' : ''}${/^Key(\w)$/.exec(e.code)?.[1] ?? e.key}`; // e.code: works on a Bulgarian layout
  const c = COMMANDS.find((x) => x.keys === pressed || (x.keys === `Mod+${{ BracketLeft: '[', BracketRight: ']', Backslash: '\\', Comma: ',' }[e.code]}` && !e.shiftKey));
  if (!c || (document.querySelector('dialog[open]') && c.id !== 'jump')) return;
  e.preventDefault();
  if (!document.querySelector('dialog[open]')) command(c.id);
});
const item = (id) => { const c = COMMANDS.find((x) => x.id === id); return { label: c.name, ...(c.keys && { accelerator: c.keys.replace('Mod', 'CmdOrCtrl') }), click: () => command(id) }; };
const MENU = () => [
  { label: 'File', submenu: [item('new'), item('quick'), { type: 'separator' }, item('import'), { type: 'separator' }, item('settings')] },
  { role: 'editMenu' },
  { label: 'Go', submenu: [item('jump'), item('find'), { type: 'separator' }, item('back'), item('forward'), { type: 'separator' }, item('home'), item('saved'), item('journal'), item('shots'), item('trash')] },
  { label: 'View', submenu: [item('side')] },
];

// ---------- the frame around the screens ----------

let asked = false;
export function drawSoon() { if (!asked) { asked = true; requestAnimationFrame(() => { asked = false; draw(); }); } }
function draw() {
  document.body.classList.toggle('no-side', !app.sideOpen);
  $('scrim').hidden = !(app.sideOpen && innerWidth < 760);
  drawSidebar(app, $('side'));
  drawBar();
}
function drawBar() {
  const ready = app.phase === 'ready', crumbs = (ready && app.view?.crumbs?.()) || [];
  const bar = $('bar'), was = bar.contains(document.activeElement) && document.activeElement.getAttribute('aria-label');
  bar.replaceChildren(
    iconBtn('sidebar', app.sideOpen ? 'Hide sidebar' : 'Show sidebar', app.toggleSide, { disabled: !ready }),
    iconBtn('back', 'Back', app.goBack, { disabled: !app.back.length }), iconBtn('forward', 'Forward', app.goForward, { disabled: !app.forward.length }),
    el('ol.crumbs', { 'aria-label': 'Where you are' }, crumbs.map((c, i) => el('li', {}, c.run && i < crumbs.length - 1 ? el('button', { type: 'button', onclick: c.run, lang: langOf(c.label) }, c.label) : el('span', { lang: langOf(c.label) }, c.label)))),
    status, el('div.bar-actions', {}, ready ? app.view?.actions?.() ?? [] : []));
  drawStatus();
  if (was) bar.querySelector(`[aria-label="${CSS.escape(was)}"]`)?.focus();
}
const status = el('div.status', { role: 'status' });
function drawStatus() {
  const s = app.store?.status(), text = !s || app.preview ? '' : { saved: 'Saved', saving: 'Saving', error: 'Not saved' }[s.state];
  if (status.dataset.text === `${text}${s?.reason ?? ''}`) return;
  status.dataset.text = `${text}${s?.reason ?? ''}`; status.dataset.state = s?.state ?? '';
  status.replaceChildren(...(text ? [el('span', { title: s.reason }, text), s.state === 'error' && el('button.k-link', { type: 'button', onclick: () => app.store.flush().then((ok) => toast(ok ? 'Saved' : `Still not saved: ${app.store.status().reason} Your text is safe here while this window is open.`)) }, 'Try Again')].filter(Boolean) : []));
}

// ---------- starting ----------

async function boot() {
  setTheme(savedTheme());
  const wait = el('p.ct-note', { role: 'status' }, 'Opening your pages');
  $('view').replaceChildren(el('div.home', {}, cover('Ledge'), wait));
  setTimeout(() => { wait.textContent = 'Still connecting to this Mac. It can take up to a minute.'; }, 6000);
  draw();
  const desk = await openDesk();
  window.claude?.use('sample').then((s) => { app.sample = s; if (app.phase === 'ready') { app.view?.update?.({ ids: new Set(), source: 'claude' }); drawSoon(); } }, () => {});
  if (desk.kind === 'web') { await startPreview(desk); return; }
  app.desk = desk; app.mac = desk.mac; app.preview = false;
  document.body.classList.toggle('mac-app', desk.mac);
  await desk.d.window.setOptions({ ...(desk.mac && { titleBarStyle: 'hiddenInset' }), width: 1180, height: 760, minWidth: 380, minHeight: 480 }).catch(console.error);
  drawIcon().then((draw_) => setIcon(desk, draw_)).catch(console.error);
  if (desk.home) await start(); else showSetup();
}

async function start() {
  const { desk } = app;
  let drafts = null; try { drafts = window.localStorage; } catch { /* no second copy of unsaved text */ }
  try {
    app.prefsFile = jsonFile(desk, `${SUPPORT}/ledge/settings.json`, parsePrefs);
    app.prefs = await app.prefsFile.load();
    await use(createStore(desk, { drafts, full: (p) => abs(desk, p) }));
  } catch (e) { fail(e); return; }
  if (desk.mac) desk.d.Menu.setApplicationMenu(MENU()).catch(console.error);
  app.registerShortcut().catch(console.error);
  if (!desk.mac) toast('On Windows, pages, lists and the journal work. Reading articles from links and searching screenshots need a Mac.', null, 12000);
}

async function startPreview(web) {
  const [{ memDesk }, { sampleFiles, sampleShots }] = await Promise.all([import('./memfs.js'), import('./sample.js')]);
  const mem = memDesk(await sampleFiles());
  app.desk = mem.desk;
  installStrip($('strip'), web, 'Ledge');
  await use(createStore(mem.desk), sampleShots);
}

async function use(store, sampleShots) {
  app.store = store; app.assets = createAssets(app.desk); app.shots = createShots(app, sampleShots);
  await store.load();
  app.phase = 'ready';
  store.onChange((c) => {
    if (c.source === 'save') { drawStatus(); return; }
    if (c.source === 'conflict' && c.file) toast('Another program changed this page, and its version is not UTF-8 text. That version is kept as a file of its own.', { label: 'Show', run: () => app.reveal(c.file) }, 12000);
    else if (c.source === 'conflict') { const [id] = c.ids; toast('Another program changed this page. Its version is kept as a page of its own.', { label: 'Show', run: () => app.openPage(id) }, 12000); }
    app.view?.update?.(c); drawSoon();
  });
  app.go({ name: 'home' }, 'replace');
}

function fail(e) {
  app.phase = 'failed';
  $('view').replaceChildren(el('div.empty', {}, el('h1.ct-heading', {}, 'Your Pages Did Not Open'), el('p', {}, `The folder ${ROOT} could not be read. Nothing in it was changed.`), el('p.ct-note', {}, e.message), btn('Try Again', start, { kind: '' })));
  draw();
}

function showSetup() {
  app.phase = 'setup';
  const { desk } = app, list = el('ol.k-steps'), p = () => desk.d.permissions;
  const ask = async (name) => { await askAccess(desk); if (await p().state(name) !== 'granted') { await desk.d.permissions.manage(); throw new Error('It is still off. Turn it on in the window that opened, then press the button again.'); } };
  $('view').replaceChildren(el('div.setup', {}, cover('Ledge', 'Your pages live as plain Markdown files in a folder on this Mac.'), el('section.ct-panel', {}, el('h2.ct-subheading', {}, 'Before The First Page'), list)));
  setupList(list, [
    { id: 'files', title: 'Files on this Mac', detail: 'Ledge makes a folder named Ledge in your home folder and keeps every page there.', check: async () => (await p().state('full-access')) === 'granted', label: 'Allow Files', act: () => ask('full-access') },
    { id: 'keys', title: 'Quick note from any app', detail: `${keys('Alt+Shift+N')} opens a small note. You can skip this.`, optional: true, check: async () => (await p().state('shortcuts')) === 'granted', label: 'Allow Shortcut', act: () => ask('shortcuts') },
  ], (ok) => { if (ok && app.phase === 'setup') { desk.d.os.homedir().then((h) => { desk.home = h; return start(); }).catch(fail); } });
  draw();
}

// ---------- the window ----------

const flush = () => { if (app.store) app.store.flush().catch(console.error); };
document.addEventListener('visibilitychange', () => { if (document.hidden) flush(); else rescan(); });
addEventListener('pagehide', flush);
addEventListener('beforeunload', flush);
addEventListener('focus', () => rescan());
const rescan = () => { if (app.phase === 'ready' && !app.preview) app.store.rescan().catch((e) => toast(`The Ledge folder could not be read: ${e.message}`)); };
let wide = innerWidth >= 760;
addEventListener('resize', () => { const now = innerWidth >= 760; if (now !== wide) { wide = now; app.sideOpen = now; draw(); } });
$('scrim').onclick = () => app.toggleSide();
$('side').addEventListener('keydown', (e) => { if (e.key === 'Escape' && innerWidth < 760) app.toggleSide(); });
// Files dropped outside the editor are imported; a drop must never make the window navigate away.
addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) e.preventDefault(); });
addEventListener('drop', (e) => { if (!e.dataTransfer?.files.length || e.defaultPrevented) return; e.preventDefault(); if (app.phase === 'ready') importFiles(app, [...e.dataTransfer.files]); });

boot().catch(fail);
