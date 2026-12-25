// Markdown files from elsewhere (Notion, Obsidian, a folder) to Ledge pages. No DOM.
import { readPage } from './format.js';

const HEX = /[ _-]?\b[0-9a-f]{32}\b/i;
/** File or folder name to a title: no ending, no 32-character id from Notion. */
export const cleanName = (name) => name.normalize('NFC').replace(/\.(md|markdown|txt)$/i, '').replace(HEX, '').replace(/\s+/g, ' ').trim();
const isMd = (path) => /\.(md|markdown)$/i.test(path);
const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };
const dirOf = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
function join(dir, rel) { const out = dir ? dir.split('/') : []; for (const x of rel.split('/')) { if (x === '..') out.pop(); else if (x && x !== '.') out.push(x); } return out.join('/'); }

/** True when the file itself states this value, so it was not filled in for it. */
const says = (src, k, v) => src.blocks.some((b) => (b.key === k || b.key === `ledge-${k}`) && b.lines[0].includes(String(v)));
const LEDGE = /\]\(ledge:([a-z0-9]{6})\)/g;

/**
 * Plans an import. files: [{path, text, stat?}] for Markdown, [{path}] for anything else; path is relative, with '/'.
 * Everything a file says about its page is kept, and lines Ledge does not know travel in `src`. A page keeps its id when that is free (taken says no).
 * changes counts what is different from the files: headings that became the title, ids that were in use, links pointed to the new ids, links to pages that are not here.
 * @returns {{pages: (import('./pages.js').Page & {src: object})[], pictures: {path, token}[], skipped: string[], changes: {headings, ids, links, lost}}}
 */
export function planImport(files, newId, { taken = () => false } = {}) {
  const md = files.filter((f) => isMd(f.path)), others = new Set(files.filter((f) => !isMd(f.path)).map((f) => f.path.normalize('NFC')));
  const used = new Set(), ids = new Map(), pictures = new Map(), changes = { headings: 0, ids: 0, links: 0, lost: 0 };
  const nodes = new Map(); // path without ending -> page
  const pages = [], from = new Map(), own = new Set();
  const free = () => { let id; do id = newId(); while (used.has(id) || taken(id)); return id; };
  const make = (key, fields) => { used.add(fields.id); nodes.set(key, fields); pages.push(fields); return fields; };
  for (const f of md) {
    const path = f.path.normalize('NFC'), key = path.replace(/\.(md|markdown)$/i, ''), { page, src } = readPage(f.text, `/${key}.md`, f.stat);
    const mine = says(src, 'id', page.id); // made by Ledge: it knows its own id and parent
    let { body } = page, title = cleanName(page.title);
    const h1 = !mine && /^# +(.+?)\s*#*\s*(?:\n+|$)/.exec(body);
    if (h1 && (cleanName(h1[1]).toLowerCase() === title.toLowerCase() || HEX.test(key))) { title = h1[1].trim(); body = body.slice(h1[0].length); changes.headings++; } // Notion repeats the title as the first heading
    const id = mine && !used.has(page.id) && !taken(page.id) ? page.id : free();
    if (mine) { if (id !== page.id) changes.ids++; if (!ids.has(page.id)) ids.set(page.id, id); }
    const made = make(key, { ...page, id, title: mine ? page.title : title, body, src, order: says(src, 'order', page.order) ? page.order : undefined });
    from.set(made, path); if (mine) own.add(made);
  }
  // A folder is the page with the same name (Notion), or becomes a page of its own.
  const bare = (key) => join(dirOf(key), cleanName(key.split('/').pop()));
  const byBare = new Map([...nodes].map(([k, p]) => [bare(k), p]));
  const folder = (dir) => {
    if (!dir) return null;
    const p = nodes.get(dir) ?? byBare.get(bare(dir));
    if (p) return p;
    const up = folder(dirOf(dir)), made = make(dir, { id: free(), title: cleanName(dir.split('/').pop()) || 'Imported', body: '', tags: [], parent: up?.id ?? null });
    byBare.set(bare(dir), made);
    return made;
  };
  for (const [p, path] of from) {
    if (own.has(p)) { p.parent = ids.get(p.parent) ?? p.parent; continue; }
    const up = folder(dirOf(path)); p.parent = up && up !== p ? up.id : null;
  }
  // Links between the files become links between the pages; pictures get a token the caller swaps for the saved name.
  for (const [p, path] of from) {
    p.body = p.body.replace(LEDGE, (all, id) => { const to = ids.get(id); if (to && to !== id) { changes.links++; return `](ledge:${to})`; } if (!to && !taken(id)) changes.lost++; return all; });
    p.body = p.body.replace(/(!?)\[((?:\\.|[^\]\\])*)\]\((<[^>\n]*>|(?:[^()\s]|\([^()\s]*\))+)((?:\s+"[^"\n]*")?)\)/g, (all, bang, label, to, title) => {
      const href = to.replace(/^<|>$/g, '');
      if (/^[a-z][a-z0-9+.-]*:|^#|^\//i.test(href)) return all;
      const at = join(dirOf(path), decode(href.split('#')[0])).normalize('NFC');
      if (isMd(at)) { const t = nodes.get(at.replace(/\.(md|markdown)$/i, '')); if (!t) { changes.lost++; return all; } changes.links++; return `[${label}](ledge:${t.id})`; }
      if (!others.has(at)) return all;
      if (!pictures.has(at)) pictures.set(at, `ledge-picture-${pictures.size}-x`);
      return `${bang}[${label}](${pictures.get(at)}${title})`;
    });
  }
  return { pages, pictures: [...pictures].map(([path, token]) => ({ path, token })), skipped: [...others].filter((x) => !pictures.has(x)), changes };
}
