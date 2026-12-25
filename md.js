// Markdown to the editor's document and back. Pure: no DOM, no editor. Built on marked's tokens instead of the editor's own
// Markdown extension, so that what the editor cannot show is kept word for word as a "raw" piece, and every line written is read back and compared.
import { Marked } from './lib/marked.js';

const MATHS = /\\[A-Za-z\\,;:!]|[_^{}*]/;
/** Formulas are kept word for word: Markdown would eat their backslashes and underscores. */
const inlineMath = {
  name: 'rawInline', level: 'inline',
  start: (s) => { const i = s.search(/\$|\\\(|\\\[/); return i < 0 ? undefined : i; },
  tokenizer(s) {
    const m = /^\$\$[^$\n]+?\$\$/.exec(s) || /^\$(?=\S)(?:\\.|[^$\\\n])*?\S?\$(?!\d)/.exec(s) || /^\\\([^\n]+?\\\)/.exec(s) || /^\\\[[^\n]+?\\\]/.exec(s);
    const inside = m?.[0].replace(/^(?:\$+|\\[([])|(?:\$+|\\[)\]])$/g, '');
    if (m && MATHS.test(inside) && !(m[0][0] === '$' && /\s$/.test(inside))) return { type: 'rawInline', raw: m[0] };
  },
};
const blockMath = {
  name: 'rawBlock', level: 'block',
  start: (s) => { const i = s.search(/^ {0,3}(?:\$\$|\\\[)/m); return i < 0 ? undefined : i; },
  tokenizer(s) {
    const m = /^ {0,3}\$\$(?:(?!\$\$)[\s\S])+?\$\$[ \t]*(?:\n+|$)/.exec(s) || /^ {0,3}\\\[(?:(?!\\\])[\s\S])+?\\\][ \t]*(?:\n+|$)/.exec(s);
    if (m && !/\n[ \t]*\n/.test(m[0].trim())) return { type: 'rawBlock', raw: m[0] };
  },
};
const FOOT = /^ {0,3}\[\^[^\]\s]+\]:/, NEW_BLOCK = /^ {0,3}(?:#{1,6}\s|[-+*]\s|\d{1,9}[.)]\s|>|`{3}|~{3}|\[\^[^\]\s]+\]:|(?:[-*_][ \t]*){3,}$)/;
/** Footnotes: marked does not know them. The whole note, with the indented paragraphs that belong to it, is one raw piece. */
const footnote = {
  name: 'rawBlock', level: 'block',
  start: (s) => { const i = s.search(/^ {0,3}\[\^[^\]\s]+\]:/m); return i < 0 ? undefined : i; },
  tokenizer(s) {
    if (!FOOT.test(s)) return;
    const lines = s.split('\n'); let end = 1, blank = false;
    for (let i = 1; i < lines.length; i++) {
      if (!lines[i].trim()) { blank = true; continue; }
      if (blank ? !/^(?: {4}|\t)/.test(lines[i]) : NEW_BLOCK.test(lines[i])) break;
      blank = false; end = i + 1;
    }
    return { type: 'rawBlock', raw: lines.slice(0, end).join('\n') + (end < lines.length ? '\n' : '') };
  },
};
const footnoteMark = { name: 'rawInline', level: 'inline', start: (s) => { const i = s.indexOf('[^'); return i < 0 ? undefined : i; }, tokenizer(s) { const m = /^\[\^[^\]\s]+\](?!\()/.exec(s); if (m) return { type: 'rawInline', raw: m[0] }; } };
const marked = new Marked({ gfm: true, extensions: [inlineMath, footnoteMark, blockMath, footnote] });
const TAB = '\uE009';

/** marked's tokens with three of its habits corrected: tabs become spaces in lists, code included; the wrong "[ ]" can go; and "- " with nothing after it is text to it. */
const lex = (md) => tokensOf(prepare(md));
function tokensOf(src) {
  const lexer = new marked.Lexer(marked.defaults), r = lexer.tokenizer.rules;
  lexer.tokenizer.rules = { ...r, other: { ...r.other, listIsTask: /(?!)/ } };
  const tokens = lexer.lex(src);
  walk(tokens, src.includes(TAB));
  return tokens;
}
const EMPTY_ITEM = /^((?:[ \t]|>|[-*+][ \t]+|\d{1,9}[.)][ \t]+)*(?:[-*+]|\d{1,9}[.)]))[ \t]+$/;
/** The same text for marked, line for line: a tab in fenced code is hidden, an empty list item loses the space after its marker. */
function prepare(md) {
  let fence = null;
  return md.split('\n').map((l) => {
    const m = /^((?:[ >]|[-*+][ \t]|\d{1,9}[.)][ \t])*)(`{3,}|~{3,})(.*)$/.exec(l);
    if (!fence) { if (m && !(m[2][0] === '`' && m[3].includes('`'))) fence = m[2]; return l.length < 80 && /[ \t]$/.test(l) ? l.replace(EMPTY_ITEM, '$1') : l; }
    if (m && m[2][0] === fence[0] && m[2].length >= fence.length && !m[3].trim()) { fence = null; return l; }
    return l.replace(/\t/g, TAB);
  }).join('\n');
}
function walk(tokens, tabs) {
  for (const t of tokens) {
    if (tabs) for (const k of ['raw', 'text', 'lang']) if (typeof t[k] === 'string') t[k] = t[k].replaceAll(TAB, '\t');
    if (t.tokens) walk(t.tokens, tabs);
    if (t.type === 'table') for (const c of [t.header, ...t.rows].flat()) walk(c.tokens, tabs);
    if (t.type !== 'list') continue;
    walk(t.items, tabs);
    for (const it of t.items) {
      const m = /^\[([ xX])\](?=\s|$)/.exec(it.text), first = it.tokens[0];
      const head = first && /^(text|paragraph)$/.test(first.type) ? first.tokens?.[0] : null;
      it.task = m && head?.type === 'text' && head.text.startsWith(m[0]) ? { checked: m[1] !== ' ' } : null;
      if (it.task) head.text = head.text.slice(3).replace(/^[ \t]+/, '');
    }
  }
}

// ---------- Markdown to document ----------

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0', copy: '©', reg: '®', trade: '™', hellip: '…', mdash: '—', ndash: '–', laquo: '«', raquo: '»', ldquo: '“', rdquo: '”', bdquo: '„', lsquo: '‘', rsquo: '’', middot: '·', bull: '•', times: '×', deg: '°', euro: '€', rarr: '→', larr: '←' };
const decode = (s) => s.replace(/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|(\w+));/g, (all, d, h, n) => {
  if (n) return NAMED[n] ?? all;
  const c = d ? +d : parseInt(h, 16);
  return c > 0 && c < 0x110000 && !(c >= 0xd800 && c < 0xe000) ? String.fromCodePoint(c) : all;
});
const TAGS = { strong: 'bold', b: 'bold', em: 'italic', i: 'italic', del: 'strike', s: 'strike' };

const text = (t, marks) => ({ type: 'text', text: t, ...(marks.length && { marks }) });
const add = (marks, m) => (marks.some((x) => x.type === m.type) ? marks : [...marks, m]);
const rawInline = (raw) => ({ type: 'rawInline', attrs: { raw } });
const rawBlock = (raw) => ({ type: 'rawBlock', attrs: { raw: raw.replace(/\s+$/, '') } });

/** marked's inline tokens to editor nodes. An unknown token becomes a raw piece, never nothing. */
function inline(tokens, marks = []) {
  const out = [];
  let html = []; // marks opened by simple tags such as <strong>
  const all = () => html.reduce((ms, t) => add(ms, { type: TAGS[t] }), marks);
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    switch (t.type) {
      case 'text':
        if (t.tokens) { out.push(...inline(t.tokens, all())); break; }
        for (const part of t.text.split(/(&[A-Za-z]\w*;)/)) { // an entity we have no letter for stays as written
          if (/^&\w+;$/.test(part) && decode(part) === part) out.push(rawInline(part)); else pushText(out, decode(part), all());
        }
        break;
      case 'escape': pushText(out, t.raw.slice(1), all()); break;
      case 'strong': out.push(...inline(t.tokens, add(all(), { type: 'bold' }))); break;
      case 'em': out.push(...inline(t.tokens, add(all(), { type: 'italic' }))); break;
      case 'del': out.push(...inline(t.tokens, add(all(), { type: 'strike' }))); break;
      case 'codespan': out.push(text(t.text, add(all(), { type: 'code' }))); break;
      case 'br': out.push({ type: 'hardBreak' }); break;
      case 'link': {
        const written = /\]\([\s\S]*\)$/.test(t.raw), auto = !t.raw.startsWith('[');
        // Points to a definition elsewhere in the file, or marked would drop a backslash inside its code.
        if ((!written && !auto) || /`[^`]*\\[[\]]/.test(t.raw)) { out.push(rawInline(t.raw)); break; }
        const kids = auto ? [text(decode(t.text), [])] : inline(t.tokens);
        if (!kids.length) { out.push(rawInline(t.raw)); break; }
        const link = { type: 'link', attrs: { href: decode(t.href), title: t.title ? decode(t.title) : null } };
        for (const k of kids) out.push(k.type === 'rawInline' ? k : { ...k, marks: [link, ...all().filter((m) => !k.marks?.some((x) => x.type === m.type)), ...(k.marks || [])] });
        break;
      }
      case 'image':
        if (!/\]\([\s\S]*\)$/.test(t.raw)) { out.push(rawInline(t.raw)); break; }
        out.push({ type: 'image', attrs: { src: decode(t.href), alt: decode(t.text) || null, title: t.title ? decode(t.title) : null }, ...(all().length && { marks: all() }) });
        break;
      case 'html': {
        const m = /^<(\/?)(\w+)\s*(\/?)>$/.exec(t.raw), name = m?.[2].toLowerCase();
        if (name === 'br') { out.push({ type: 'hardBreak' }); break; }
        if (m && name in TAGS && !m[3]) {
          if (!m[1] && tokens.slice(i + 1).some((x) => x.type === 'html' && x.raw.toLowerCase() === `</${name}>`)) { html.push(name); break; }
          if (m[1] && html.includes(name)) { html.splice(html.lastIndexOf(name), 1); break; }
        }
        out.push(rawInline(t.raw)); break;
      }
      default: out.push(rawInline(t.raw));
    }
  }
  return merge(out);
}
/** A line break in the source is a break in the editor too, and is written back as the same plain line break. */
function pushText(out, s, marks) {
  s.split('\n').forEach((part, i) => {
    if (i) { out.push({ type: 'hardBreak', attrs: { soft: true } }); part = part.replace(/^[ \t]+/, ''); }
    if (part) out.push(text(part, marks));
  });
}
function merge(nodes) {
  const out = [];
  for (const n of nodes) {
    const last = out[out.length - 1];
    if (n.type === 'text' && last?.type === 'text' && same(last.marks, n.marks)) out[out.length - 1] = { ...last, text: last.text + n.text };
    else out.push(n);
  }
  return out;
}
const same = (a, b) => JSON.stringify(a ?? []) === JSON.stringify(b ?? []);

const para = (content) => ({ type: 'paragraph', ...(content.length && { content }) });
const cell = (type, c, align) => ({ type, ...(align && { attrs: { align } }), content: [para(inline(c.tokens))] });

const BLOCKS = {
  heading: (t) => ({ type: 'heading', attrs: { level: t.depth }, ...(t.tokens.length && { content: inline(t.tokens) }) }),
  paragraph: (t) => para(inline(t.tokens)),
  text: (t) => para(inline(t.tokens ?? [t])),
  code: (t) => ({ type: 'codeBlock', attrs: { language: t.lang ? decode(t.lang) : null }, ...(t.text && { content: [text(t.text, [])] }) }),
  hr: () => ({ type: 'horizontalRule' }),
  blockquote: (t) => ({ type: 'blockquote', content: some(blocks(t.tokens)) }),
  table: (t) => ({ type: 'table', content: [
    { type: 'tableRow', content: t.header.map((c, i) => cell('tableHeader', c, t.align[i])) },
    ...t.rows.map((r) => ({ type: 'tableRow', content: r.map((c, i) => cell('tableCell', c, t.align[i])) }))] }),
  list(t) {
    const out = [];
    t.items.forEach((item, i) => {
      const { task } = item;
      if (task && t.ordered) { out.push(null); return; }
      const type = task ? 'taskList' : t.ordered ? 'orderedList' : 'bulletList';
      let list = out[out.length - 1];
      if (list?.type !== type) out.push(list = { type, ...(t.ordered && { attrs: { start: (t.start === '' ? 1 : +t.start) + i } }), content: [] });
      const kids = blocks(item.tokens);
      if (kids[0]?.type !== 'paragraph') kids.unshift(para([]));
      list.content.push({ type: task ? 'taskItem' : 'listItem', ...(task && { attrs: task }), content: kids });
    });
    return out.includes(null) ? rawBlock(t.raw) : out;
  },
};
const some = (a) => (a.length ? a : [para([])]);

const blocks = (tokens) => tokens.filter((t) => t.type !== 'space').flatMap(made);
const made = (t) => [BLOCKS[t.type]?.(t) ?? rawBlock(t.raw)].flat();

/**
 * A text cut into its top blocks. raw is the exact text of a block, gap the exact line breaks after it, nodes what the editor shows for it.
 * @returns {{raw: string, gap: string, nodes: object[]}[]}
 */
export function cut(md) {
  const src = prepare(md), tokens = tokensOf(src), out = [];
  if (tokens.map((t) => t.raw).join('').length !== src.length) return [{ raw: md, gap: '', nodes: blocks(tokens) }]; // cannot happen as far as we know; then the page is one block
  const a = src.split('\n'), b = md.split('\n');
  let line = 0, col = 0, at = 0; // where we are in src, and the same place in md: only line ends differ
  const to = (n) => { for (; n > 0;) { const left = a[line].length - col; if (n <= left) { col += n; n = 0; } else { n -= left + 1; line++; col = 0; } } return start[line] + (col === a[line].length ? b[line].length : col); };
  const start = []; b.reduce((n, l, i) => { start[i] = n; return n + l.length + 1; }, 0);
  for (const t of tokens) {
    const from = at, text = md.slice(from, at = to(t.raw.length));
    if (t.type === 'space') { if (out.length) out[out.length - 1].gap += text; continue; }
    const raw = text.replace(/\n+$/, '');
    out.push({ raw, gap: text.slice(raw.length), nodes: made(t) });
  }
  return out;
}
/** Each extra blank line between blocks is an empty paragraph. */
const blanks = (gap) => Math.max(0, gap.split('\n').length - 3);
/** The top blocks an editor filled with these parts starts with. */
export const nodesOf = (parts) => parts.flatMap((p, j) => [...p.nodes, ...Array.from({ length: j < parts.length - 1 ? blanks(p.gap) : 0 }, () => para([]))]);

/** @returns editor document as JSON */
export const toDoc = (md) => ({ type: 'doc', content: some(nodesOf(cut(md))) });

// ---------- document to Markdown ----------

const ORDER = ['link', 'strike', 'bold', 'italic', 'code'];
const FENCE = { bold: '**', italic: '*', strike: '~~' }, HTML = { bold: 'strong', italic: 'em', strike: 'del' };
const longest = (s, c) => Math.max(0, ...(s.match(new RegExp(`${c}+`, 'g')) || []).map((x) => x.length));

/** Escapes around [[links]] and the [!name] of a callout, which other programs would no longer know with a backslash inside. */
const around = (s, f) => s.split(/(!?\[\[[^[\]\n]+\]\]|^\[![\w-]+\][-+]?)/).map((t, i) => (i % 2 ? t : f(t))).join('');
const escapes = [
  (s) => s,                                                           // most text needs nothing
  (s) => around(s, (t) => t.replace(/\\(?=[!-/:-@[-`{-~])|[*_`[\]<~]|&(?=#?\w+;)/g, '\\$&')),
  (s) => around(s, (t) => t.replace(/\\(?=[!-/:-@[-`{-~])|[*_`[\]<>~#|$(){}+\-.!:@/]|&(?=#?\w+;)/g, '\\$&')),
  (s) => s.replace(/[!-/:-@[-`{-~]|(?<=w)w(?=w)/g, (c) => `&#${c.charCodeAt(0)};`), // rare: a character reference can never mean anything else
];
const LINE = /^([ \t]*)(#{1,6}(?=\s|$)|[-+*](?=\s|$)|>|=+[ \t]*$|-{2,}[ \t]*$|(?:[-*_][ \t]*){3,}$|~{3,}|`{3,}(?=[^`]*$)|\||\[(?!\^)(?=[^[\]]*\]:))/;
/** Marks at the start of a line that would turn the paragraph into something else. */
const guard = (s) => s.split('\n').map((l) => l.replace(/^[ \t]+/, '').replace(LINE, '$1\\$2').replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2')).join('\n');

function href(u) { return /[\s()<>]/.test(u) || !u ? `<${u.replace(/[<>\n]/g, encodeURIComponent)}>` : u.replace(/\\(?=[!-/:-@[-`{-~])/g, '\\\\'); }
const title = (t) => (t ? ` "${t.replace(/["\\]/g, '\\$&').replace(/\s*\n\s*/g, ' ')}"` : '');

function code(s) { const f = '`'.repeat(longest(s, '`') + 1), pad = /^`|`$|^ .* $/.test(s) ? ' ' : ''; return f + pad + s.replace(/\n/g, ' ') + pad + f; }

function runs(nodes, how, depth = 0) {
  if (depth === ORDER.length) return nodes.map((n) => leaf(n, how)).join('');
  const type = ORDER[depth];
  if (type === 'code') return nodes.map((n) => (n.marks?.some((m) => m.type === 'code') ? code(n.text ?? '') : leaf(n, how))).join('');
  let out = '';
  for (let i = 0; i < nodes.length;) {
    const m = nodes[i].marks?.find((x) => x.type === type);
    let j = i + 1;
    while (j < nodes.length && same(nodes[j].marks?.find((x) => x.type === type), m)) j++;
    const group = nodes.slice(i, j); i = j;
    const body = runs(group, how, depth + 1);
    if (!m) { out += body; continue; }
    if (type === 'link') {
      const { text: t, marks } = group[0];
      out += group.length === 1 && marks.length === 1 && !m.attrs.title && t === m.attrs.href && /^https?:\/\/[^\s<>\\]+$/i.test(t) ? `<${t}>` : `[${body}](${href(m.attrs.href)}${title(m.attrs.title)})`;
    } else if (how.html) out += `<${HTML[type]}>${body}</${HTML[type]}>`;
    else { // spaces and breaks at the edges go outside, or the mark would not close
      const [, a, b, c] = /^((?:\s|\\\n)*)([\s\S]*?)((?:\s|\\\n)*)$/.exec(body);
      out += b ? a + FENCE[type] + b + FENCE[type] + c : body;
    }
  }
  return out;
}
/** An address that Markdown turns into a link by itself is written as just the address. */
const unlink = (nodes) => merge(nodes.map((n) => (n.type === 'text' && n.marks?.some((m) => m.type === 'link' && !m.attrs.title && bare(n.text, m.attrs.href)) ? { ...n, marks: n.marks.filter((m) => m.type !== 'link') } : n)));
const bare = (t, h) => t === h ? /^https?:\/\/[^\s<>*()[\]|\\]*[\w/=#%-]$/i.test(t) : h === `mailto:${t}` || h === `http://${t}` && /^www\./.test(t);

function leaf(n, how) {
  if (n.type === 'text') return how.esc(n.text.replace(/\n/g, ' '));
  if (n.type === 'rawInline') return n.attrs.raw;
  if (n.type === 'hardBreak') return how.br ?? (n.attrs?.soft ? '\n' : '\\\n');
  if (n.type === 'image') return `![${(n.attrs.alt || '').replace(/[[\]\\]/g, '\\$&').replace(/\n/g, ' ')}](${href(n.attrs.src || '')}${title(n.attrs.title)})`;
  return '';
}

// Where a line of text is about to go, and how to read it back from there.
const PLACES = {
  paragraph: { read: (s) => only(lex(s), 'paragraph'), wrap: guard },
  heading: { read: (s) => { const t = lex(`# ${s}`); return only(t, 'heading'); }, wrap: (s) => s.replace(/(#+)$/, '\\$1'), br: '<br>' },
  item: { read: (s) => { const t = lex(`- ${s.replace(/\n/g, '\n  ')}`); const it = t.length === 1 && t[0].items?.length === 1 && t[0].items[0]; return it && !it.task && it.tokens.length === 1 ? it.tokens[0].tokens ?? null : null; }, wrap: (s) => guard(s).replace(/^\[(?=[ xX]\])/, '\\[') },
  cell: { read: (s) => { const t = lex(`| ${s} |\n| --- |`); return t.length === 1 && t[0].type === 'table' && t[0].header.length === 1 ? t[0].header[0].tokens : null; }, wrap: (s) => s.replace(/\\\||\|/g, '\\|'), br: '<br>' },
};
/** Ways to write one line, plainest first. html: <strong> where ** would not close; br: <br> where a line break would end the paragraph. */
const TRIES = [{ level: 0 }, { level: 1 }, { level: 0, br: '<br>' }, { level: 2 }, { level: 1, html: true }, { level: 1, br: '<br>' }, { level: 2, html: true, br: '<br>' }, { level: 3 }, { level: 3, html: true }, { level: 3, html: true, br: '<br>' }];
const only = (t, type) => (t.length === 1 && t[0].type === type ? t[0].tokens : null);
const SPECIAL = /[\\*_`[\]<>~&|#$!@=]|https?:|www\.|^\s|^[-+]|^\d+[.)]|\s$/i;

/** One line of rich text, in the plainest form that reads back as the same thing. */
function line(content, where) {
  const place = PLACES[where];
  const nodes = tidy(content || []);
  if (!nodes.length) return '';
  if (nodes.every((n) => n.type === 'text' && !n.marks?.length && !SPECIAL.test(n.text))) return nodes.map((n) => n.text).join('');
  const exact = flat(nodes, place.br), loose = flat(nodes, true);
  let out;
  for (const how of TRIES) {
    const body = runs(how.level < 2 ? unlink(nodes) : nodes, { ...how, esc: escapes[how.level], br: how.br ?? place.br }), want = how.br ? loose : exact;
    if (how.level === 0 && where === 'paragraph' && FOOT.test(body) && lex(body)[0]?.type === 'rawBlock') return body; // a footnote typed by hand
    const s = place.wrap(body).replace(/^\u00a0|\u00a0$/g, '&nbsp;'), back = place.read(s);
    if (back && flat(inline(back), how.br ?? place.br) === want) return s;
    if (how.level === 1) out ??= s;
  }
  return out; // a lone HTML tag reads back as a block of its own; the words are the same
}
/** No spaces or breaks at the very ends: Markdown has no way to say them and they show nothing. */
function tidy(nodes) {
  nodes = merge(nodes);
  while (nodes.length && isBlank(nodes[0])) nodes = nodes.slice(1);
  while (nodes.length && isBlank(nodes[nodes.length - 1])) nodes = nodes.slice(0, -1);
  if (!nodes.length) return nodes;
  const trim = (n, re) => (n.type === 'text' && !isCode(n) ? { ...n, text: n.text.replace(re, '') } : n);
  nodes = nodes.map((n, i) => { const p = nodes[i - 1], q = nodes[i + 1]; n = !p || p.type === 'hardBreak' ? trim(n, /^[ \t\n]+/) : n; return !q || q.type === 'hardBreak' ? trim(n, /[ \t\n]+$/) : n; });
  return nodes.filter((n) => n.type !== 'text' || n.text);
}
const isCode = (n) => n.marks?.some((m) => m.type === 'code');
const isBlank = (n) => n.type === 'hardBreak' || (n.type === 'text' && !isCode(n) && !n.text.trim() && !n.text.includes('\u00a0'));

/** What a line says, for comparing: characters with their marks. A link that only repeats its address counts as plain text; marks on spaces do not count. */
function flat(nodes, br) {
  const out = [];
  for (const n of merge(nodes)) {
    const ms = (n.marks || []).filter((m) => !(m.type === 'link' && n.type === 'text' && bareish(n.text, m.attrs.href))).map((m) => m.type + (m.attrs ? JSON.stringify([m.attrs.href, m.attrs.title ?? null]) : '')).sort().join();
    if (n.type === 'text') for (const w of n.text.replace(/\n/g, ' ').match(/\s+|\S+/g) || []) push(w, isCode(n) || w.trim() ? ms : '');
    else if (n.type === 'hardBreak') out.push(['br', !br && n.attrs?.soft ? 'soft' : '']);
    else if (n.type === 'rawInline' && LOOSE.test(n.attrs.raw)) for (const w of n.attrs.raw.match(/\s+|\S+/g)) push(w, '');
    else out.push([n.type, JSON.stringify(n.type === 'image' ? [n.attrs.src, n.attrs.alt || null, n.attrs.title || null] : n.attrs.raw), n.type === 'image' ? ms : '']);
  }
  function push(w, ms) { const l = out[out.length - 1]; if (l?.[0] === 't' && l[2] === ms) l[1] += w; else out.push(['t', w, ms]); }
  return JSON.stringify(out);
}
/** Pieces whose source is also their plain reading: [ref], footnote marks, formulas. Typed as text or read as a piece, the file is the same. */
const LOOSE = /^(?:!?\[|\$|\\[([])/;
const bareish = (t, h) => t === h || h === `mailto:${t}` || h === `http://${t}`;

const indent = (s, pad) => s.replace(/\n(?!\n|$)/g, `\n${pad}`);
const isList = (n) => /List$/.test(n.type);

const WRITE = {
  paragraph: (n, _, where = 'paragraph') => line(n.content, where),
  heading: (n) => `${'#'.repeat(n.attrs.level)} ${line(n.content, 'heading')}`.trimEnd(),
  codeBlock(n) {
    const s = (n.content || []).map((c) => c.text).join(''), lang = n.attrs?.language || '';
    const c = lang.includes('`') ? '~' : '`', f = c.repeat(Math.max(3, longest(s, c) + 1));
    return `${f}${lang}\n${s}${s ? '\n' : ''}${f}`;
  },
  horizontalRule: () => '---',
  rawBlock: (n) => n.attrs.raw,
  blockquote: (n) => many(n.content).split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n'),
  bulletList: (n, alt) => items(n, () => (alt ? '* ' : '- ')),
  orderedList: (n, alt) => items(n, (i) => `${(n.attrs?.start ?? 1) + i}${alt ? ')' : '.'} `),
  taskList: (n, alt) => items(n, () => (alt ? '* ' : '- '), (it) => `[${it.attrs?.checked ? 'x' : ' '}] `),
  table(n) {
    const rows = n.content.map((r) => r.content.flatMap((c) => [cellText(c), ...Array((c.attrs?.colspan || 1) - 1).fill('')]));
    const w = Math.max(...rows.map((r) => r.length)), full = rows.map((r) => [...r, ...Array(w - r.length).fill('')]);
    const align = Array.from({ length: w }, (_, i) => ({ left: ':---', right: '---:', center: ':---:' })[n.content[0].content[i]?.attrs?.align] ?? '---');
    const row = (r) => `| ${r.join(' | ')} |`;
    return [row(full[0]), row(align), ...full.slice(1).map(row)].join('\n');
  },
};
const cellText = (c) => (c.content || []).map((p) => line(p.content, 'cell')).filter(Boolean).join('<br>');

function items(list, mark, after = () => '') {
  const parts = list.content.map((it, i) => {
    const m = mark(i), pad = ' '.repeat(m.length);
    let [first, ...rest] = it.content || [];
    while (!after(it) && rest[0]?.type === 'paragraph' && !tidy(first.content || []).length) [first, ...rest] = rest;
    let own = line(first?.content, after(it) ? 'paragraph' : 'item'); const body = many(rest);
    if (/^([-*])(?:[ \t]*\1){2,}$/.test(m + own)) own = `\\${own}`; // "* **" would be a divider
    const head = indent(`${m}${after(it)}${own}`.trimEnd(), pad);
    if (!body) return { s: head };
    if (!own && !after(it)) return { s: m + indent(body, pad).replace(/^---(?=\n|$)/, '___'), loose: true }; // starts with a block, not with text
    const tight = isList(rest[0]) && /^(?:[-*]|1[.)]) \S/.test(body); // an empty bullet right under text would make the text a heading
    return { s: `${head}${tight ? '\n' : '\n\n'}${pad}${indent(body, pad)}`, loose: !tight || rest.length > 1 };
  });
  return parts.map((p) => p.s).join(parts.some((p) => p.loose) ? '\n\n' : '\n');
}

function many(nodes, top = false, odd = false) {
  let out = '', prev = null, alt = false, blank = 0;
  for (const n of nodes) {
    if (n.type === 'paragraph' && !tidy(n.content || []).length) { blank++; continue; } // an empty paragraph is one more blank line
    const near = prev && isList(prev) && isList(n) && (prev.type === 'orderedList') === (n.type === 'orderedList');
    alt = prev ? !!near && !alt : odd; // another marker, or two lists in a row would become one
    const s = WRITE[n.type]?.(n, alt) ?? '';
    if (prev) out += (top ? '\n'.repeat(2 + blank) : '\n\n');
    out += s; prev = n; blank = 0;
  }
  return out;
}

export const toMd = (doc) => many(doc.content || [], true);

/** What top blocks say, for comparing two documents: everything except empty paragraphs and spaces at line ends. */
export function gist(nodes) {
  const one = (n) => {
    if (n.type === 'paragraph' || n.type === 'heading') { const c = tidy(n.content || []); return [n.type === 'heading' ? n.attrs.level : 'p', c.length ? flat(c, n.type === 'heading') : '']; }
    if (n.type === 'rawBlock') return ['raw', n.attrs.raw.trim()];
    if (n.type === 'codeBlock') return ['code', n.attrs?.language || '', (n.content || []).map((c) => c.text).join('')];
    if (n.type === 'table') return ['table', n.content[0].content.map((c) => c.attrs?.align ?? null), n.content.map((r) => r.content.map((c) => (c.content || []).map((p) => { const t = tidy(p.content || []); return t.length ? flat(t, true) : ''; })))];
    return [n.type, n.type === 'orderedList' ? n.attrs?.start ?? 1 : n.attrs?.checked ?? null, kids(n.content || [], /Item$/.test(n.type))];
  };
  const blank = (x) => x[0] === 'p' && !x[1];
  const kids = (list, item) => { const all = list.map(one); return all.filter((x, i) => !blank(x) || (item && i === 0 && all[1] && all[1][0] !== 'p')); };
  return JSON.stringify(kids(nodes));
}

// ---------- an edited page: only what was edited is written anew ----------

const isEmpty = (n) => n.type === 'paragraph' && !tidy(n.content || []).length;
const family = (n) => (isList(n) ? n.type === 'orderedList' : null);

/**
 * The Markdown of an edited page. Blocks that did not change keep the exact text they came from, with the line breaks between them.
 * @param parts   cut() of the text the editor was filled with
 * @param nodes   the top blocks now
 * @param o.was   the top blocks right after filling, in the order of toDoc
 * @param o.key   the same for a block that is the same (the editor keeps the very object), o.json turns a block into JSON,
 *                o.same compares two blocks that are not the same object: undo builds a new one that says what the old one said
 */
export function weave(parts, nodes, { was = nodesOf(parts), key = JSON.stringify, json = (n) => n, same = () => false } = {}) {
  const from = []; // for each block in was: its part, and its place there
  parts.forEach((p, j) => { p.nodes.forEach((_, k) => from.push([j, k])); if (j < parts.length - 1) for (let i = blanks(p.gap); i > 0; i--) from.push(null); });
  const known = new Map(); was.forEach((n, i) => { if (from[i]) { const k = key(n); if (known.has(k)) known.get(k).push(i); else known.set(k, [i]); } });
  const origin = nodes.map((n) => known.get(key(n))?.shift() ?? -1);
  const used = new Set(origin);
  nodes.forEach((n, i) => { // tried only at the place where it was
    if (origin[i] >= 0) return;
    const next = nodes.slice(i + 1).findIndex((_, k) => origin[i + 1 + k] >= 0);
    for (const c of [i ? origin[i - 1] + 1 : 0, next < 0 ? was.length - (nodes.length - i) : origin[i + 1 + next] - 1 - next]) if (c >= 0 && c < was.length && from[c] && !used.has(c) && same(was[c], n)) { origin[i] = c; used.add(c); return; }
  });
  const now = [];
  const js = (i) => (now[i] ??= json(nodes[i]));

  // pieces: a run of blocks that is one untouched part, or one edited block. before: empty paragraphs in front.
  const pieces = []; let before = 0;
  for (let i = 0; i < nodes.length; i++) {
    const a = origin[i] >= 0 ? from[origin[i]] : null;
    if (a && a[1] === 0) {
      const n = parts[a[0]].nodes.length;
      if (Array.from({ length: n }, (_, k) => origin[i + k] === origin[i] + k).every(Boolean)) { pieces.push({ part: a[0], at: i, n, before }); before = 0; i += n - 1; continue; }
    }
    if (isEmpty(js(i))) { before++; continue; }
    pieces.push({ part: -1, at: i, n: 1, before }); before = 0;
  }
  if (!pieces.length) return '';
  if (pieces.every((p, i) => p.part === i && p.before === (i ? blanks(parts[i - 1].gap) : 0)) && pieces.length === parts.length) return parts.map((p) => p.raw + p.gap).join('');

  const all = nodes.map((_, i) => js(i)), want = gist(all);
  const tries = [() => write(pieces, true), () => write(pieces, false), () => write(loosen(pieces), false), () => many(all, true)];
  let first = null;
  for (const t of tries) { const out = t(); first ??= out; if (gist(toDoc(out).content) === want) return out; }
  return first;

  /** The blocks beside an edited one count as edited too. */
  function loosen(list) { return list.map((p, i) => (p.part >= 0 && [list[i - 1], list[i + 1]].some((q) => q && (q.part < 0 || Math.abs(q.part - p.part) !== 1)) ? { ...p, part: -1 } : p)); }
  /** tight: an edited block that took the place of one old block keeps the line breaks around that one. */
  function write(list, tight) {
    const slot = list.map((p) => p.part); // the old part a piece stands for, -1 when unknown
    if (tight) for (let i = 0; i < list.length; i++) if (slot[i] < 0) { let e = i; while (e < list.length && list[e].part < 0) e++; const lo = i ? slot[i - 1] : -1, hi = e < list.length ? slot[e] : parts.length; if (hi - lo - 1 === e - i) for (let k = i; k < e; k++) slot[k] = lo + 1 + k - i; i = e - 1; }
    let out = '', alt = false;
    list.forEach((p, i) => {
      const ns = all.slice(p.at, p.at + p.n), prev = i ? list[i - 1] : null, last = prev && all[prev.at + prev.n - 1];
      if (prev) { const gap = slot[i] > 0 && slot[i] === slot[i - 1] + 1 ? parts[slot[i - 1]].gap : null; out += gap && blanks(gap) === p.before ? gap : '\n'.repeat(2 + p.before); }
      if (p.part >= 0) { out += parts[p.part].raw; alt = isList(ns[ns.length - 1]) && /^\s*(?:[*+]|\d+\))/.test(parts[p.part].raw); return; }
      alt = !!last && family(last) !== null && family(last) === family(ns[0]) && !alt; // a list right after a list needs another marker
      out += many(ns, true, alt);
      const next = list[i + 1]; // and so does the untouched one behind it
      if (next?.part >= 0 && family(ns[ns.length - 1]) !== null && family(ns[ns.length - 1]) === family(all[next.at]) && /^\s*(?:[*+]|\d+\))/.test(parts[next.part].raw) === alt) list[i + 1] = { ...next, part: -1 };
    });
    return out;
  }
}

// ---------- is it safe to edit this file here? ----------

/** Independent of the code above: what marked says the text means, without how it was typed. */
function meaning(tokens) {
  const out = [];
  for (const t of tokens) {
    if (t.type === 'space') continue;
    if (t.type === 'list') for (const [i, it] of t.items.entries()) out.push(['li', t.ordered ? (+t.start || 0) + i : null, it.task, meaning(it.tokens)]);
    else if (t.type === 'table') out.push(['table', t.align, [t.header, ...t.rows].map((r) => r.map((c) => said(c.tokens)))]);
    else if (t.type === 'blockquote') out.push(['quote', meaning(t.tokens)]);
    else if (t.type === 'code') out.push(['code', t.lang || '', t.text]);
    else if (t.type === 'hr') out.push(['hr']);
    else if (t.type === 'paragraph' || t.type === 'text' || t.type === 'heading') out.push([t.depth || 'p', said(t.tokens ?? [t])]);
    else out.push([t.type, t.raw.trim()]);
  }
  return out;
}
const said = (tokens) => { const nodes = tidy(inline(tokens)); return nodes.length ? flat(nodes) : ''; };
/** Every word, in order, with entities and link addresses included. */
const letters = (md) => decode(md).toLowerCase().replace(/<\/?(?:b|strong|i|em|s|del|br)\s*\/?>|\\/g, ' ').match(/\p{L}+/gu)?.join(' ') ?? '';
/** Line starts that had to be defended with a backslash. More of them than before means marked took a list or a note for plain text. */
const guards = (md) => md.match(/^(?:[ \t>]|[-*+] |\d+[.)] )*(?:\\[-+*#>|=~`[]|\d{1,9}\\[.)])/gm)?.length ?? 0;

const LONGEST = 20_000, DEEPEST = 60;
/** False for texts that would make the editor wait for seconds: very long, one endless paragraph, or endless nesting. Looks at the text only. */
export function readable(md) {
  if (md.length > 400_000) return false;
  let run = 0;
  for (const l of md.split('\n')) {
    run = l.trim() ? run + l.length + 1 : 0;
    if (run > LONGEST && !/^\s*(?:\||[-*+] |\d+[.)] )/.test(l) || l.length > LONGEST) return false;
    if (/^[ \t]*/.exec(l)[0].length > DEEPEST * 2 && /^\s*(?:[-*+]|\d+[.)])\s/.test(l) || (/^(?:\s*>)+/.exec(l)?.[0].match(/>/g)?.length ?? 0) > DEEPEST) return false;
  }
  return true;
}

/** True when the whole page, read and written anew, still says everything it said. */
export function survives(md) {
  if (!readable(md)) return false;
  try {
    const back = toMd(toDoc(md));
    return letters(back) === letters(md) && guards(back) <= guards(md) && JSON.stringify(meaning(lex(back))) === JSON.stringify(meaning(lex(md)));
  } catch { return false; }
}
