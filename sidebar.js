// The page tree and the way to every screen.
import { el, toast } from './kit.js';
import { icon, iconBtn, menu, keepFocus, keys, langOf, btn, dialog } from './ui.js';
import { command, drawSoon } from './app.js';
import { pageMenu } from './page.js';

const inTree = (p) => p.kind === 'page' || p.kind === 'list';
/** Rows of a list stay in the list; the tree would be longer than the list itself. */
const branch = (store, id) => (id && store.get(id)?.kind === 'list' ? [] : store.children(id).filter(inTree));
export const iconOf = (p) => (p.kind === 'list' ? p.view : p.kind);
let drag = null; // id being dragged

export function drawSidebar(app, side) {
  side.hidden = !app.sideOpen;
  if (side.hidden) return;
  const top = side.querySelector('.tree-box')?.scrollTop ?? 0;
  keepFocus(side, () => side.replaceChildren(...pieces(app)));
  side.querySelector('.tree-box').scrollTop = top;
}

function pieces(app) {
  const ready = app.phase === 'ready', { store } = app;
  const unread = ready ? store.live().filter((p) => p.kind === 'saved' && !p.done).length : 0;
  const nav = (id, label, ic, extra) => el('button.nav', { type: 'button', 'data-key': `nav-${id}`, disabled: !ready, 'aria-current': app.route.name === id && ready ? 'page' : null, onclick: () => command(id) }, icon(ic), el('span', {}, label), extra);
  const bad = store?.unreadable.size;
  return [
    el('div.side-top.k-drag', {}, el('img.side-mark', { src: 'ds/art/mark.svg', alt: '' }), el('span.side-name', {}, 'Ledge')),
    el('button.ct-btn.k-sm.side-new', { type: 'button', 'data-key': 'new', disabled: !ready, onclick: () => command('new') }, 'New Page'),
    el('div.side-nav', {},
      el('button.nav', { type: 'button', 'data-key': 'jump', disabled: !ready, onclick: () => command('jump') }, icon('search'), el('span', {}, 'Search'), el('kbd', {}, keys('Mod+K'))),
      nav('home', 'Home', 'home')),
    el('div.tree-box', { ondragover: (e) => { if (drag) e.preventDefault(); }, ondrop: (e) => { if (drag && e.target.classList.contains('tree-box')) { e.preventDefault(); app.store.move(drag, null); } } },
      ready && tree(app),
      bad ? el('button.nav.bad', { type: 'button', 'data-key': 'bad', onclick: () => command('settings') }, icon('close'), el('span', {}, `${bad} ${bad === 1 ? 'file' : 'files'} could not be read`)) : null),
    el('div.side-nav.side-end', {}, nav('saved', 'Read Later', 'saved', unread ? el('span.count', { 'aria-label': `${unread} unread` }, String(unread)) : null), nav('journal', 'Journal', 'journal'), nav('shots', 'Screenshots', 'shots'), nav('trash', 'Trash', 'trash'), nav('settings', 'Settings', 'settings')),
  ];
}

function tree(app) {
  const { store } = app, rows = [], here = app.route.name === 'page' ? app.route.id : null;
  const walk = (parent, level) => { for (const p of branch(store, parent)) { const kids = branch(store, p.id), open = kids.length > 0 && app.expanded.has(p.id); rows.push({ p, level, kids: kids.length, open }); if (open) walk(p.id, level + 1); } };
  walk(null, 1);
  if (!rows.length) return el('p.side-empty', {}, 'No pages yet. New Page makes the first one.');
  // A page inside a closed branch marks the branch, so the selection is never invisible.
  const shown = here && (rows.some((r) => r.p.id === here) ? here : store.path(here).reverse().find((p) => rows.some((r) => r.p.id === p.id))?.id);
  const stop = shown || rows[0].p.id;
  const box = el('div.tree', { role: 'tree', 'aria-label': 'Pages' }, rows.map(({ p, level, kids, open }) => row(app, p, { level, kids, open, on: p.id === shown, stop: p.id === stop })));
  box.onkeydown = (e) => onKey(app, box, e);
  return box;
}

function row(app, p, { level, kids, open, on, stop }) {
  const name = p.title || 'Untitled', { store } = app;
  const r = el('div.leaf', { role: 'treeitem', 'data-key': p.id, 'data-id': p.id, tabIndex: stop ? 0 : -1, 'aria-level': level, 'aria-expanded': kids ? String(open) : null, 'aria-selected': String(on), 'aria-label': name, draggable: true, style: `--level:${level - 1}`, onclick: (e) => { if (!e.target.closest('button')) app.openPage(p.id); }, oncontextmenu: (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, pageMenu(app, p.id)); } },
    el('button.leaf-caret', { type: 'button', tabIndex: -1, 'aria-label': open ? `Close ${name}` : `Open ${name}`, hidden: !kids, onclick: () => app.expand(p.id, !open) }, icon('caret')),
    icon(iconOf(p)), el('span.leaf-name', { lang: langOf(name) }, name),
    el('span.leaf-tools', {}, iconBtn('more', `Actions for ${name}`, (e) => menu(e.currentTarget, pageMenu(app, p.id)), { tabIndex: -1 }), iconBtn('plus', `New page inside ${name}`, () => app.newPage({ parent: p.id }), { tabIndex: -1 })));
  const zone = (e) => { const b = r.getBoundingClientRect(), y = (e.clientY - b.top) / b.height; return y < 0.28 ? 'before' : y > 0.72 && !(kids && open) ? 'after' : 'inside'; };
  r.ondragstart = (e) => { drag = p.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', name); };
  r.ondragend = () => { drag = null; drawSoon(); };
  r.ondragover = (e) => { if (!drag || drag === p.id || store.inside(p.id, drag)) { r.dataset.drop = ''; return; } e.preventDefault(); r.dataset.drop = zone(e); };
  r.ondragleave = () => { r.dataset.drop = ''; };
  r.ondrop = (e) => {
    if (!drag) return; e.preventDefault(); e.stopPropagation();
    const z = zone(e), up = store.path(p.id).at(-2)?.id ?? null;
    if (z === 'inside') { if (store.move(drag, p.id)) app.expand(p.id); }
    else { const sib = store.children(up), next = sib[sib.findIndex((x) => x.id === p.id) + 1]; store.move(drag, up, z === 'before' ? p.id : next?.id ?? null); }
    drag = null;
  };
  return r;
}

function onKey(app, box, e) {
  const all = [...box.children], i = all.indexOf(document.activeElement);
  if (i < 0 || e.metaKey || e.ctrlKey) return;
  const id = all[i].dataset.id, kids = branch(app.store, id).length > 0, open = app.expanded.has(id);
  const focus = (n) => { if (n) { all[i].tabIndex = -1; n.tabIndex = 0; n.focus(); } };
  if (e.altKey && /^Arrow(Up|Down|Left|Right)$/.test(e.key)) { shift(app, id, e.key.slice(5)); e.preventDefault(); return; }
  const act = {
    ArrowDown: () => focus(all[i + 1]), ArrowUp: () => focus(all[i - 1]), Home: () => focus(all[0]), End: () => focus(all.at(-1)), Enter: () => app.openPage(id), ' ': () => app.openPage(id),
    ArrowRight: () => { if (kids && !open) app.expand(id); else if (kids) focus(all[i + 1]); },
    ArrowLeft: () => { if (kids && open) app.expand(id, false); else focus(all.find((x) => x.dataset.id === app.store.path(id).at(-2)?.id)); },
    F2: () => app.openPage(id), ContextMenu: () => menu(all[i], pageMenu(app, id)), F10: () => e.shiftKey && menu(all[i], pageMenu(app, id)),
  }[e.key];
  if (act) { e.preventDefault(); act(); }
}

/** Alt with the arrows moves the page itself: up, down, into the page above, out of its parent. */
function shift(app, id, way) {
  const { store } = app, up = store.path(id).at(-2)?.id ?? null, sib = store.children(up).filter(inTree), i = sib.findIndex((p) => p.id === id);
  if (way === 'Up' && i > 0) store.move(id, up, sib[i - 1].id);
  if (way === 'Down' && i < sib.length - 1) store.move(id, up, sib[i + 2]?.id ?? null);
  if (way === 'Right' && i > 0) { store.move(id, sib[i - 1].id); app.expand(sib[i - 1].id); }
  if (way === 'Left' && up) { const g = store.path(up).at(-2)?.id ?? null, list = store.children(g); store.move(id, g, list[list.findIndex((p) => p.id === up) + 1]?.id ?? null); }
}

/** A dialog to choose where a page goes: every page that is not inside it. */
export function choosePlace(app, id) {
  const { store } = app, input = el('input.ct-input.k-input', { placeholder: 'Find a page', 'aria-label': 'Find a page' }), list = el('div.pick-list');
  const go = (to) => { box.close(); if (store.move(id, to)) { if (to) app.expand(to); toast(to ? `Moved into ${store.get(to).title || 'Untitled'}` : 'Moved to the top'); } };
  const show = () => {
    const q = input.value.trim().toLowerCase();
    const fit = store.live().filter((p) => inTree(p) && !store.inside(p.id, id) && p.title.toLowerCase().includes(q)).slice(0, 40);
    list.replaceChildren(...(!q ? [el('button.nav', { type: 'button', onclick: () => go(null) }, icon('up'), el('span', {}, 'Top of the sidebar'))] : []), ...fit.map((p) => el('button.nav', { type: 'button', onclick: () => go(p.id) }, icon(iconOf(p)), el('span', { lang: langOf(p.title) }, p.title || 'Untitled'), el('small', {}, store.path(p.id).slice(0, -1).map((x) => x.title).join(' / ')))));
  };
  input.oninput = show; show();
  const box = dialog('', `Move ${store.get(id).title || 'Untitled'}`, input, list, el('div.dialog-end', {}, btn('Cancel', () => box.close())));
  input.focus();
}
