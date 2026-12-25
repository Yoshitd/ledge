// The quick note: first line is the title, the rest is the page.
import { el, toast } from './kit.js';
import { btn, dialog, keys } from './ui.js';

function noteOf(text) {
  const t = text.replace(/\r\n?/g, '\n').trim();
  if (!t) return null;
  const [first, ...rest] = t.split('\n');
  // A long first line is a sentence, not a title: the page keeps all of it.
  const long = first.length > 80;
  return { title: long ? `${first.slice(0, 60).toWellFormed().replace(/\s+\S*$/, '')}…` : first.replace(/^#+\s+/, ''), body: long ? t : rest.join('\n').trim() };
}

/** One note field. When the window closes or the screen goes away its text becomes a page; typing on then goes into that same page. */
export function noteField(app, field) {
  const { store } = app;
  let id = null, taken = '';
  const take = () => {
    const note = field.value !== taken && noteOf(field.value);
    if (!note) return;
    taken = field.value;
    if (id && store.get(id) && !store.get(id).trashed) store.update(id, note); else id = store.create(note).id;
  };
  const release = store.hold(({ closing }) => { if (closing) take(); });
  const done = () => { const p = id && store.get(id); id = null; taken = ''; return p || null; };
  return { release, save() { take(); return done(); }, discard() { const p = done(); if (p) store.trash(p.id); } };
}

let openBox = null;
export function quickNote(app) {
  if (openBox) { openBox.querySelector('textarea').focus(); return; }
  const field = el('textarea.ct-input', { rows: 7, placeholder: 'The first line is the title.', 'aria-label': 'Quick note', onkeydown: (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); box.close(); } } });
  const box = dialog('', 'Quick Note', field, el('div.dialog-end', {}, el('span.ct-note', {}, `${keys('Mod+Enter')} saves`), btn('Discard', () => box.close('discard')), btn('Save Note', () => box.close(), { kind: '' })));
  const note = noteField(app, field);
  openBox = box.d; field.focus();
  // Every way out except Discard keeps the text.
  box.wait.then((how) => {
    openBox = null; note.release();
    if (how === 'discard') { note.discard(); return; }
    const p = note.save();
    if (p) toast('Note saved', { label: 'Open', run: () => app.openPage(p.id) });
  });
}
