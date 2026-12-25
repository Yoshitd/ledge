// Finds pages by words. Every word must appear; titles first. Plain substring search, fast enough for thousands of pages. No DOM.
const low = (s) => s.normalize('NFC').toLowerCase();
export const words = (q) => [...new Set(low(q).split(/\s+/).filter(Boolean))];

/** Markdown marks removed so a snippet reads as text. Keeps the length unimportant: it is only shown, never saved. */
export const plain = (md) => md
  .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
  .replace(/^\s*(?:#{1,6}|>|[-*+](?: \[[ xX]\])?|\d+[.)])\s+/gm, '').replace(/^\s*(?:```.*|\|?[-:| ]{3,}\|?)$/gm, '')
  .replace(/\*\*|~~|`|(?<![\p{L}\p{N}*])\*(?=\S)|(?<=\S)\*(?![\p{L}\p{N}*])|\\(?=[^\w\s])/gu, '').replace(/\s*\|\s*/g, ' ').replace(/[ \t]*\n\s*/g, ' ').trim();

const cellText = (p) => Object.values(p.cells).filter((v) => typeof v !== 'boolean').join(' ');

/** An index that rebuilds only pages whose object changed (the store replaces a page on every change). */
export function createIndex() {
  const cache = new WeakMap();
  const row = (p) => {
    let r = cache.get(p);
    if (!r) {
      const text = [plain(p.body), cellText(p), p.url || ''].filter(Boolean).join(' ');
      cache.set(p, r = { title: low(p.title), tags: low(p.tags.map((t) => `#${t}`).join(' ')), text, body: low(text), links: [...p.body.matchAll(/\]\(ledge:([a-z0-9]{6})\)/g)].map((m) => m[1]) });
    }
    return r;
  };

  /** @returns {{page, where:'title'|'text', snippet:{text:string,hit:boolean}[]}[]} */
  function search(pages, query, { limit = 50 } = {}) {
    const ws = words(query), out = [];
    if (!ws.length) return out;
    for (const page of pages) {
      const r = row(page);
      let score = 0;
      const ok = ws.every((w) => {
        const t = r.title.indexOf(w);
        if (t === 0) score += 8; else if (t > 0) score += /[\s\p{P}]/u.test(r.title[t - 1]) ? 6 : 4;
        else if (r.tags.includes(w)) score += 3; else if (r.body.includes(w)) score += 1; else return false;
        return true;
      });
      if (ok) out.push({ page, score, where: ws.every((w) => r.title.includes(w)) ? 'title' : 'text' });
    }
    out.sort((a, b) => (a.where === b.where ? 0 : a.where === 'title' ? -1 : 1) || b.score - a.score || (a.page.updated < b.page.updated ? 1 : -1));
    return out.slice(0, limit).map((x) => ({ page: x.page, where: x.where, snippet: snippet(row(x.page), ws) }));
  }

  return { search, text: (p) => row(p).text, row, linkedFrom: (pages, id) => pages.filter((p) => p.id !== id && row(p).links.includes(id)) };
}

function snippet({ text, body }, ws, around = 60) {
  const same = body.length === text.length; // lower case can change the length of a few letters; then show the start only
  const at = same ? Math.min(...ws.map((w) => body.indexOf(w)).filter((i) => i >= 0)) : 0;
  const from = Number.isFinite(at) ? Math.max(0, at - around) : 0, part = text.slice(from, from + 180);
  return [...(from ? [{ text: '…', hit: false }] : []), ...marked(part, same ? ws : [])];
}

/** Splits text into hit and plain pieces. */
export function marked(text, ws) {
  const l = low(text), out = [];
  if (l.length !== text.length) return [{ text, hit: false }];
  for (let i = 0; i < text.length;) {
    const next = ws.map((w) => [l.indexOf(w, i), w.length]).filter(([k]) => k >= 0).sort((a, b) => a[0] - b[0] || b[1] - a[1])[0];
    if (!next) { out.push({ text: text.slice(i), hit: false }); break; }
    if (next[0] > i) out.push({ text: text.slice(i, next[0]), hit: false });
    out.push({ text: text.slice(next[0], next[0] + next[1]), hit: true });
    i = next[0] + next[1];
  }
  return out;
}
