// Reads and writes one page file. Front matter another program wrote is kept byte for byte: a line changes only when Ledge changed that very value.
// Wraps the shared format in pages.js, which decides the defaults. No DOM.
import { fromFile, toFile, cleanBody } from './pages.js';
export { cleanBody };

const KEYS = ['id', 'title', 'kind', 'parent', 'order', 'created', 'updated', 'tags', 'url', 'done', 'columns', 'view', 'cells', 'trashed'];
/** Written even when unchanged: without the line they would come from the file's name or dates, which move. */
const ALWAYS = new Set(['id', 'title', 'order', 'created', 'updated']);
const DEFAULT = fromFile('', '/Pages/x.md');
const HEAD = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/;

/**
 * @typedef {{key: string|null, lines: string[]}} Block   a key with the lines under it, or loose comments and blank lines
 * @typedef {{blocks: Block[], base: import('./pages.js').Page, open: string, body: string, bom: string, eol: string}} Source
 *   the file as it was read: what is not changed is written from here. open and body are the raw text of the two rules' line and of everything after.
 */

/** @returns {{page: import('./pages.js').Page, src: Source}} */
export function readPage(text, path, stat) {
  const bom = text.startsWith('\uFEFF') ? '\uFEFF' : '', whole = text.slice(bom.length);
  const m = HEAD.exec(whole), blocks = m && cut(m[1] ?? '');
  const body = blocks ? whole.slice(m[0].length) : whole;
  const known = KEYS.map((k) => [k, valueOf(blocks || [], k)]).filter(([, v]) => v !== undefined && v !== null);
  const page = fromFile(known.length ? `---\n${known.map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join('\n')}\n---\n` : '', path, stat);
  page.body = cleanBody(body);
  return { page, src: { blocks: blocks || [], base: { ...page }, body: blocks ? body : `\n${body}`, bom, eol: /\r\n/.test(text) && !/(?:^|[^\r])\n/.test(text) ? '\r\n' : '\n' } };
}

/** @param {Source|null} src  what the page was read from; null for a page made in Ledge */
export function writePage(page, src = null) {
  if (!src) { const body = cleanBody(page.body); return `${toFile({ ...page, body: '' }).trimEnd()}\n\n${body}${body ? '\n' : ''}`; }
  const { base, eol } = src;
  let blocks = [...src.blocks];
  for (const k of KEYS) {
    const mine = lastOf(blocks, `ledge-${k}`) ?? lastOf(blocks, k, (b) => read(k, b) !== undefined), same = eq(page[k], base[k]);
    if (same && (mine || !ALWAYS.has(k))) continue;
    // A line with our word but another program's meaning stays; ours gets a longer name beside it.
    const key = mine?.key ?? (lastOf(blocks, k) ? `ledge-${k}` : k), line = `${key}: ${JSON.stringify(page[k])}`;
    if (!mine) { blocks.push({ key, lines: [line] }); continue; }
    const plain = !ALWAYS.has(k) && eq(page[k], DEFAULT[k]) && blocks.filter((b) => b.key === key).length === 1;
    const notes = mine.lines.slice(1).filter((l) => /^\s*#/.test(l)), after = /(?:^|\s)(#.*)$/.exec(scalar(first(mine))?.rest ?? '')?.[1];
    blocks = blocks.map((b) => (b === mine ? { key, lines: [...(plain ? [] : [after ? `${line} ${after}` : line]), ...notes] } : b));
  }
  const head = ['---', ...blocks.flatMap((b) => b.lines), '---', ''].join(eol);
  if (eq(page.body, base.body)) return src.bom + head + src.body;
  const gap = /^(?:[ \t]*\r?\n)*/.exec(src.body)[0], tail = /[ \t\r\n]*$/.exec(src.body.slice(gap.length))[0];
  const body = cleanBody(page.body).replace(/\n/g, eol);
  return src.bom + head + gap + body + (body ? (base.body ? tail : eol) : '');
}
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ---------- front matter: a small part of YAML, by line ----------

/** Cuts front matter into blocks, or null when the text between the rules is not front matter. Joined again the lines are the same text. */
function cut(src) {
  const out = []; let loose = [], last = null;
  for (const line of src.split(/\r?\n/)) {
    if (last && open(last)) { last.lines.push(...loose, line); loose = []; continue; }
    if (!line.trim() || line.startsWith('#')) { loose.push(line); continue; }
    if (/^[ \t]|^-(?:\s|$)/.test(line)) { if (!last) return null; last.lines.push(...loose, line); loose = []; continue; }
    const key = /^([^\s[\]{}&*!|>%@`][^\n]*?)\s*:(?=\s|$)/.exec(line);
    if (!key) return null;
    if (loose.length) out.push({ key: null, lines: loose });
    loose = []; out.push(last = { key: key[1].replace(/^(["'])(.*)\1$/, '$2'), lines: [line] });
  }
  if (loose.length) out.push({ key: null, lines: loose });
  return last ? out : null;
}
/** An unfinished [ or { goes on in the next line, whatever that line looks like. */
const open = (b) => /^[[{]/.test(first(b)) && depth([first(b), ...b.lines.slice(1)].join('\n')) > 0;
const depth = (s) => { let n = 0; for (const c of s.replace(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|\s#.*/g, '')) n += c === '[' || c === '{' ? 1 : c === ']' || c === '}' ? -1 : 0; return n; };
const first = (b) => /:(?:\s+([\s\S]*))?$/.exec(b.lines[0].slice(b.lines[0].search(/:(?=\s|$)/)))?.[1]?.trimEnd() ?? '';
const lastOf = (blocks, key, ok = () => true) => blocks.findLast((b) => b.key === key && ok(b));

function valueOf(blocks, k) {
  const own = lastOf(blocks, `ledge-${k}`), b = own ?? lastOf(blocks, k, (x) => read(k, x) !== undefined);
  return b && read(k, b);
}
/** What a block means for our key: a value, null for nothing, undefined when it means something else than ours. */
function read(k, b) {
  const more = b.lines.slice(1).filter((l) => l.trim() && !/^\s*#/.test(l)), s = scalar(first(b));
  if (k === 'tags') return tags(b, more, s);
  if (k === 'columns' || k === 'cells') { let v; try { v = JSON.parse([first(b), ...more].join('\n')); } catch { return undefined; } return SHAPES[k](v) ? v : undefined; }
  if (more.length || !s) return undefined;
  if (!s.quoted && /^(?:|~|null)$/i.test(s.value)) return null;
  return SHAPES[k](s.value, s.quoted) ? (k === 'order' ? Number(s.value) : k === 'done' ? s.value === 'true' : s.value) : undefined;
}
const date = (v) => /^\d{4}(?:-\d\d(?:-\d\d(?:[T ].+)?)?)?$/.test(v) && !isNaN(Date.parse(v));
const SHAPES = {
  id: (v) => /^[a-z0-9]{6}$/.test(v), parent: (v) => /^[a-z0-9]{6}$/.test(v), kind: (v) => ['page', 'list', 'saved', 'journal'].includes(v), title: () => true, url: () => true,
  order: (v, quoted) => !quoted && /^-?\d+(?:\.\d+)?(?:e[+-]?\d+)?$/i.test(v), done: (v, quoted) => !quoted && /^(?:true|false)$/.test(v), view: (v) => v === 'table' || v === 'board',
  created: date, updated: date, trashed: date, columns: Array.isArray, cells: (v) => v !== null && typeof v === 'object' && !Array.isArray(v),
};
/** One value on one line: {value, quoted, rest}, rest is what follows it. null when it is not a plain or quoted text. */
function scalar(s) {
  const q = /^"((?:[^"\\]|\\.)*)"([\s\S]*)$/.exec(s) || /^'((?:[^']|'')*)'([\s\S]*)$/.exec(s);
  if (q) {
    if (!/^\s*$|^\s+#/.test(q[2])) return null;
    try { return { value: s[0] === '"' ? JSON.parse(`"${q[1]}"`) : q[1].replace(/''/g, "'"), quoted: true, rest: q[2] }; } catch { return null; }
  }
  if (/^["'[\]{}&*!|>%@`]/.test(s)) return null;
  const at = s.search(/(?:^|\s)#/);
  return { value: (at < 0 ? s : s.slice(0, at)).trim(), quoted: false, rest: at < 0 ? '' : s.slice(at) };
}
function tags(b, more, s) {
  let items;
  const all = [first(b), ...more].join('\n').trim();
  if (all.startsWith('[')) { const m = /^\[([\s\S]*)\]\s*(?:#.*)?$/.exec(all); items = m && split(m[1]); }
  else if (more.length) items = first(b) && !/^#/.test(first(b)) ? null : more.map((l) => /^\s*-\s+(.*)$/.exec(l)?.[1] ?? null);
  else items = s ? (s.quoted ? [first(b)] : split(s.value)) : null;
  const out = items?.map((x) => (x === null ? null : scalar(x.trim())));
  if (!out || out.includes(null)) return undefined;
  return out.map((x) => x.value.replace(/^#/, '')).filter(Boolean);
}
/** Splits at commas that are not inside quotes; null when the list holds more than plain values. */
function split(s) {
  const out = s.match(/(?:"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^,"'])+|["']/g) || [];
  return depth(s) || /[[\]{}]/.test(s.replace(/"(?:[^"\\]|\\.)*"|'(?:[^']|'')*'/g, '')) ? null : out;
}
