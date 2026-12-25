// The Claude parts of the screen: actions on a page, and questions about all notes.
import { el, toast } from './kit.js';
import { icon, btn, dialog, langOf } from './ui.js';
import { render } from './editor.js';
import { ACTIONS, actionPrompt, askPrompt, cleanResult, pick, readAnswer } from './ask.js';
import { show } from './lists.js';
import { iconOf } from './sidebar.js';
import { copy } from './page.js';

const MAX = 120_000;
const failText = (e) => `Claude did not answer: ${e?.message || 'unknown reason'}. Nothing in your notes changed.`;

/** Menu entries. They work on the selection, or on the whole page when nothing is selected. */
export function claudeMenu(app, id, ed) {
  const part = ed?.selected() || '', at = ed && { from: ed.editor.state.selection.from, to: ed.editor.state.selection.to };
  return [{ head: part ? 'The selected text' : 'This page' }, ...ACTIONS.map((a) => ({ label: a.name, ic: a.ic, run: () => act(app, id, ed, a, part, at) })), '-', { label: 'Ask About My Notes', ic: 'search', run: () => askNotes(app) }];
}

async function act(app, id, ed, a, part, at) {
  app.store.settle();
  const p = app.store.get(id), text = part || p.body;
  if (!text.trim()) { toast('There is no text on this page yet.'); return; }
  if (text.length > MAX) { toast('This page is too long to send in one go. Select a part of it first.'); return; }
  const out = el('div.answer', { 'aria-live': 'polite' }, el('p.ct-note', {}, 'Claude is reading')), row = el('div.dialog-end');
  const box = dialog('.wide', a.name, el('p.ct-note', {}, `Sent to Claude: ${part ? 'the selected text' : 'the text of this page'}.`), out, row);
  row.append(btn('Cancel', () => box.close()));
  let result = '';
  const put = (where) => {
    if (ed && !ed.editor.isDestroyed) ed.insert(result, where, at);
    else { app.store.settle(); app.store.update(id, { body: where === 'all' ? result : `${app.store.get(id).body}\n\n${result}` }); }
    box.close();
  };
  try {
    const r = await app.sample(actionPrompt(a, p.title, text), { cache: false, onText: ({ text: t }) => { if (out.isConnected) out.replaceChildren(render(cleanResult(t))); } });
    if (!box.d.open) return;
    result = cleanResult(r.text);
    if (!result) throw new Error('the answer was empty');
    out.replaceChildren(render(result), ...(r.truncated ? [el('p.ct-note', {}, 'The answer was cut short because it was too long.')] : []));
    const insert = btn(part ? 'Insert Below' : 'Insert At The End', () => put(part ? 'after' : 'end'), { kind: a.replace ? 'outline' : '' });
    // A cut-off answer must not replace the full text.
    const swap = !r.truncated && btn(part ? 'Replace Selection' : 'Replace Page Text', () => put(part ? 'replace' : 'all'), { kind: a.replace ? '' : 'outline' });
    row.replaceChildren(...[btn('Discard', () => box.close()), a.replace ? insert : swap, a.replace ? swap : insert].filter(Boolean));
    row.lastElementChild.focus();
  } catch (e) { if (out.isConnected) { out.replaceChildren(el('p', {}, failText(e))); row.replaceChildren(btn('Close', () => box.close())); } }
}

/** A page as text for Claude. A list is its rows with their cells. */
export function textOf(app, p) {
  const rows = p.kind === 'list' ? app.store.children(p.id).slice(0, 80).map((r) => `- ${r.title}: ${p.columns.map((c) => [c.name, show(c, r)]).filter(([, v]) => v).map(([n, v]) => `${n} ${v}`).join(', ')}`) : [];
  return [p.body, ...rows].filter(Boolean).join('\n');
}

export function askNotes(app, question = '') {
  if (!app.sample) { toast('Claude is not available here.'); return; }
  const input = el('input.ct-input', { value: question, placeholder: 'What did I decide about the film?', 'aria-label': 'Your question', lang: langOf(question) });
  const pages = el('div.ask-pages'), out = el('div.answer', { 'aria-live': 'polite' }), send = el('button.ct-btn.k-sm', { type: 'submit' }, 'Ask');
  let picked = [], agreed = app.prefs.askSeen, busy = false;
  const chips = (list) => el('div.row', {}, list.map((p) => el('button.tag', { type: 'button', lang: langOf(p.title), onclick: () => { box.close(); app.openPage(p.id); } }, icon(iconOf(p)), p.title || 'Untitled')));
  const form = el('form.ask-form', { onsubmit: (e) => { e.preventDefault(); go(); } }, input, send);
  const box = dialog('.wide', 'Ask Claude About My Notes', form, pages, out);
  input.focus();

  async function go() {
    const q = input.value.trim(); if (!q || busy) return;
    app.store.settle();
    picked = pick(app.store.live().filter((p) => p.title || p.body), q, (p) => textOf(app, p));
    out.replaceChildren();
    if (!picked.length) { pages.replaceChildren(); out.replaceChildren(el('p', {}, 'There are no pages to look in yet.')); return; }
    if (!agreed) {
      pages.replaceChildren(el('p', {}, `The question and the parts of ${picked.length === 1 ? 'this page' : `these ${picked.length} pages`} that fit it will be sent to Claude:`), chips(picked.map((x) => x.page)), btn('Send To Claude', () => { agreed = true; app.setPrefs({ askSeen: true }); ask(q); }));
      pages.lastElementChild.focus();
      return;
    }
    ask(q);
  }
  async function ask(q) {
    busy = true; send.disabled = true;
    pages.replaceChildren(el('details', {}, el('summary', {}, `${picked.length} ${picked.length === 1 ? 'page' : 'pages'} sent to Claude`), chips(picked.map((x) => x.page))));
    out.replaceChildren(el('p.ct-note', {}, 'Claude is reading'));
    try {
      const r = await app.sample(askPrompt(q, picked, new Date().toDateString()), { cache: false, onText: ({ text }) => out.replaceChildren(render(readAnswer(text, picked).text)) });
      const a = readAnswer(r.text, picked);
      out.replaceChildren(...[a.none && el('p.notice', {}, 'Your notes do not answer this.'), render(a.text, (h) => { box.close(); app.open(h); }), a.ids.length ? el('div.ask-from', {}, el('p.ct-note', {}, 'From these pages'), chips(a.ids.map((i) => app.store.get(i)).filter(Boolean))) : null,
        el('div.dialog-end', {}, btn('Copy', () => copy(app, a.text, 'Copied')), btn('Save As Page', () => { box.close(); app.newPage({ title: q, body: `${a.text}${a.ids.length ? `\n\n${a.ids.map((i) => `- [${app.store.get(i)?.title.replace(/[[\]]/g, '') || 'Untitled'}](ledge:${i})`).join('\n')}` : ''}` }); }))].filter(Boolean));
    } catch (e) { out.replaceChildren(el('p', {}, failText(e))); }
    busy = false; send.disabled = false;
  }
  if (question) go();
}
