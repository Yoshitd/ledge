// One page: title, tags, body or list, what is inside it and what links to it.
import { el, toast, when, copyText } from './kit.js';
import { icon, iconBtn, menu, btn, langOf, askText } from './ui.js';
import { openEditor } from './editor.js';
import { listView, rowFields } from './listview.js';
import { TEMPLATES } from './templates.js';
import { iconOf, choosePlace } from './sidebar.js';
import { claudeMenu } from './claude.js';
import { fetchArticle, siteOf } from './savedview.js';
import { plain } from './search.js';
import { survives, readable } from './md.js';

const PLACE = { saved: { label: 'Read Later', name: 'saved' }, journal: { label: 'Journal', name: 'journal' } };
const count = (body) => plain(body).match(/[\p{L}\p{N}]+/gu)?.length ?? 0;

/** The same actions in the page bar, the tree and the lists. */
export function pageMenu(app, id) {
  const p = app.store.get(id);
  if (!p) return [];
  if (p.trashed) return [{ label: 'Restore', ic: 'restore', run: () => app.store.restore(id) }];
  const tree = p.kind === 'page' || p.kind === 'list';
  return [
    { label: 'Open', ic: 'open', run: () => app.openPage(id) },
    tree && { label: 'New Page Inside', ic: 'plus', run: () => app.newPage({ parent: id }) },
    { label: 'Rename', ic: 'edit', run: async () => { const t = await askText('Rename', p.title, { label: 'Title' }); if (t !== null) app.store.update(id, { title: t }); } }, '-',
    tree && { label: 'Move To', ic: 'move', run: () => choosePlace(app, id) }, { label: 'Duplicate', ic: 'copy', run: () => app.duplicate(id) },
    { label: 'Copy As Markdown', ic: 'copy', run: () => copyPage(app, id) },
    { label: 'Copy Link', ic: 'link', run: () => copy(app, `[${p.title || 'Untitled'}](ledge:${id})`, 'Link copied. Paste it into a page.') },
    !app.preview && { label: 'Show In Finder', ic: 'finder', run: async () => { await app.store.flush(); app.reveal(app.store.file(id)); } }, '-',
    { label: 'Move To Trash', ic: 'trash', danger: true, run: () => app.remove(id) },
  ];
}
const copyPage = (app, id) => { app.store.settle(); const p = app.store.get(id); copy(app, `# ${p.title || 'Untitled'}\n\n${p.body}\n`, 'Copied as Markdown'); };
export async function copy(app, text, done) {
  try { await (app.preview ? navigator.clipboard.writeText(text) : copyText(app.desk, text)); toast(done); }
  catch (e) { toast(`Nothing was copied: ${e.message}`); }
}

export function page(app, { id }) {
  const { store } = app;
  let p = store.get(id), ed = null, area = null, list = null, asText = false, size = null, takeFields = null;
  if (!p) return gone(app);
  let shown = p.body; // the text the person sees here; anything else in the store came from somewhere else and has to be shown

  const title = el('textarea.page-title', { rows: 1, placeholder: 'Untitled', 'aria-label': 'Title', value: p.title, spellcheck: true, readOnly: !!p.trashed });
  const grow = () => { title.style.height = 'auto'; title.style.height = `${title.scrollHeight}px`; title.lang = langOf(title.value) || 'en'; };
  title.oninput = () => { if (title.value.includes('\n')) title.value = title.value.replace(/\s*\n\s*/g, ' '); grow(); store.update(id, { title: title.value.trim() }); };
  title.onkeydown = (e) => { if (e.isComposing) return; if (e.key === 'Enter' || (e.key === 'ArrowDown' && title.selectionStart === title.value.length)) { e.preventDefault(); if (ed) ed.focus('start'); else area?.focus(); } };

  const note = el('div.page-note'), meta = el('p.page-meta.ct-note'), tags = el('div.tags'), fields = el('div.fields'), start = el('div.start'), body = el('div.page-body'), after = el('div.page-after');
  const root = el('article.page', {}, note, title, el('div.page-under', {}, meta, tags), fields, start, body, after);

  // ---------- pieces around the text ----------

  function drawNote() {
    note.replaceChildren(...[
      p.trashed && el('div.notice', {}, el('span', {}, 'This page is in Trash.'), btn('Restore', () => store.restore(id))),
      area && !asText && el('div.notice', {}, el('span', {}, readable(p.body) ? 'This page has Markdown the editor would change, so it opens as plain text. Nothing is changed unless you type.' : 'This page is too long for the editor, so it opens as plain text.')),
      asText && el('div.notice', {}, el('span', {}, 'You are editing the Markdown text.'), btn('Show As Page', () => { asText = false; openBody(); })),
      p.kind === 'saved' && el('div.notice.saved-line', {}, el('span.mono', {}, siteOf(p.url)), el('span.row', {}, p.url && btn('Open Original', () => app.open(p.url), { ic: 'open' }), btn(p.done ? 'Mark As Unread' : 'Mark As Read', () => store.update(id, { done: !p.done }, { quiet: true }), { ic: p.done ? 'saved' : 'check' }), !p.body && p.url && app.mac && btn('Get The Text', () => fetchArticle(app, id), { ic: 'import' }))),
    ].filter(Boolean));
  }
  function drawMeta() {
    const n = count(p.body);
    meta.replaceChildren(p.kind === 'journal' ? `Said ${when(p.created)}` : `Changed ${when(p.updated)}`, ...(p.kind === 'list' ? [] : [`, ${n} ${n === 1 ? 'word' : 'words'}`]));
  }
  const newTag = el('input.tag-new', { placeholder: 'Add tag', 'aria-label': 'Add tag', readOnly: !!p.trashed, onblur: () => addTag(), onkeydown: (e) => {
    if (e.isComposing) return;
    if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); }
    if (e.key === 'Backspace' && !newTag.value && p.tags.length) store.update(id, { tags: p.tags.slice(0, -1) });
  } });
  tags.append(newTag);
  function addTag() { const t = newTag.value.replace(/[#,]/g, '').trim(); newTag.value = ''; if (t && !p.tags.includes(t)) store.update(id, { tags: [...p.tags, t] }); }
  /** Touches only the tags that changed, so a click on one is not lost when the field next to it gives up the keyboard. */
  function drawTags() {
    const have = new Map([...tags.querySelectorAll('.tag')].map((c) => [c.dataset.tag, c]));
    for (const [t, c] of have) if (!p.tags.includes(t)) c.remove();
    p.tags.forEach((t) => { if (!have.has(t)) newTag.before(chip(t)); });
  }
  const chip = (t) => el('button.tag', { type: 'button', 'data-tag': t, lang: langOf(t), 'aria-label': `Tag ${t}`, onclick: (e) => menu(e.currentTarget, [{ label: `Find #${t}`, ic: 'search', run: () => app.palette({ mode: 'text', query: `#${t}` }) }, { label: 'Remove Tag', ic: 'close', run: () => store.update(id, { tags: p.tags.filter((x) => x !== t) }) }]) }, `#${t}`);
  function drawFields() {
    const up = p.parent && store.get(p.parent);
    fields.hidden = !(up?.kind === 'list');
    if (!fields.hidden && !fields.contains(document.activeElement)) takeFields = rowFields(app, fields, up, p);
  }
  function drawStart() {
    const blank = p.kind === 'page' && !p.trashed && !p.body && !ed?.editor.state.doc.textContent && !store.children(id).length && !(p.parent && store.get(p.parent)?.kind === 'list');
    start.hidden = !blank;
    if (blank && !start.children.length) start.append(el('p.ct-note', {}, 'Start typing, or start from:'), el('div.row', {}, TEMPLATES.filter((t) => t.id !== 'blank').map((t) => btn(t.name, () => { store.settle(); app.useTemplate(id, t.id); app.go({ name: 'page', id }, 'replace'); }, { ic: t.icon }))));
  }
  function drawAfter() {
    const kids = p.kind === 'list' ? [] : store.children(id), links = app.index.linkedFrom(store.live(), id);
    const box = (name, pages) => pages.length ? el('section', {}, el('h2', {}, name), el('div.links', {}, pages.map((x) => el('button.nav', { type: 'button', onclick: () => app.openPage(x.id) }, icon(iconOf(x)), el('span', { lang: langOf(x.title) }, x.title || 'Untitled'))))) : null;
    after.replaceChildren(...[box('Pages Inside', kids), box('Linked From', links)].filter(Boolean));
  }
  const around = () => { drawNote(); drawMeta(); drawTags(); drawFields(); drawStart(); drawAfter(); };

  // ---------- the text itself ----------

  function openBody() {
    ed?.destroy(); ed = null; area = null; list?.destroy?.(); list = null; body.replaceChildren();
    shown = p.body;
    if (p.kind === 'list') { list = listView(app, id); body.append(list.el); if (!p.body) { around(); return; } }
    const host = body.appendChild(el('div.editor-host'));
    if (!asText) {
      ed = openEditor(host, {
        body: p.body, path: store.file(id), assets: app.assets, onTyping: () => { if (!start.hidden) drawStart(); }, hold: store.hold,
        onBody: (md) => { shown = md; store.update(id, { body: md }); },
        append: (src) => { store.settle(); const now = store.get(id); if (!now) return; store.update(id, { body: `${now.body}${now.body ? '\n\n' : ''}![](${src})` }); toast(`The picture is at the end of ${now.title || 'Untitled'}.`); },
        pages: (q) => app.index.search(store.live().filter((x) => x.id !== id), q, { limit: 30 }).filter((r) => r.where === 'title').slice(0, 8).map((r) => r.page).concat(q ? [] : recent(app, 8).filter((x) => x.id !== id)),
        newPage: (f) => { const made = app.newPage({ title: f.title || '', parent: id, ...(f.kind === 'list' && TEMPLATES.find((t) => t.id === f.view).make('').fields) }, { open: false }); return made; },
        open: (href) => app.open(href), fail: (t) => toast(t),
        ask: () => app.sample && ((b) => menu(b, claudeMenu(app, id, ed))),
      });
      if (p.trashed) ed?.editor.setEditable(false);
    }
    if (!ed) {
      area = el('textarea.plain-text.mono', { value: p.body, 'aria-label': 'Markdown text', spellcheck: false, readOnly: !!p.trashed, oninput: () => { size(); shown = store.cleanBody(area.value); store.update(id, { body: shown }); } });
      size = () => { area.style.height = 'auto'; area.style.height = `${area.scrollHeight + 4}px`; };
      host.append(area); requestAnimationFrame(size);
    }
    around();
  }

  /** Shows a text that did not come from this page's own editor, also while the person is typing here. */
  function follow() {
    shown = p.body;
    if (ed) { if (!ed.setBody(p.body)) openBody(); return; }
    if (!area) { openBody(); return; }
    const end = area.value.length, at = [area.selectionStart, area.selectionEnd].map((n) => (n === end ? p.body.length : Math.min(n, p.body.length)));
    area.value = p.body; area.setSelectionRange(...at); size();
  }

  openBody();
  const release = store.hold(({ closing }) => { ed?.flush(); takeFields?.(); if (closing) addTag(); });
  return {
    el: root,
    ready() { grow(); if (!p.title && !p.trashed) title.focus(); },
    editor: () => ed,
    crumbs() {
      const up = store.path(id), first = PLACE[p.kind];
      return [...(first ? [{ label: first.label, run: () => app.go({ name: first.name }) }] : []), ...up.map((x) => ({ label: x.title || 'Untitled', run: () => app.openPage(x.id) }))];
    },
    actions: () => [
      app.sample && !p.trashed && p.kind !== 'list' && btn('Ask Claude', (e) => menu(e.currentTarget, claudeMenu(app, id, ed)), { ic: 'ask', 'aria-haspopup': 'menu', 'aria-label': 'Ask Claude about this page' }),
      iconBtn('more', 'Page actions', (e) => menu(e.currentTarget, [...pageMenu(app, id).slice(1, -2), !p.trashed && { label: 'Print', ic: 'print', run: () => { store.settle(); app.preview ? window.print() : app.desk.d.window.print().catch((x) => toast(`Printing did not start: ${x.message}`)); } },
        p.kind !== 'list' && !p.trashed && (area ? survives(p.body) : true) && { label: area ? 'Show As Page' : 'Edit As Markdown', ic: 'code', run: () => { store.settle(); asText = !area; openBody(); } }, ...pageMenu(app, id).slice(-2)].filter(Boolean))),
    ].filter(Boolean),
    update(c) {
      const now = store.get(id);
      if (!now) { app.go({ name: 'home' }, 'replace'); toast('This page is no longer in the Ledge folder.'); return; }
      const was = p; p = now;
      if (c.source === 'claude') return; // only the buttons change, and the bar draws those
      if (title.value.trim() !== p.title) { title.value = p.title; grow(); }
      if (was.kind !== p.kind || !was.trashed !== !p.trashed) { openBody(); return; }
      if (p.body !== shown) follow();
      list?.update(c);
      if (c.ids.has(id) || p.parent && c.ids.has(p.parent) || c.source === 'disk') around(); else { drawAfter(); drawStart(); }
    },
    destroy() { release(); ed?.destroy(); list?.destroy?.(); },
  };
}

export const recent = (app, n) => app.store.live().sort((a, b) => (a.updated < b.updated ? 1 : -1)).slice(0, n);
const gone = (app) => ({ el: el('div.empty', {}, el('h1.ct-subheading', {}, 'This Page Is Not Here'), el('p', {}, 'It was deleted or moved out of the Ledge folder.'), btn('Go Home', () => app.go({ name: 'home' }))) });
