import { el, toast, when } from './kit.js';
import { btn, menu, hits, iconBtn, langOf } from './ui.js';
import { searchShots } from './shots.js';
import { emptyPlace } from './cover.js';
import { copy } from './page.js';

let query = '';
export function shotsScreen(app, route) {
  const { shots } = app; if (route.query) query = route.query;
  const input = el('input.ct-input.k-input', { type: 'search', placeholder: 'Words in a screenshot', 'aria-label': 'Search the words in screenshots', value: query, oninput: () => { query = input.value; limit = 60; draw(); } });
  const state = el('div.shot-state', { role: 'status' }), grid = el('div.shots'), cards = new Map();
  let limit = 60;
  const see = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { see.unobserve(e.target); const { img, item } = e.target.ledge; shots.thumb(item).then((u) => { if (u) img.src = u; else img.replaceWith(el('span.pic-none', {}, 'No preview')); }); } }, { rootMargin: '300px' });

  function card(item, snippet) {
    let c = cards.get(item.path);
    if (!c || c.item.mtime !== item.mtime) {
      const img = el('img', { alt: '', onerror: () => img.replaceWith(el('span.pic-none', {}, 'No preview')) }), text = el('span.shot-text'), hit = el('button.shot-hit', { type: 'button', onclick: () => look(item.path) }, el('span.shot-pic', {}, img), text, el('time.mono', { dateTime: new Date(item.mtime).toISOString() }, when(new Date(item.mtime).toISOString())));
      const box = el('div.shot', { oncontextmenu: (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, actions(item.path)); } }, hit, iconBtn('more', `Actions for ${item.name}`, (e) => menu(e.currentTarget, actions(item.path))));
      box.ledge = { img, item }; c = { box, text, hit, item }; cards.set(item.path, c); see.observe(box);
    }
    c.item = item; c.hit.setAttribute('aria-label', `Open ${item.name}`); c.text.lang = langOf(item.text) || 'en';
    c.text.replaceChildren(...(snippet.length ? hits(snippet) : [item.text === null ? 'Not read yet' : item.text.replace(/\s+/g, ' ').slice(0, 130) || (item.failed ? 'Could not be read' : 'No words in it')]));
    return c.box;
  }
  const get = (path) => shots.items.find((i) => i.path === path);
  const actions = (path) => { const i = get(path); return i ? [
    !app.preview && { label: 'Open', ic: 'open', run: () => look(path) }, { label: 'Copy The Text', ic: 'copy', off: !i.text, run: () => copy(app, i.text, 'Text copied') },
    { label: 'Make A Page Of The Text', ic: 'page', off: !i.text, run: () => app.newPage({ title: i.name.replace(/\.[^.]+$/, ''), body: i.text }) }, !app.preview && { label: 'Show In Finder', ic: 'finder', run: () => app.reveal(path) }].filter(Boolean) : []; };
  const look = (path) => { if (app.preview) toast('In the installed app this opens the picture.'); else app.desk.d.shell.openPath(path).catch((e) => toast(`The picture did not open: ${e.message}`)); };

  function draw() {
    const { phase, items, langs } = shots, unread = items.filter((i) => i.text === null).length, failed = items.filter((i) => i.failed).length;
    const found = searchShots(items, query);
    const cyr = langs.length && !langs.includes('bg-BG') ? 'macOS has no Bulgarian reader here, so Cyrillic is read as Russian and Ukrainian. Expect some wrong letters.' : '';
    state.replaceChildren(...{
      looking: [el('p.ct-note', {}, 'Looking for screenshots')],
      reading: [el('progress', { max: shots.total, value: shots.done, 'aria-label': 'Reading screenshots' }), el('span.ct-note', {}, `Read ${shots.done} of ${shots.total}`), btn('Stop', shots.stop, { ic: 'stop' })],
      failed: [el('p', {}, `The screenshots could not be read: ${shots.error}${/EPERM|EACCES|not permitted/i.test(shots.error) ? ' Allow this folder in System Settings, under Privacy & Security, Files and Folders.' : ''}`), btn('Try Again', () => (items.length ? shots.read() : shots.look()))],
      idle: [unread && !app.preview ? el('p', {}, `${unread === items.length ? 'Ledge can read' : 'Still to read:'} ${unread} ${unread === 1 ? 'screenshot' : 'screenshots'}${unread === items.length ? ' on this Mac so you can search their words. Nothing leaves the Mac.' : '.'}`) : null, unread && !app.preview ? btn('Read The Words', () => shots.read()) : null,
        !unread && failed ? el('span.ct-note', {}, `${failed} could not be read.`) : null, !unread && failed ? btn('Try Those Again', () => shots.read({ again: true })) : null],
    }[phase].filter(Boolean), ...(cyr ? [el('p.ct-note.wide-line', {}, cyr)] : []));
    if (!app.preview && !app.mac) { grid.replaceChildren(emptyPlace('Screenshots Need A Mac', 'Ledge reads the words in pictures with a part of macOS that Windows does not have.')); state.replaceChildren(); return; }
    if (!items.length) { grid.replaceChildren(...(phase === 'idle' ? [emptyPlace('No Screenshots Here', `Ledge looked in ${shots.folder || 'your screenshot folder'}. You can choose another folder in Settings.`, btn('Open Settings', () => app.go({ name: 'settings' })))] : [])); return; }
    grid.replaceChildren(...(found.length ? found.slice(0, limit).map(({ item, snippet }) => card(item, snippet)) : [el('p.ct-muted', {}, 'No screenshot has these words.')]), ...(found.length > limit ? [btn(`Show More (${found.length - limit})`, () => { limit += 60; draw(); })] : []));
  }
  const off = shots.onChange(draw);
  draw();
  if (!app.preview && app.mac) shots.look();
  return { el: el('div.screen', {}, el('h1.ct-title', {}, 'Screenshots'), input, state, grid), crumbs: () => [{ label: 'Screenshots' }], ready: () => input.focus(), destroy: () => { off(); see.disconnect(); } };
}
