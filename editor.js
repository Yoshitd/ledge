// The rich text editor for one page body. Markdown in, Markdown out; it never saves by itself, it calls onBody when the text really changed.
import { Editor, Extension, Node, StarterKit, Code, Link, Suggestion, TaskList, TaskItem, Table, TableRow, TableCell, TableHeader, Image, Placeholder, PluginKey, TextSelection } from './lib/tiptap.js';
import { toDoc, toMd, survives, cut, nodesOf, gist, weave } from './md.js';
import { el } from './kit.js';
import { icon, iconBtn, menu, place, dialog, btn, debounce, langOf } from './ui.js';

// ---------- pieces of the document ----------

const Break = Node.create({
  name: 'hardBreak', inline: true, group: 'inline', selectable: false, linebreakReplacement: true,
  addAttributes: () => ({ soft: { default: false, parseHTML: (e) => e.hasAttribute('data-soft'), renderHTML: (a) => (a.soft ? { 'data-soft': '' } : {}) } }),
  parseHTML: () => [{ tag: 'br' }], renderHTML: ({ HTMLAttributes }) => ['br', HTMLAttributes], renderText: () => '\n',
  addKeyboardShortcuts() {
    const add = () => this.editor.commands.insertContent({ type: 'hardBreak' });
    return { 'Shift-Enter': add, 'Mod-Enter': () => this.editor.commands.exitCode() || add(), Enter: () => this.editor.isActive('table') && add() };
  },
});

const SAFE = /^(?:https?:|mailto:|tel:|ledge:)/i;
/** Any address is kept as written; only harmless ones become a real href. */
const PageLink = Link.extend({
  inclusive: false,
  addAttributes() { return { ...this.parent(), href: { default: null, parseHTML: (e) => e.getAttribute('data-href') ?? e.getAttribute('href') } }; },
  parseHTML: () => [{ tag: 'a[data-href]' }, { tag: 'a[href]' }],
  renderHTML: ({ HTMLAttributes: { href, title } }) => ['a', { 'data-href': href, ...(SAFE.test(href) && { href }), ...(title && { title }), ...(/^ledge:/.test(href) && { class: 'page-link' }) }, 0],
}).configure({ openOnClick: false, autolink: true, isAllowedUri: () => true, shouldAutoLink: (u) => /^https?:\/\//i.test(u), HTMLAttributes: { target: null, rel: null, class: null } });

/** Something the editor has no picture for: shown as its source, saved word for word, opened as text with Enter or a double click. */
const raw = (name, inline, hold) => Node.create({
  name, inline, group: inline ? 'inline' : 'block', atom: true, selectable: true, draggable: false,
  addAttributes: () => ({ raw: { default: '' } }),
  parseHTML: () => [{ tag: `[data-raw="${name}"]`, priority: 100, getAttrs: (e) => ({ raw: e.textContent }) }],
  renderHTML: ({ node }) => [inline ? 'code' : 'pre', { 'data-raw': name, title: 'Kept as written. Double-click to edit.' }, node.attrs.raw],
  renderText: ({ node }) => node.attrs.raw,
  addKeyboardShortcuts() { return { Enter: () => { const { node, from } = this.editor.state.selection; if (node?.type.name !== name) return false; editRaw(this.editor, from, node, hold); return true; } }; },
});
async function editRaw(editor, pos, node, hold) {
  const input = el('textarea.ct-input.mono', { rows: 6, value: node.attrs.raw, 'aria-label': 'Markdown source' });
  const box = dialog('', 'Markdown Source', input, el('div.dialog-end', {}, btn('Cancel', () => box.close()), btn('Save', () => box.close('yes'))));
  input.focus();
  const put = (last) => {
    const now = editor.isDestroyed ? null : editor.state.doc.nodeAt(pos), v = input.value.trim(), one = node.isInline ? v.replace(/\s*\n\s*/g, ' ') : v;
    if (now?.type !== node.type || now.attrs.raw === one || (!one && !last)) return;
    editor.commands.command(({ tr }) => { if (one) tr.setNodeMarkup(pos, null, { raw: one }); else tr.delete(pos, pos + now.nodeSize); return true; });
  };
  const release = hold(() => put(false)), how = await box.wait;
  release();
  if (how === 'yes') { put(true); editor.commands.focus(); }
}

/** Alt+Up and Alt+Down move the block, list item or selected blocks past the next one. */
function moveBlock(dir) {
  return ({ state, dispatch }) => {
    const { $from, $to } = state.selection;
    for (let d = $from.sharedDepth($to.pos); d >= 0; d--) {
      const parent = $from.node(d);
      if (!/^(doc|bulletList|orderedList|taskList|blockquote)$/.test(parent.type.name)) continue;
      const a = $from.index(d), b = $to.depth > d || $to.pos === $from.pos ? $to.index(d) : Math.max(a, $to.index(d) - 1), i = dir < 0 ? a - 1 : b + 1;
      if (i < 0 || i >= parent.childCount) continue;
      if (dispatch) {
        const other = parent.child(i), at = $from.posAtIndex(i, d), tr = state.tr;
        if (dir < 0) { const end = $from.posAtIndex(b, d) + parent.child(b).nodeSize; tr.insert(end, other).delete(at, at + other.nodeSize); }
        else { tr.delete(at, at + other.nodeSize); tr.insert($from.posAtIndex(a, d), other); }
        dispatch(tr.scrollIntoView());
      }
      return true;
    }
    return true;
  };
}

// ---------- blocks: one list for the slash menu and the toolbar ----------

/** words: names people type, in English and Bulgarian. */
export const BLOCKS = [
  { id: 'text', name: 'Text', words: 'text paragraph plain текст абзац', run: (c) => c.setParagraph() },
  { id: 'h1', name: 'Heading 1', words: 'heading title h1 заглавие голямо', run: (c) => c.setHeading({ level: 1 }) },
  { id: 'h2', name: 'Heading 2', words: 'heading subtitle h2 заглавие подзаглавие средно', run: (c) => c.setHeading({ level: 2 }) },
  { id: 'h3', name: 'Heading 3', words: 'heading h3 заглавие малко', run: (c) => c.setHeading({ level: 3 }) },
  { id: 'bullets', name: 'Bullet List', words: 'bullet list unordered списък точки', run: (c) => c.toggleBulletList() },
  { id: 'numbers', name: 'Numbered List', words: 'numbered ordered list списък номера номериран', run: (c) => c.toggleOrderedList() },
  { id: 'tasks', name: 'Task List', words: 'task todo checkbox check задачи задача отметки списък', run: (c) => c.toggleTaskList() },
  { id: 'quote', name: 'Quote', words: 'quote blockquote цитат', run: (c) => c.toggleBlockquote() },
  { id: 'code', name: 'Code Block', words: 'code pre snippet код', run: (c) => c.toggleCodeBlock() },
  { id: 'table', name: 'Table', words: 'table grid simple таблица', run: (c) => c.insertTable({ rows: 3, cols: 3, withHeaderRow: true }), insert: true },
  { id: 'divider', name: 'Divider', words: 'divider line rule разделител линия черта', run: (c) => c.setHorizontalRule(), insert: true },
  { id: 'image', name: 'Image', words: 'image picture photo снимка картинка изображение', insert: true, ask: 'image' },
  { id: 'link', name: 'Link To Page', words: 'link page mention връзка страница линк', insert: true, run: (c) => c.insertContent('[[') },
  { id: 'subpage', name: 'Page Inside', words: 'page subpage new страница нова подстраница', insert: true, ask: 'page', icon: 'page' },
  { id: 'list', name: 'List With Columns', words: 'database table columns notion list база таблица списък колони', insert: true, ask: 'table', icon: 'table' },
  { id: 'board', name: 'Board', words: 'board kanban columns дъска канбан', insert: true, ask: 'board', icon: 'board' },
];
export const findBlocks = (q) => { const ws = q.toLowerCase().split(/\s+/).filter(Boolean); return BLOCKS.filter((b) => ws.every((w) => `${b.name.toLowerCase()} ${b.words}`.split(' ').some((x) => x.startsWith(w)))); };

/** The popup under the cursor used by "/" and "[[". */
function picker(label, row) {
  let box, props, at = 0;
  const draw = () => {
    box.hidden = !props.items.length;
    box.replaceChildren(...props.items.map((it, i) => el('button.menu-item', { type: 'button', role: 'option', tabIndex: -1, 'aria-selected': String(i === at), onpointerdown: (e) => { e.preventDefault(); props.command(it); }, onpointermove: () => { if (at !== i) { at = i; mark(); } } }, ...row(it))));
    const r = props.clientRect?.(); if (r) place(box, r);
  };
  const mark = () => [...box.children].forEach((b, i) => { b.setAttribute('aria-selected', String(i === at)); if (i === at) b.scrollIntoView({ block: 'nearest' }); });
  return () => ({
    onStart(p) { props = p; at = 0; box = el('div.menu.pick', { role: 'listbox', 'aria-label': label }); document.body.append(box); draw(); },
    onUpdate(p) { props = p; at = Math.min(at, Math.max(0, p.items.length - 1)); if (box) draw(); },
    onKeyDown({ event: e }) {
      const n = props.items.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { if (n) at = (at + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; mark(); return true; }
      if ((e.key === 'Enter' || e.key === 'Tab') && n) { props.command(props.items[at]); return true; }
      return false; // Escape closes it: the plugin does that
    },
    onExit() { box?.remove(); box = null; },
  });
}

/**
 * @param o.body      Markdown
 * @param o.path      the page's file, for pictures
 * @param o.assets    from assets.js
 * @param o.onBody    called with new Markdown after the person changed something
 * @param o.hold      the store's list of open fields
 * @param o.append    (src) => void: a picture that was saved after this editor closed
 * @param o.pages     (query) => [{id,title,kind}] for "[["
 * @param o.newPage   ({title, kind, view}) => page, made inside this one
 * @param o.open      (href) => void
 * @param o.ask       () => (button) => void, or a false value when Claude is not available
 * Returns null when this text cannot be edited here without losing something; the caller then uses plain text.
 */
export function openEditor(host, o) {
  if (!survives(o.body)) return null;
  let parts = cut(o.body), was, editor, tools = null, grid = null, quiet = false;

  const suggest = (name, char, more) => Extension.create({ name, addProseMirrorPlugins() { return [Suggestion({ editor: this.editor, pluginKey: new PluginKey(name), char, allow: ({ editor: e, state, range }) => !e.isActive('codeBlock') && !e.isActive('code') && !/\]\]|.{60}/.test(state.doc.textBetween(range.from, range.to)), ...more })]; } });
  const slash = suggest('slash', '/', {
    items: ({ query }) => findBlocks(query),
    command: ({ editor: e, range, props: b }) => { exec(b, e.chain().focus().deleteRange(range)); },
    render: picker('Blocks', (b) => [icon(b.icon || b.id), el('span', {}, b.name)]),
  });
  const mention = suggest('mention', '[[', {
    allowSpaces: true, allowedPrefixes: null,
    items: ({ query }) => { const q = query.replace(/\]*$/, '').trim(), found = o.pages(q); return q && !found.some((p) => p.title.toLowerCase() === q.toLowerCase()) ? [...found, { make: q }] : found; },
    command: ({ editor: e, range, props: p }) => { const page = p.make ? o.newPage({ title: p.make }) : p; e.chain().focus().insertContentAt(range, [linkTo(page), { type: 'text', text: ' ' }]).run(); },
    render: picker('Pages', (p) => [icon(p.make ? 'plus' : p.kind === 'list' ? 'table' : p.kind), el('span', { lang: langOf(p.title || p.make) }, p.make ? `New page “${p.make}”` : p.title || 'Untitled')]),
  });

  function exec(b, chain = editor.chain().focus()) {
    if (b.run) { b.run(chain).run(); return; }
    chain.run();
    if (b.ask === 'image') pickImage();
    else {
      const page = o.newPage(b.ask === 'page' ? { title: '' } : { title: '', kind: 'list', view: b.ask });
      editor.chain().focus().insertContent([linkTo(page), { type: 'text', text: ' ' }]).run();
      flush(); o.open(`ledge:${page.id}`);
    }
  }
  const linkTo = (p) => ({ type: 'text', text: p.title || 'Untitled', marks: [{ type: 'link', attrs: { href: `ledge:${p.id}` } }] });

  function pickImage() {
    const input = el('input', { type: 'file', accept: 'image/*', multiple: true, onchange: () => addImages([...input.files]) });
    input.click();
  }
  async function addImages(files, pos) {
    for (const f of files) {
      try {
        const src = await o.assets.save(f, f.name === 'image.png' ? `image-${new Date().toISOString().slice(0, 10)}.png` : f.name);
        if (editor.isDestroyed) { o.append(src); continue; }
        const node = { type: 'image', attrs: { src, alt: null, title: null } };
        if (pos === undefined) editor.chain().focus().insertContent(node).run(); else editor.chain().focus().insertContentAt(Math.min(pos, editor.state.doc.content.size), node).run();
      } catch (e) { o.fail(`The picture could not be saved: ${e.message}`); }
    }
  }

  const Picture = Image.extend({
    addNodeView: () => ({ node }) => {
      const box = el('span.pic', { contentEditable: 'false' });
      const show = async (n) => {
        const { src, alt } = n.attrs, url = await o.assets.show(src, o.path);
        const far = /^https?:/i.test(src || '');
        box.replaceChildren(url ? el('img', { src: url, alt: alt || '', title: n.attrs.title || '', draggable: false }) : el('span.pic-none', { title: src }, icon('image'), el('span', {}, alt || (far ? 'Picture on the web' : 'Picture not found')), far && el('button.k-link', { type: 'button', onclick: () => o.open(src) }, 'Open')));
      };
      show(node);
      return { dom: box, update: (n) => { if (n.type !== node.type) return false; if (n.attrs.src !== node.attrs.src || n.attrs.alt !== node.attrs.alt) show(n); node = n; return true; }, ignoreMutation: () => true };
    },
  }).configure({ inline: true, allowBase64: true });

  const doc = toDoc(o.body);
  editor = new Editor({
    element: host, content: doc, injectCSS: false,
    extensions: [
      StarterKit.configure({ hardBreak: false, code: false, link: false, underline: false, dropcursor: { color: false, class: 'drop-line', width: 3 } }),
      Break, Code.extend({ excludes: '' }), PageLink, raw('rawBlock', false, o.hold), raw('rawInline', true, o.hold),
      TaskList, TaskItem.configure({ nested: true, a11y: { checkboxLabel: (n) => `Done: ${n.textContent || 'empty task'}` } }),
      Table.configure({ resizable: false }), TableRow, TableCell.extend({ content: 'paragraph' }), TableHeader.extend({ content: 'paragraph' }),
      Picture, Placeholder.configure({ placeholder: ({ node }) => (node.type.name === 'heading' ? 'Heading' : node.type.name === 'paragraph' ? 'Write, or type / for blocks and [[ for pages' : '') }),
      slash, mention,
      Extension.create({ name: 'keys', addKeyboardShortcuts: () => ({ 'Alt-ArrowUp': () => editor.commands.command(moveBlock(-1)), 'Alt-ArrowDown': () => editor.commands.command(moveBlock(1)), 'Mod-Shift-k': () => { editLink(); return true; }, 'Mod-k': () => false }) }),
    ],
    editorProps: {
      attributes: { class: 'prose k-text', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Page text', spellcheck: 'true', ...(langOf(o.body) && { lang: 'bg' }) },
      handlePaste: (_, e) => { const files = pictures(e.clipboardData); const t = e.clipboardData.getData('text/plain'), html = e.clipboardData.types.includes('text/html');
        if (files.length && !(html && t.trim())) { addImages(files); return true; }
        if (html || editor.isActive('codeBlock') || editor.isActive('table') || !looksMarkdown(t)) return false;
        const { from, to } = editor.state.selection; editor.chain().insertContentAt({ from, to }, toDoc(t.trim()).content).run(); return true; },
      handleDrop: (view, e, _s, moved) => { const files = !moved && pictures(e.dataTransfer); if (!files?.length) return false; e.preventDefault(); addImages(files, view.posAtCoords({ left: e.clientX, top: e.clientY })?.pos); return true; },
      transformPastedHTML: flatCells,
      handleClick: (view, _pos, e) => { const a = e.target.closest?.('a[data-href]'); if (!a || !view.state.selection.empty || e.shiftKey) return false; e.preventDefault(); flush(); o.open(a.dataset.href); return true; },
      handleDoubleClickOn: (_v, _p, node, pos) => { if (!/^raw/.test(node.type.name)) return false; editRaw(editor, pos, node, o.hold); return true; },
    },
    onUpdate: () => { if (!quiet) changed(); },
    onSelectionUpdate: () => bars(), onFocus: () => bars(), onBlur: () => setTimeout(bars, 80),
  });
  host.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); });
  host.addEventListener('auxclick', (e) => { if (e.target.closest('a')) e.preventDefault(); });

  // The schema must hold everything the text said; if it dropped something, this page is not for this editor.
  if (!filled()) { editor.destroy(); host.replaceChildren(); return null; }

  /** Remembers which block came from which part of the text. False when the editor shows something else than the text says. */
  function filled() {
    const nodes = nodesOf(parts), all = editor.state.doc.content.content;
    was = all.slice(0, nodes.length);
    return gist(all.map((n) => n.toJSON())) === gist(nodes);
  }
  // The same block is the same object in the editor until it is edited, so untouched ones keep their very text.
  const markdown = () => weave(parts, editor.state.doc.content.content, { was, key: (n) => n, json: (n) => n.toJSON(), same: (a, b) => a.eq(b) });
  const send = () => o.onBody(markdown());
  const later = debounce(send, 250);
  function changed() { o.onTyping?.(); later(); bars(); }
  const flush = () => later.now();

  // ---------- floating bars ----------

  function bars() {
    if (editor.isDestroyed) return;
    const { state, view } = editor, { selection: s } = state;
    const show = s instanceof TextSelection && !s.empty && !editor.isActive('codeBlock') && (view.hasFocus() || tools?.contains(document.activeElement));
    if (!show) { tools?.remove(); tools = null; } else {
      if (!tools) document.body.append(tools = toolbar());
      for (const b of tools.querySelectorAll('[data-mark]')) b.setAttribute('aria-pressed', String(editor.isActive(b.dataset.mark)));
      const a = view.coordsAtPos(s.from), z = view.coordsAtPos(s.to), h = tools.offsetHeight;
      const top = a.top - h - 8 > 50 ? a.top - h - 8 : z.bottom + 8;
      tools.style.top = `${Math.max(8, Math.min(top, innerHeight - h - 8))}px`;
      tools.style.left = `${Math.max(8, Math.min(a.left, innerWidth - tools.offsetWidth - 8))}px`;
    }
    const inTable = view.hasFocus() && editor.isActive('table') && s.empty;
    if (!inTable) { if (!grid?.contains(document.activeElement)) { grid?.remove(); grid = null; } } else {
      const t = view.domAtPos(s.from).node, table = (t.nodeType === 1 ? t : t.parentElement).closest('table');
      if (!table) return;
      if (!grid) host.append(grid = el('div.grid-bar', {}, el('button.k-link', { type: 'button', onpointerdown: (e) => e.preventDefault(), onclick: (e) => tableMenu(e.currentTarget) }, 'Rows And Columns')));
      const r = table.getBoundingClientRect(), p = host.getBoundingClientRect();
      grid.style.top = `${r.top - p.top - 27}px`; grid.style.left = `${r.left - p.left}px`;
    }
  }
  const tableMenu = (b) => menu(b, [
    { label: 'Row Below', ic: 'plus', run: () => editor.chain().focus().addRowAfter().run() }, { label: 'Column Right', ic: 'plus', run: () => editor.chain().focus().addColumnAfter().run() }, { label: 'Column Left', ic: 'plus', run: () => editor.chain().focus().addColumnBefore().run() }, '-',
    { label: 'Delete Row', ic: 'trash', run: () => editor.chain().focus().deleteRow().run() }, { label: 'Delete Column', ic: 'trash', run: () => editor.chain().focus().deleteColumn().run() }, { label: 'Delete Table', ic: 'trash', danger: true, run: () => editor.chain().focus().deleteTable().run() },
  ]);
  function toolbar() {
    const mark = (name, ic, label) => iconBtn(ic, label, () => { editor.chain().focus().toggleMark(name).run(); }, { 'data-mark': name });
    const bar = el('div.sel-bar', { role: 'toolbar', 'aria-label': 'Formatting', onpointerdown: (e) => e.preventDefault() },
      el('button.k-link.turn', { type: 'button', 'aria-haspopup': 'menu', onclick: (e) => menu(e.currentTarget, BLOCKS.filter((b) => !b.insert).map((b) => ({ label: b.name, ic: b.id, run: () => exec(b) }))) }, 'Turn Into'),
      mark('bold', 'bold', 'Bold'), mark('italic', 'italic', 'Italic'), mark('strike', 'strike', 'Strikethrough'), mark('code', 'code', 'Code'),
      iconBtn('link', 'Link', editLink, { 'data-mark': 'link' }),
      o.ask() && el('button.k-link', { type: 'button', 'aria-haspopup': 'menu', onclick: (e) => o.ask()(e.currentTarget) }, 'Ask Claude'));
    bar.onkeydown = (e) => { const all = [...bar.querySelectorAll('button')], i = all.indexOf(document.activeElement), d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) all[(i + d + all.length) % all.length].focus(); if (e.key === 'Escape') editor.commands.focus(); };
    return bar;
  }
  async function editLink() {
    const old = editor.getAttributes('link').href || '';
    const { from, to } = editor.state.selection;
    if (from === to && !old) return;
    const input = el('input.ct-input.k-input', { value: old, placeholder: 'https://', spellcheck: false });
    const form = el('form', { method: 'dialog', onsubmit: (e) => { e.preventDefault(); box.close('save'); } }, el('label.ct-field', {}, 'Address', input), el('div.dialog-end', {}, old && btn('Remove Link', () => box.close('remove')), old && btn('Open', () => { box.close(); o.open(old); }), btn('Cancel', () => box.close()), el('button.ct-btn.ct-btn--outline.k-sm', { type: 'submit' }, 'Save')));
    const box = dialog('.small', 'Link', form); input.select();
    const how = await box.wait, v = input.value.trim();
    const c = editor.chain().focus().setTextSelection({ from, to });
    if (how === 'remove' || (how === 'save' && !v)) c.extendMarkRange('link').unsetLink().run();
    else if (how === 'save') c.extendMarkRange('link').setLink({ href: /^[a-z][a-z0-9+.-]*:|^[./#]/i.test(v) ? v : `https://${v}` }).run();
    else c.run();
  }
  const scroller = host.closest('.view'); scroller?.addEventListener('scroll', bars, { passive: true });

  return {
    editor, flush, addImages,
    /** At once, so that the next key typed already lands here. */
    focus: (where = 'end') => { editor.commands.setTextSelection(where === 'start' ? 1 : editor.state.doc.content.size); editor.view.focus(); },
    /** The text changed somewhere else. Only the part that differs is replaced, outside the undo history: undo stays with what the person did here. False when this editor cannot show it. */
    setBody(md) {
      later.drop(); if (!survives(md)) return false;
      const next = cut(md), { doc: old, schema } = editor.state, nodes = some(nodesOf(next)).map((n) => schema.nodeFromJSON(n));
      if (old.childCount === was.length + 1 && !old.lastChild.childCount && nodes[nodes.length - 1].type.name !== 'paragraph') nodes.push(old.lastChild); // the empty line the editor keeps at the end
      const to = schema.topNodeType.create(null, nodes), from = old.content.findDiffStart(to.content);
      if (from !== null) {
        let { a, b } = old.content.findDiffEnd(to.content);
        const over = from - Math.min(a, b); if (over > 0) { a += over; b += over; }
        let tr = editor.state.tr.replace(from, a, to.slice(from, b));
        if (!tr.doc.eq(to)) tr = editor.state.tr.replaceWith(0, old.content.size, to.content);
        quiet = true; editor.view.dispatch(tr.setMeta('addToHistory', false).setMeta('preventAutolink', true)); quiet = false;
      }
      parts = next;
      return filled();
    },
    /** What is selected, as Markdown, or the whole page. */
    selected() { const { from, to, empty } = editor.state.selection; return empty ? '' : toMd({ content: wrap(editor.state.doc.slice(from, to).content.toJSON() || []) }); },
    /** Puts Markdown in: where = 'replace' (selection, or everything when all), 'after' the selection, or 'end'. */
    insert(md, where, { from, to } = editor.state.selection) {
      const nodes = toDoc(md).content, size = editor.state.doc.content.size;
      const inline = nodes.length === 1 && nodes[0].type === 'paragraph' ? nodes[0].content || [] : null;
      if (where === 'all') return editor.chain().focus().insertContentAt({ from: 0, to: size }, nodes).run();
      if (where === 'replace') return editor.chain().focus().insertContentAt({ from, to }, inline ?? nodes).run();
      const $to = editor.state.doc.resolve(where === 'end' ? size : Math.min(to, size));
      return editor.chain().focus().insertContentAt($to.depth ? $to.after(1) : $to.pos, nodes).run();
    },
    destroy() { flush(); scroller?.removeEventListener('scroll', bars); tools?.remove(); grid?.remove(); tools = grid = null; editor.destroy(); },
  };
}

const some = (nodes) => (nodes.length ? nodes : [{ type: 'paragraph' }]);
const wrap = (nodes) => (nodes[0] && !/^(text|image|hardBreak|rawInline)$/.test(nodes[0].type) ? nodes : [{ type: 'paragraph', content: nodes }]);
/** Plain text copied from a Markdown file or a chat: several lines, at least one with a Markdown start, or a fence. */
const looksMarkdown = (t) => /\n/.test(t.trim()) && /^(?:#{1,6} \S|[-*+] \S|\d+[.)] \S|> \S|```|\|.+\|\s*$)/m.test(t);
const pictures = (dt) => [...(dt?.files || [])].filter((f) => f.type.startsWith('image/'));

/** Markdown cells hold one line, so blocks inside pasted cells become lines. The parsed copy is inert: nothing in it runs or loads. */
function flatCells(html) {
  if (!/<t[dh][\s>]/i.test(html)) return html;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  for (const c of doc.querySelectorAll('td,th')) for (const b of c.querySelectorAll('p,div,li,ul,ol,h1,h2,h3,h4,h5,h6,blockquote,pre')) { if (b.nextSibling || b.parentElement !== c) b.after(doc.createElement('br')); b.replaceWith(...b.childNodes); }
  return doc.body.innerHTML;
}

// ---------- the same document, only to look at (answers from Claude) ----------

const VIEW = { paragraph: 'p', bulletList: 'ul', orderedList: 'ol', taskList: 'ul', listItem: 'li', taskItem: 'li', blockquote: 'blockquote', table: 'table', tableRow: 'tr', tableHeader: 'th', tableCell: 'td', horizontalRule: 'hr', hardBreak: 'br' };
const MARK = { bold: 'strong', italic: 'em', strike: 's', code: 'code' };
/** Builds elements from Markdown. Text is always text. */
export function render(md, open) {
  const one = (n) => {
    if (n.type === 'text') return (n.marks || []).reduceRight((kid, m) => (m.type === 'link' ? el('a', { href: SAFE.test(m.attrs.href) ? m.attrs.href : null, onclick: (e) => { e.preventDefault(); open?.(m.attrs.href); } }, kid) : el(MARK[m.type], {}, kid)), document.createTextNode(n.text));
    const kids = (n.content || []).map(one);
    if (n.type === 'heading') return el(`h${Math.min(6, n.attrs.level)}`, {}, kids);
    if (n.type === 'codeBlock') return el('pre', {}, el('code', {}, kids));
    if (/^raw/.test(n.type)) return el('code', {}, n.attrs.raw);
    if (n.type === 'image') return document.createTextNode(n.attrs.alt || '');
    return el(VIEW[n.type] || 'div', {}, n.type === 'taskItem' && (n.attrs.checked ? '☑ ' : '☐ '), kids);
  };
  return el('div.prose.k-text', { lang: langOf(md) }, toDoc(md).content.map(one));
}
