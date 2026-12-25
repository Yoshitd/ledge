// Command+K: pages, commands, words in the text, and questions to Claude.
import { el } from './kit.js';
import { icon, dialog, hits, langOf, keys } from './ui.js';
import { COMMANDS, command } from './app.js';
import { iconOf } from './sidebar.js';
import { recent } from './page.js';
import { askNotes } from './claude.js';
import { searchShots } from './shots.js';

export function palette(app, { mode = 'all', query = '' } = {}) {
  app.store.settle();
  const input = el('input.ct-input', { type: 'text', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'found', 'aria-autocomplete': 'list', placeholder: mode === 'text' ? 'Search all text' : 'Find a page, a command, or words in your notes', 'aria-label': 'Search', value: query, spellcheck: false });
  const list = el('div.found', { id: 'found', role: 'listbox', 'aria-label': 'Results' });
  const box = dialog('.palette', null, input, list);
  let rows = [], at = 0;
  const pick = (r) => { box.close(); r.run(); };
  const pageRow = (p, snippet) => ({ ic: iconOf(p), name: p.title || 'Untitled', where: app.store.path(p.id).slice(0, -1).map((x) => x.title || 'Untitled').join(' / ') || { saved: 'Read Later', journal: 'Journal' }[p.kind] || '', snippet, run: () => app.openPage(p.id) });

  function draw() {
    const q = input.value.trim(), groups = [];
    if (!q) {
      groups.push(['Recent Pages', recent(app, 7).map((p) => pageRow(p))]);
      if (mode === 'all') groups.push(['Commands', COMMANDS.filter((c) => !c.hidden).map(cmd)]);
    } else {
      const found = app.index.search(app.store.live(), q, { limit: 60 }), titles = found.filter((r) => r.where === 'title'), texts = found.filter((r) => r.where === 'text');
      if (mode === 'all') {
        groups.push(['Pages', titles.slice(0, 8).map((r) => pageRow(r.page))]);
        groups.push(['Commands', COMMANDS.filter((c) => !c.hidden && q.toLowerCase().split(/\s+/).every((w) => c.name.toLowerCase().includes(w))).map(cmd)]);
        groups.push(['In The Text', texts.slice(0, 12).map((r) => pageRow(r.page, r.snippet))]);
      } else groups.push([`${found.length} ${found.length === 1 ? 'Page' : 'Pages'}`, found.map((r) => pageRow(r.page, r.snippet))]);
      const shots = searchShots(app.shots.items.filter((s) => s.text), q).length;
      groups.push(['More', [app.sample && { ic: 'ask', name: `Ask Claude About My Notes: ${q}`, run: () => askNotes(app, q) }, shots && { ic: 'shots', name: `${shots} ${shots === 1 ? 'screenshot has' : 'screenshots have'} these words`, run: () => app.go({ name: 'shots', query: q }) }, mode === 'all' && { ic: 'plus', name: `New page “${q}”`, run: () => app.newPage({ title: q }) }].filter(Boolean)]);
    }
    if (!q && app.sample && mode === 'all') groups.at(-1)[1].unshift({ ic: 'ask', name: 'Ask Claude About My Notes', run: () => askNotes(app) });
    rows = groups.flatMap(([, r]) => r); at = 0;
    let i = 0;
    list.replaceChildren(...groups.filter(([, r]) => r.length).flatMap(([name, rs]) => [el('p.menu-head', { role: 'presentation' }, name), ...rs.map((r) => { const n = i++; return el('div.hit', { role: 'option', id: `hit-${n}`, onclick: () => pick(r), onpointermove: () => { if (at !== n) { at = n; mark(false); } } }, icon(r.ic), el('span.hit-main', {}, el('span', { lang: langOf(r.name) }, r.name), r.snippet && el('small', { lang: langOf(r.snippet.map((s) => s.text).join('')) }, hits(r.snippet))), r.where && el('small.where', {}, r.where), r.keys && el('kbd', {}, keys(r.keys))); })]));
    if (!rows.length) list.replaceChildren(el('p.ct-muted', {}, 'Nothing found.'));
    mark(true);
  }
  const cmd = (c) => ({ ic: c.ic, name: c.name, keys: c.keys, run: () => command(c.id) });
  function mark(scroll) {
    list.querySelectorAll('.hit').forEach((h, i) => { h.setAttribute('aria-selected', String(i === at)); if (i === at && scroll) h.scrollIntoView({ block: 'nearest' }); });
    input.setAttribute('aria-activedescendant', rows.length ? `hit-${at}` : '');
  }
  input.oninput = draw;
  input.onkeydown = (e) => {
    if (e.isComposing) return;
    const d = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (d && rows.length) { e.preventDefault(); at = (at + d + rows.length) % rows.length; mark(true); }
    if (e.key === 'Enter' && rows[at]) { e.preventDefault(); pick(rows[at]); }
  };
  draw(); input.focus(); input.select();
}
