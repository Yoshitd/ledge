// A downloaded page to Markdown. The parsed document is inert: its scripts never run and nothing in it loads.
import { Readability, Turndown } from './lib/reader.js';

function converter() {
  const t = new Turndown({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-', emDelimiter: '*', hr: '---', br: '\\' });
  t.remove(['script', 'style', 'noscript', 'iframe', 'form', 'button', 'svg']);
  t.addRule('strike', { filter: ['del', 's'], replacement: (c) => (c.trim() ? `~~${c}~~` : c) });
  t.addRule('figcaption', { filter: 'figcaption', replacement: (c) => (c.trim() ? `\n\n*${c.trim().replace(/\n+/g, ' ')}*\n\n` : '') });
  t.addRule('table', { filter: (n) => n.nodeName === 'TABLE' && !n.querySelector('table'), replacement: (_c, n) => {
    const rows = [...n.rows].map((r) => [...r.cells].map((c) => c.textContent.replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|'))).filter((r) => r.some(Boolean));
    const w = Math.max(0, ...rows.map((r) => r.length));
    if (w < 2) return `\n\n${rows.flat().join('\n\n')}\n\n`; // a table used for layout
    const line = (r) => `| ${Array.from({ length: w }, (_, i) => r[i] ?? '').join(' | ')} |`;
    return `\n\n${line(rows[0])}\n| ${Array(w).fill('---').join(' | ')} |\n${rows.slice(1).map(line).join('\n')}\n\n`;
  } });
  return t;
}

/** @returns {{title:string, body:string|null}} body is null when no article was found */
export function readArticle(html, url) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const base = doc.createElement('base'); base.href = url; doc.querySelectorAll('base').forEach((b) => b.remove()); doc.head.prepend(base);
  const meta = (n) => doc.querySelector(`meta[property="${n}"],meta[name="${n}"]`)?.content?.trim();
  const title = (meta('og:title') || doc.title || '').replace(/\s+/g, ' ').trim();
  let a = null;
  try { a = new Readability(doc, { charThreshold: 250 }).parse(); } catch { /* not an article */ }
  if (!a?.content || (a.textContent || '').trim().length < 200) return { title: a?.title?.trim() || title, body: null };
  const inert = new DOMParser().parseFromString(a.content, 'text/html');
  let body = converter().turndown(inert.body).replace(/\n{3,}/g, '\n\n').replace(/\u00a0/g, ' ').trim();
  // Sites repeat the headline inside the article; the page has it as its title already.
  const name = (a.title || title).replace(/\s+/g, ' ').trim(), first = /^#{1,3} +(.+)\n*/.exec(body);
  if (first && first[1].replace(/[*_\\]/g, '').trim() === name) body = body.slice(first[0].length);
  const by = a.byline?.replace(/\s+/g, ' ').trim();
  return { title: name, body: by && by.length < 80 ? `*${by.replace(/[*_]/g, '')}*\n\n${body}` : body };
}
