import { el, when, toast } from './kit.js';
import { btn, icon, keys, langOf } from './ui.js';
import { cover } from './cover.js';
import { recent } from './page.js';
import { iconOf } from './sidebar.js';
import { noteField } from './quick.js';

export function home(app) {
  const field = el('textarea.ct-input.quick', { rows: 2, placeholder: 'Write a quick note. The first line is its title.', 'aria-label': 'Quick note', onkeydown: (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); save(); } } });
  const note = noteField(app, field), told = (p) => toast('Note saved', { label: 'Open', run: () => app.openPage(p.id) });
  const save = () => { const p = note.save(); if (!p) { field.focus(); return; } field.value = ''; told(p); };
  const list = el('div.rows');
  const draw = () => {
    const pages = recent(app, 9);
    list.replaceChildren(...(pages.length ? pages.map((p) => el('button.line', { type: 'button', onclick: () => app.openPage(p.id) }, icon(iconOf(p)), el('span.line-main', {}, el('strong', { lang: langOf(p.title) }, p.title || 'Untitled'), el('small', { lang: langOf(app.index.text(p)) }, app.index.text(p).slice(0, 140))), el('span.where', {}, app.store.path(p.id).slice(0, -1).map((x) => x.title).at(-1) ?? { saved: 'Read Later', journal: 'Journal' }[p.kind] ?? ''), el('time.mono', { dateTime: p.updated }, when(p.updated)))) : [el('p.ct-muted', {}, 'Nothing here yet. Save a quick note, or press New Page.')]));
  };
  draw();
  return {
    el: el('div.home', {}, cover('Ledge'), el('section.home-quick', {}, field, el('div.row', {}, btn('Save Note', save), !app.preview && app.mac && el('span.ct-note', {}, `${keys(app.prefs.shortcut)} opens this from any app`))),
      el('section', {}, el('h2.ct-subheading', {}, 'Changed Recently'), list)),
    crumbs: () => [{ label: 'Home' }], update: draw,
    destroy() { const p = note.save(); note.release(); if (p) told(p); },
  };
}
