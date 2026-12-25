// Small page pieces used by every screen: icons, popup menus, dialogs, positioning.
import { el } from './kit.js';

const SVG = 'http://www.w3.org/2000/svg';
/** 24 by 24, strokes only. */
const ICONS = {
  home: 'M4 11.5 12 5l8 6.5M6.5 10v9h11v-9', page: 'M7 4h7l4 4v12H7zM14 4v4h4M10 12h5M10 15.5h5', table: 'M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14', board: 'M4 5h4.5v14H4zM9.8 5h4.5v9H9.8zM15.5 5H20v11.5h-4.5z',
  saved: 'M7 4h10v16l-5-4-5 4z', journal: 'M6 4h11.5v16H6zM9 4v16M12 9h3M12 12.5h3', shots: 'M4 9V5h4M16 5h4v4M20 15v4h-4M8 19H4v-4M8 12h8', trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l.8 12.5h8.4L17 7M10.5 10.5v6M13.5 10.5v6',
  settings: 'M4 7h9M17 7h3M4 12h3M11 12h9M4 17h9M17 17h3M15 5v4M9 10v4M15 15v4', search: 'M10.5 4.5a6 6 0 1 0 0 12 6 6 0 0 0 0-12M15 15l5 5', plus: 'M12 5v14M5 12h14', more: 'M6 12h.01M12 12h.01M18 12h.01', caret: 'M9.5 6.5 15 12l-5.5 5.5',
  back: 'M14.5 6 8.5 12l6 6', forward: 'M9.5 6l6 6-6 6', sidebar: 'M4 5h16v14H4zM9.5 5v14', check: 'M5 12.5l4.5 4.5L19 7.5', close: 'M6 6l12 12M18 6 6 18', link: 'M10 14a4 4 0 0 0 6 .4l2.6-2.6a4 4 0 0 0-5.7-5.7L11.5 7.5M14 10a4 4 0 0 0-6-.4l-2.6 2.6a4 4 0 0 0 5.7 5.7L12.5 16.5',
  open: 'M13 5h6v6M19 5l-8.5 8.5M16 14v5H5V8h5', copy: 'M9 9h10v11H9zM15 9V4H5v11h4', finder: 'M4 6h6l2 2.5h8V19H4z', print: 'M7 9V4h10v5M7 16H4V9h16v7h-3M7 13.5h10V20H7z', move: 'M12 4v16M4 12h16M12 4 9.5 6.5M12 4l2.5 2.5M12 20l-2.5-2.5M12 20l2.5-2.5M4 12l2.5-2.5M4 12l2.5 2.5M20 12l-2.5-2.5M20 12l-2.5 2.5',
  text: 'M5 6h14M12 6v13M9.5 19h5', h1: 'M4 6v12M12 6v12M4 12h8M16 9.5 18.5 8v10', h2: 'M4 6v12M11 6v12M4 12h7M15 10a2.3 2.3 0 0 1 4.6 0c0 2-4.6 4.5-4.6 8h5', h3: 'M4 6v12M11 6v12M4 12h7M15 8h4.5l-2.7 3.8a3 3 0 1 1-2.3 5', bullets: 'M9 7h11M9 12h11M9 17h11M4.5 7h.01M4.5 12h.01M4.5 17h.01', numbers: 'M10 7h10M10 12h10M10 17h10M4 5.5 5.5 5v4M4 15c0-1.5 2.5-1.5 2.5 0 0 1-2.5 2-2.5 3.5h2.6',
  tasks: 'M4 5h6v6H4zM5.5 8l1.2 1.2L9 6.8M13 8h7M4 14h6v6H4zM13 17h7', quote: 'M5 6v12M9 8h10M9 12h10M9 16h6', code: 'M9 7l-5 5 5 5M15 7l5 5-5 5', divider: 'M4 12h16', image: 'M4 5h16v14H4zM4 16l5-5 4 4 2.5-2.5L20 17M15.5 9h.01', bold: 'M8 5h5a3.3 3.3 0 0 1 0 6.6H8zM8 11.6h6a3.7 3.7 0 0 1 0 7.4H8z', italic: 'M14 5h-4M14 19h-4M13.5 5l-3 14', strike: 'M4 12h16M16 8c0-4-8-4-8 0 0 1.5 1 2.5 2.5 3M8 16c0 4 8 4 8 0 0-1-.3-1.7-1-2.5',
  ask: 'M12 4v4M12 16v4M4 12h4M16 12h4M6.5 6.5l2.8 2.8M14.7 14.7l2.8 2.8M17.5 6.5l-2.8 2.8M9.3 14.7l-2.8 2.8', stop: 'M7 7h10v10H7z', restore: 'M5 5v5h5M5.5 10a7 7 0 1 1-.5 4', drag: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', film: 'M4 5h16v14H4zM8 5v14M16 5v14M4 9.5h4M4 14.5h4M16 9.5h4M16 14.5h4', week: 'M5 6h14v13H5zM5 10h14M9 4v4M15 4v4', lecture: 'M4 6l8-2 8 2-8 3zM7 8v5c2 2 8 2 10 0V8M20 6v7', sort: 'M8 5v14M8 19l-3-3M8 19l3-3M16 19V5M16 5l-3 3M16 5l3 3', up: 'M12 19V5M6 11l6-6 6 6', down: 'M12 5v14M6 13l6 6 6-6', import: 'M12 4v10M8 10l4 4 4-4M5 18h14', edit: 'M5 19l1-4L15.5 5.5l3 3L9 18z',
};
export function icon(name) {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', `k-svg${name === 'more' || name === 'drag' ? ' dots' : ''}`); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVG, 'path'); p.setAttribute('d', ICONS[name] || ICONS.page); s.append(p);
  return s;
}
export const iconBtn = (name, label, onclick, props = {}) => el('button.k-icon', { type: 'button', 'aria-label': label, title: label, onclick, ...props }, icon(name));
export const btn = (label, onclick, { kind = 'outline', ic, ...props } = {}) => el(`button.ct-btn.k-sm${kind ? `.ct-btn--${kind}` : ''}`, { type: 'button', onclick, ...props }, ic && icon(ic), label);
/** Bulgarian text gets lang="bg" so it is hyphenated and read aloud correctly. */
export const langOf = (s) => (/[а-яА-Я]/.test(s || '') ? 'bg' : undefined);

/** Keeps `box` inside the window, under (or over) `rect`. */
export function place(box, rect, { gap = 6, end = false } = {}) {
  const w = box.offsetWidth, h = box.offsetHeight, x = end ? rect.right - w : rect.left;
  const below = rect.bottom + gap + h <= innerHeight - 8 || rect.top < h + gap + 8;
  box.style.left = `${Math.max(8, Math.min(x, innerWidth - w - 8))}px`;
  box.style.top = `${Math.max(8, Math.min(below ? rect.bottom + gap : rect.top - gap - h, innerHeight - h - 8))}px`;
}

let openMenu = null;
export const closeMenu = () => openMenu?.();
/**
 * menu(anchor or {x,y}, [{label, ic, run, on, danger, hint} | '-' | {head}]) . Arrow keys, letters, Escape; focus goes back where it was.
 */
export function menu(at, items) {
  closeMenu();
  const back = document.activeElement;
  const box = el('div.menu', { role: 'menu' }, items.filter(Boolean).map((it) => it === '-' ? el('hr') : it.head ? el('p.menu-head', {}, it.head)
    : el(`button.menu-item${it.danger ? '.danger' : ''}`, { type: 'button', role: it.on === undefined ? 'menuitem' : 'menuitemradio', 'aria-checked': it.on === undefined ? null : String(!!it.on), tabIndex: -1, disabled: !!it.off, onclick: () => { close(); it.run(); } },
      it.on === undefined ? it.ic ? icon(it.ic) : el('span.menu-gap') : it.on ? icon('check') : el('span.menu-gap'), el('span', { lang: langOf(it.label) }, it.label), it.hint && el('kbd', {}, it.hint))));
  const close = () => { if (openMenu !== close) return; openMenu = null; box.remove(); removeEventListener('pointerdown', away, true); removeEventListener('blur', close); removeEventListener('resize', close); if (back?.isConnected) back.focus({ preventScroll: true }); };
  const away = (e) => { if (!box.contains(e.target)) close(); };
  box.onkeydown = (e) => {
    const all = [...box.querySelectorAll('.menu-item:not(:disabled)')], i = all.indexOf(document.activeElement);
    const to = { ArrowDown: all[(i + 1) % all.length], ArrowUp: all[(i - 1 + all.length) % all.length], Home: all[0], End: all[all.length - 1] }[e.key];
    if (to) { e.preventDefault(); to.focus(); }
    else if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(); }
    else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey && e.key !== ' ') all.find((b, k) => k !== i && b.textContent.trim().toLowerCase().startsWith(e.key.toLowerCase()))?.focus();
    e.stopPropagation();
  };
  document.body.append(box);
  openMenu = close;
  place(box, at.getBoundingClientRect ? at.getBoundingClientRect() : { left: at.x, right: at.x, top: at.y, bottom: at.y }, { gap: at.getBoundingClientRect ? 6 : 0 });
  box.querySelector('.menu-item:not(:disabled)')?.focus();
  setTimeout(() => { addEventListener('pointerdown', away, true); addEventListener('blur', close); addEventListener('resize', close); });
  return close;
}

/** A modal built from pieces. close(value) resolves what `wait` promised. */
export function dialog(cls, title, ...kids) {
  const h = title && el('h2.ct-subheading', { id: `d${Date.now()}` }, title);
  const d = el(`dialog.ct${cls}`, { 'aria-labelledby': h ? h.id : null }, h, ...kids);
  const wait = new Promise((r) => { d.addEventListener('close', () => { d.remove(); r(d.returnValue); }); });
  d.addEventListener('pointerdown', (e) => { if (e.target === d) { const r = d.getBoundingClientRect(); if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close(''); } });
  document.body.append(d);
  d.showModal();
  return { d, wait, close: (v = '') => d.close(v) };
}
export async function confirmBox(title, text, action, { danger = true } = {}) {
  const box = dialog('.small', title, el('p', {}, text), el('div.dialog-end', {}, btn('Cancel', () => box.close()), btn(action, () => box.close('yes'), { kind: danger ? 'danger' : 'outline' })));
  return (await box.wait) === 'yes';
}
/** Asks for one line of text. Resolves null when cancelled. */
export async function askText(title, value = '', { label = 'Name', action = 'Save' } = {}) {
  const input = el('input.ct-input.k-input', { value, lang: langOf(value) });
  const form = el('form', { method: 'dialog', onsubmit: (e) => { e.preventDefault(); box.close('yes'); } }, el('label.ct-field', {}, label, input), el('div.dialog-end', {}, btn('Cancel', () => box.close()), el('button.ct-btn.ct-btn--outline.k-sm', { type: 'submit' }, action)));
  const box = dialog('.small', title, form);
  input.select();
  return (await box.wait) === 'yes' ? input.value.trim() : null;
}

/** Rebuilds part of the page without losing where the keyboard is: elements carry data-key. */
export function keepFocus(root, draw) {
  const was = root.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  draw();
  if (was) root.querySelector(`[data-key="${CSS.escape(was)}"]`)?.focus({ preventScroll: true });
}
export const debounce = (f, ms) => { let t; const g = (...a) => { clearTimeout(t); t = setTimeout(() => { t = null; f(...a); }, ms); }; g.now = (...a) => { if (t) { clearTimeout(t); t = null; f(...a); } }; g.drop = () => { clearTimeout(t); t = null; }; return g; };
export const hits = (parts) => parts.map((s) => (s.hit ? el('mark', {}, s.text) : s.text));
export const isMac = /Mac/.test(navigator.platform);
export const keys = (s) => (isMac ? s.replace(/Mod|Command/, '⌘').replace('Control', '⌃').replace('Alt', '⌥').replace('Shift', '⇧').replace('Enter', '↩').replace(/\+/g, '') : s.replace('Mod', 'Ctrl'));
