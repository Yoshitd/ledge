// Tables and boards: columns, cells, order, filter, groups. No DOM. Rows are pages; a value of another type than its column is shown as text, never thrown away.
import { newId } from './pages.js';

/** One entry per column type. show: value to text; read: what was typed to a value (undefined = empty); order: comparable value. */
export const TYPES = {
  text: { name: 'Text', show: String, read: (s) => s.trim() || undefined, order: (v) => String(v).toLowerCase() },
  number: { name: 'Number', show: String, read: (s) => { const t = s.trim(); if (!t) return undefined; const n = t.replace(/\s/g, '').replace(',', '.'); return /^[-+]?(?:0|[1-9]\d*)?(?:\.\d+)?$/.test(n) && Math.abs(+n) <= Number.MAX_SAFE_INTEGER ? +n : t; /* a phone number or a very long one would lose digits */ }, order: (v) => (typeof v === 'number' ? v : Number.parseFloat(v)) },
  date: { name: 'Date', show: (v) => { const d = /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T12:00`); return d && !isNaN(d) ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : String(v); }, read: (s) => s.trim() || undefined, order: String },
  check: { name: 'Checkbox', show: (v) => (v === true ? 'Yes' : v === false ? 'No' : String(v)), read: (s) => s === 'true' || undefined, order: (v) => Number(v === true) },
  select: { name: 'Select', show: String, read: (s) => s.trim() || undefined, order: String },
  url: { name: 'Link', show: String, read: (s) => { const t = s.trim(); return !t ? undefined : /^[a-z][a-z0-9+.-]*:/i.test(t) || !/\./.test(t) ? t : `https://${t}`; }, order: (v) => String(v).toLowerCase() },
};
const typeOf = (col) => TYPES[col.type] ?? TYPES.text;
const empty = (v) => v === undefined || v === null || v === '';

/** A value as text to edit. */
export const typed = (v) => (empty(v) ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v));
export const show = (col, row) => { const v = row.cells[col.id]; return empty(v) ? '' : typeof v === 'object' ? typed(v) : typeOf(col).show(v); };
export const readCell = (col, typed) => typeOf(col).read(typed);
/** New cells for a row; an empty value removes the key. */
export function withCell(row, colId, value) { const { [colId]: _, ...rest } = row.cells; return empty(value) ? rest : { ...rest, [colId]: value }; }

/** sort: null or {by: 'title' or column id, down}. Empty cells always go last. */
export function sortRows(rows, columns, sort) {
  if (!sort) return rows;
  const col = columns.find((c) => c.id === sort.by);
  if (!col && sort.by !== 'title') return rows;
  const key = (r) => { if (!col) return r.title.toLowerCase(); const v = r.cells[col.id]; if (empty(v)) return col.type === 'check' ? 0 : null; if (col.type === 'select') { const i = (col.options || []).indexOf(v); return i < 0 ? 1e6 : i; } const k = typeOf(col).order(v); return Number.isNaN(k) ? null : k; };
  const cmp = (a, b) => (typeof a === 'string' && typeof b === 'string' ? a.localeCompare(b, ['bg', 'en'], { numeric: true }) : a < b ? -1 : a > b ? 1 : 0);
  return rows.map((r) => [key(r), r]).sort(([a], [b]) => (a === null || b === null ? (a === null) - (b === null) : cmp(a, b) * (sort.down ? -1 : 1))).map(([, r]) => r);
}
export function filterRows(rows, columns, text) {
  const ws = text.normalize('NFC').toLowerCase().split(/\s+/).filter(Boolean);
  if (!ws.length) return rows;
  return rows.filter((r) => { const all = [r.title, ...r.tags, ...columns.map((c) => show(c, r))].join(' ').normalize('NFC').toLowerCase(); return ws.every((w) => all.includes(w)); });
}
export const groupColumn = (columns) => columns.find((c) => c.type === 'select') ?? null;
/** Board columns in option order; a value that is not an option gets a column too, so no card can disappear. */
export function groupRows(rows, col) {
  const names = [...new Set([...(col.options || []), ...rows.map((r) => r.cells[col.id]).filter((v) => !empty(v)).map(String)])];
  const none = rows.filter((r) => empty(r.cells[col.id]));
  return [...names.map((name) => ({ name, rows: rows.filter((r) => String(r.cells[col.id] ?? '') === name) })), { name: null, rows: none }];
}

// Changes to the columns. Each returns a new array. Deleting a column keeps the values in the rows, so undo brings everything back.
export const addColumn = (cols, type = 'text', name = '') => [...cols, { id: newId(), name: name || unique(cols, TYPES[type].name), type, ...(type === 'select' && { options: [] }) }];
const unique = (cols, name) => { let n = name; for (let i = 2; cols.some((c) => c?.name === n); i++) n = `${name} ${i}`; return n; };
export const changeColumn = (cols, id, patch) => cols.map((c) => (c?.id === id ? { ...c, ...patch } : c));
export const removeColumn = (cols, id) => cols.filter((c) => c?.id !== id);
/** Puts a deleted column back near its old place; columns made since then stay. */
export const insertColumn = (cols, col, at) => (cols.some((c) => c?.id === col.id) ? cols : [...cols.slice(0, at), col, ...cols.slice(at)]);
export function moveColumn(cols, id, by) { const i = cols.findIndex((c) => c?.id === id), j = i + by; if (i < 0 || j < 0 || j >= cols.length) return cols; const out = [...cols]; out.splice(j, 0, ...out.splice(i, 1)); return out; }
export const addOption = (cols, id, name) => cols.map((c) => (c?.id === id && !options(c).includes(name) ? { ...c, options: [...options(c), name] } : c));
const options = (c) => (Array.isArray(c.options) ? c.options.filter((o) => typeof o === 'string' || typeof o === 'number').map(String) : []);
/** The columns as the screen can use them. What a file written by hand says differently is left out here and stays in the file. */
export const goodColumns = (cols) => cols.filter((c) => c && typeof c.id === 'string' && typeof c.name === 'string').map((c) => ({ ...c, type: Object.hasOwn(TYPES, c.type) ? c.type : 'text', ...((c.type === 'select' || c.options !== undefined) && { options: options(c) }) }));
