// A list page as a table or a board. Rows are pages; cells live in each row's own file.
import { el, toast } from './kit.js';
import { icon, iconBtn, menu, btn, keepFocus, langOf, askText } from './ui.js';
import { TYPES, show, readCell, withCell, sortRows, filterRows, groupColumn, groupRows, addColumn, changeColumn, removeColumn, insertColumn, moveColumn, addOption, goodColumns, typed } from './lists.js';
import { pageMenu } from './page.js';

let down = false;
addEventListener('pointerdown', () => { down = true; }, true);
addEventListener('pointerup', () => { down = false; }, true);
const afterClick = (f) => (down ? addEventListener('pointerup', () => setTimeout(f), { once: true, capture: true }) : setTimeout(f));

const sorts = new Map(); // list id -> {by, down}; how a list is sorted is for this visit, the saved order stays

export function listView(app, id) {
  const { store } = app;
  let filter = '', editing = null; // {row, col}: the cell with an open input
  let release = () => {};          // takes that input off the store's list of open fields
  const get = () => store.get(id), cols = () => goodColumns(get().columns);
  const setCols = (columns) => store.update(id, { columns });
  const set = (row, col, value) => { const now = store.get(row.id); if (now) store.update(row.id, { cells: withCell(now, col.id, value) }); };

  const search = el('input.ct-input.k-input.list-filter', { type: 'search', placeholder: 'Filter', 'aria-label': 'Filter rows', oninput: () => { filter = search.value; draw(); } });
  const tools = el('div.list-tools'), box = el('div.list-box'), root = el('div.list', {}, tools, box);

  function draw() {
    const p = get(); if (!p) return;
    const view = (name, label) => el('button', { type: 'button', 'data-key': `view-${name}`, 'aria-pressed': String(p.view === name), onclick: () => store.update(id, { view: name }, { quiet: true }) }, icon(name), label);
    keepFocus(tools, () => tools.replaceChildren(el('div.seg', { role: 'group', 'aria-label': 'View' }, view('table', 'Table'), view('board', 'Board')), search, btn(p.view === 'board' ? 'New Card' : 'New Row', () => newRow({}), { ic: 'plus', 'data-key': 'new-row' })));
    const f = document.activeElement;
    if (editing && box.contains(f) && f.dataset.key === `${editing.row}:${editing.col}` && f.matches('.cell-input')) return; // do not take the input away while typing
    const rows = sortRows(filterRows(store.children(id), cols(), filter), cols(), sorts.get(id));
    const left = box.firstElementChild?.scrollLeft ?? 0;
    keepFocus(box, () => box.replaceChildren(p.view === 'board' ? board(rows) : table(rows)));
    if (box.firstElementChild) box.firstElementChild.scrollLeft = left;
  }

  function newRow(cells, open = false) {
    filter = search.value = '';
    const row = store.create({ title: '', parent: id, cells });
    if (open) app.openPage(row.id); else { editing = { row: row.id, col: 'title' }; draw(); }
  }

  // ---------- one cell ----------

  /** Shows a value; a click, Enter or F2 opens its editor. */
  function cell(row, col, tag = 'td') {
    const key = `${row.id}:${col.id}`, label = `${col.name}, ${row.title || 'Untitled'}`;
    if (editing?.row === row.id && editing.col === col.id) return el(`${tag}.cell`, {}, input(row, col));
    if (col.type === 'check') return el(`${tag}.cell`, {}, el('input.tick', { type: 'checkbox', checked: row.cells[col.id] === true, 'aria-label': label, 'data-key': key, onchange: (e) => set(row, col, e.target.checked || undefined) }));
    const v = show(col, row);
    const open = (e) => (col.type === 'select' ? choose(e.currentTarget, row, col) : edit(row.id, col.id));
    const box = el('button.value', { type: 'button', 'data-key': key, 'aria-label': `${label}: ${v || 'empty'}`, 'aria-haspopup': col.type === 'select' ? 'menu' : null, lang: langOf(v), onclick: open, onkeydown: (e) => { if (e.key === 'F2') open(e); if (e.key === 'Delete' || e.key === 'Backspace') set(row, col, undefined); } },
      v ? (col.type === 'select' ? el('span.pill', { style: `--tone:${tone(col, v)}` }, v) : el(`span${/number|date/.test(col.type) ? '.mono' : ''}`, {}, v)) : '');
    return el(`${tag}.cell`, {}, col.type === 'url' && v ? el('div.cell-in', {}, box, iconBtn('open', `Open ${v}`, () => app.open(v), { tabIndex: -1 })) : box);
  }
  function edit(rowId, colId) { editing = { row: rowId, col: colId }; draw(); }
  function input(row, col) {
    const isTitle = col.id === 'title';
    let old = isTitle ? row.title : typed(row.cells[col.id]);
    const f = el('input.cell-input', { type: col.type === 'date' && (old === '' || /^\d{4}-\d{2}-\d{2}$/.test(old)) ? 'date' : 'text', inputMode: col.type === 'number' ? 'decimal' : '', value: old, 'aria-label': col.name, 'data-key': `${row.id}:${col.id}` });
    let over = false;
    const keep = () => { if (f.value === old) return; old = f.value; if (isTitle) store.update(row.id, { title: f.value.trim() }); else set(row, col, readCell(col, f.value)); };
    release(); const off = store.hold(keep); release = off;
    const end = (save, next = null) => {
      if (over) return; over = true; editing = null; off();
      const back = f.dataset.key;
      if (save) keep();
      editing = next; draw();
      if (!next) box.querySelector(`[data-key="${CSS.escape(back)}"]`)?.focus();
    };
    f.onkeydown = (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') { e.preventDefault(); end(true); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); end(false); }
      else if (e.key === 'Tab') { const to = beside(row.id, col.id, e.shiftKey ? -1 : 1); if (to) { e.preventDefault(); end(true, to.type === 'check' || to.type === 'select' ? null : { row: row.id, col: to.id }); if (/check|select/.test(to.type)) box.querySelector(`[data-key="${CSS.escape(`${row.id}:${to.id}`)}"]`)?.focus(); } }
    };
    f.onblur = () => {
      if (over) return; over = true;
      // Redrawing now would take away the cell being clicked, so it waits until the click is done.
      afterClick(() => { off(); keep(); if (editing?.row === row.id && editing.col === col.id) editing = null; draw(); });
    };
    setTimeout(() => { if (f.isConnected) { f.focus(); if (f.type === 'text') f.select(); } });
    return f;
  }
  const beside = (_, colId, d) => { const all = [{ id: 'title', type: 'text' }, ...cols()]; return all[all.findIndex((c) => c.id === colId) + d]; };
  const tone = (col, v) => { const i = (col.options || []).indexOf(v); return i < 0 ? 'var(--line)' : ['var(--second)', 'var(--accent)', 'var(--support)', 'var(--warn)', 'var(--danger)', 'var(--good)'][i % 6]; };

  function choose(at, row, col) {
    const now = row.cells[col.id];
    menu(at, [...(col.options || []).map((o) => ({ label: o, on: o === now, run: () => set(row, col, o) })), '-',
      { label: 'New Option', ic: 'plus', run: async () => { const o = await askText('New Option', '', { action: 'Add' }); if (o) { setCols(addOption(get().columns, col.id, o)); set(row, col, o); } } },
      now !== undefined && { label: 'Clear', ic: 'close', run: () => set(row, col, undefined) }]);
  }

  // ---------- table ----------

  function table(rows) {
    const cs = cols(), sort = sorts.get(id);
    const by = (col) => { const s = sorts.get(id); if (s?.by !== col) sorts.set(id, { by: col, down: false }); else if (!s.down) sorts.set(id, { by: col, down: true }); else sorts.delete(id); draw(); };
    const head = (cid, name, extra) => el('th', { scope: 'col', 'aria-sort': sort?.by === cid ? (sort.down ? 'descending' : 'ascending') : null }, el('div.th', {}, el('button.th-name', { type: 'button', 'data-key': `sort-${cid}`, title: 'Sort', lang: langOf(name), onclick: () => by(cid) }, name, sort?.by === cid && icon(sort.down ? 'down' : 'up')), extra));
    const grid = el('table.sheet', { 'aria-label': get().title || 'List' }, el('thead', {}, el('tr', {}, head('title', 'Name'), cs.map((c) => head(c.id, c.name, iconBtn('more', `Column ${c.name}`, (e) => columnMenu(e.currentTarget, c), { 'data-key': `col-${c.id}` }))), el('th.add', {}, iconBtn('plus', 'Add column', (e) => addMenu(e.currentTarget), { 'data-key': 'add-col' })))),
      el('tbody', {}, rows.map((r) => el('tr', { oncontextmenu: (e) => { if (e.target.closest('input')) return; e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, pageMenu(app, r.id)); } },
        el('th.name', { scope: 'row' }, editing?.row === r.id && editing.col === 'title' ? input(r, { id: 'title', name: 'Name', type: 'text' }) : el('div.name-in', {}, el('button.row-title', { type: 'button', 'data-key': `${r.id}:title`, lang: langOf(r.title), onclick: () => app.openPage(r.id), onkeydown: (e) => { if (e.key === 'F2') { e.preventDefault(); edit(r.id, 'title'); } } }, r.title || 'Untitled'), iconBtn('edit', `Rename ${r.title || 'Untitled'}`, () => edit(r.id, 'title'), { tabIndex: -1 }), iconBtn('more', `Actions for ${r.title || 'Untitled'}`, (e) => menu(e.currentTarget, pageMenu(app, r.id)), { tabIndex: -1 }))),
        cs.map((c) => cell(r, c)), el('td')))));
    grid.onkeydown = (e) => { // arrows walk the cells
      if (!e.key.startsWith('Arrow') || e.target.matches('input:not(.tick)') || e.altKey) return;
      const td = e.target.closest('td,th'), tr = td?.parentElement; if (!tr) return;
      const to = { ArrowLeft: tr.children[td.cellIndex - 1], ArrowRight: tr.children[td.cellIndex + 1], ArrowUp: grid.rows[tr.rowIndex - 1]?.children[td.cellIndex], ArrowDown: grid.rows[tr.rowIndex + 1]?.children[td.cellIndex] }[e.key];
      const f = to?.querySelector('button,input'); if (f) { e.preventDefault(); f.focus(); }
    };
    return el('div.sheet-wrap', {}, grid, !rows.length && el('p.ct-note.none', {}, filter ? 'No row has these words.' : 'No rows yet. New Row adds the first one.'));
  }
  const addMenu = (at) => menu(at, [{ head: 'New column' }, ...Object.entries(TYPES).map(([type, t]) => ({ label: t.name, run: async () => { const name = await askText('New Column', t.name, { action: 'Add' }); if (name) setCols(addColumn(get().columns, type, name)); } }))]);
  function columnMenu(at, c) {
    const all = cols(), patch = (x) => setCols(changeColumn(get().columns, c.id, x));
    menu(at, [
      { label: 'Rename', ic: 'edit', run: async () => { const n = await askText('Rename Column', c.name); if (n) patch({ name: n }); } },
      { label: 'Change Type', ic: 'table', run: () => menu(at, Object.entries(TYPES).map(([type, t]) => ({ label: t.name, on: type === c.type, run: () => patch({ type, ...(type === 'select' && { options: [...new Set([...(c.options || []), ...store.children(id).map((r) => r.cells[c.id]).filter((v) => typeof v === 'string' && v)])] }) }) }))) },
      c.type === 'select' && { label: 'Edit Options', ic: 'numbers', run: async () => { const v = await askText('Options', (c.options || []).join(', '), { label: 'Separate them with commas' }); if (v !== null) patch({ options: [...new Set(v.split(',').map((x) => x.trim()).filter(Boolean))] }); } },
      { label: 'Move Left', ic: 'back', off: all[0]?.id === c.id, run: () => setCols(moveColumn(get().columns, c.id, -1)) }, { label: 'Move Right', ic: 'forward', off: all.at(-1)?.id === c.id, run: () => setCols(moveColumn(get().columns, c.id, 1)) }, '-',
      { label: 'Delete Column', ic: 'trash', danger: true, run: () => { const before = get().columns; const i = before.findIndex((x) => x?.id === c.id), own = before[i]; setCols(removeColumn(before, c.id)); toast(`Deleted the column ${c.name}`, { label: 'Undo', run: () => { if (get()) setCols(insertColumn(get().columns, own, i)); } }); } },
    ]);
  }

  // ---------- board ----------

  function board(rows) {
    const col = groupColumn(cols());
    if (!col) return el('div.empty.small', {}, el('p', {}, 'A board needs a Select column to group the cards by.'), btn('Add A Status Column', () => setCols([...get().columns, { ...addColumn([], 'select', 'Status')[0], options: ['To Do', 'Doing', 'Done'] }])));
    const groups = groupRows(rows, col), rest = cols().filter((c) => c.id !== col.id);
    const put = (rowId, name, before) => { const row = store.get(rowId); if (!row) return; if ((row.cells[col.id] ?? null) !== name) set(row, col, name ?? undefined); if (before !== rowId) store.move(rowId, id, before); };
    // Cards without a value get a lane only when there are any; the card menu can always put one there.
    return el('div.board', {}, groups.map((g, gi) => {
      if (g.name === null && !g.rows.length && groups.length > 1) return null;
      const lane = el('section.lane', { 'aria-label': g.name ?? `No ${col.name}` }, el('h3', { lang: langOf(g.name) }, g.name ?? `No ${col.name}`, el('span.mono', {}, String(g.rows.length))),
        el('div.cards', {}, g.rows.map((r) => {
          const c = el('div.card', { draggable: editing?.row !== r.id, ondragstart: (e) => { e.dataTransfer.setData('application/x-ledge-card', r.id); e.dataTransfer.effectAllowed = 'move'; }, oncontextmenu: (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, cardMenu(r)); } },
            editing?.row === r.id ? input(r, { id: 'title', name: 'Name', type: 'text' }) : el('button.card-title', { type: 'button', 'data-key': `${r.id}:title`, lang: langOf(r.title), 'aria-label': `${r.title || 'Untitled'}. Alt with left or right moves it.`, onclick: () => app.openPage(r.id), onkeydown: (e) => { const d = e.altKey && { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (d && groups[gi + d]) { e.preventDefault(); put(r.id, groups[gi + d].name, null); } } }, r.title || 'Untitled'),
            rest.map((x) => { const v = show(x, r); return v && x.type !== 'check' || r.cells[x.id] === true ? el('p.card-line', { lang: langOf(v) }, el('span', {}, `${x.name} `), x.type === 'check' ? icon('check') : v) : null; }),
            iconBtn('more', `Actions for ${r.title || 'Untitled'}`, (e) => menu(e.currentTarget, cardMenu(r)), { tabIndex: -1 }));
          return c;
        })), el('button.lane-add', { type: 'button', 'data-key': `add-${g.name}`, onclick: () => newRow(g.name === null ? {} : { [col.id]: g.name }) }, icon('plus'), 'Add Card'));
      const cardMenu = (r) => [{ head: `Move to` }, ...groups.map((x) => ({ label: x.name ?? `No ${col.name}`, on: x === g, run: () => put(r.id, x.name, null) })), '-', { label: 'Rename', ic: 'edit', run: () => edit(r.id, 'title') }, ...pageMenu(app, r.id).filter((m) => m !== '-' && m && !/^(Rename|New Page Inside)$/.test(m.label))];
      lane.ondragover = (e) => { if (e.dataTransfer.types.includes('application/x-ledge-card')) { e.preventDefault(); lane.dataset.over = '1'; } };
      lane.ondragleave = (e) => { if (!lane.contains(e.relatedTarget)) delete lane.dataset.over; };
      lane.ondrop = (e) => { const rid = e.dataTransfer.getData('application/x-ledge-card'); if (!rid) return; e.preventDefault(); delete lane.dataset.over; const cards = [...lane.querySelectorAll('.card')], i = cards.findIndex((c) => { const b = c.getBoundingClientRect(); return e.clientY < b.top + b.height / 2; }); put(rid, g.name, i < 0 ? null : g.rows[i].id); };
      return lane;
    }));
  }

  draw();
  return { el: root, update: draw, destroy() { release(); } };
}

/** The cells of one row, shown on its own page. Returns a function that saves what is typed in them now. */
export function rowFields(app, box, list, row) {
  const { store } = app;
  const set = (col, v) => store.update(row.id, { cells: withCell(store.get(row.id), col.id, v) });
  const takes = [];
  box.replaceChildren(...goodColumns(list.columns).map((c) => {
    const v = typeof row.cells[c.id] === 'object' ? typed(row.cells[c.id]) : row.cells[c.id], fid = `f-${row.id}-${c.id}`;
    const f = c.type === 'check' ? el('input.tick', { type: 'checkbox', id: fid, checked: v === true, onchange: () => set(c, f.checked || undefined) })
      : c.type === 'select' ? el('select.field-in', { id: fid, onchange: () => set(c, f.value || undefined) }, ['', ...new Set([...(c.options || []), ...(v ? [String(v)] : [])])].map((o) => el('option', { value: o, selected: o === String(v ?? '') }, o || 'Empty')))
        : el('input.field-in', { id: fid, type: c.type === 'date' && (!v || /^\d{4}-\d{2}-\d{2}$/.test(v)) ? 'date' : 'text', value: v ?? '', placeholder: 'Empty', onchange: () => take() });
    let old = f.value; const take = () => { if (f.value === old) return; old = f.value; set(c, readCell(c, f.value)); };
    if (!/^(?:check|select)$/.test(c.type)) takes.push(take);
    return el('div.field', {}, el('label', { htmlFor: fid, lang: langOf(c.name) }, c.name), f, c.type === 'url' && v && iconBtn('open', `Open ${v}`, () => app.open(String(v))));
  }));
  return () => { for (const take of takes) take(); };
}
