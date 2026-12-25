// The only owner of pages, in memory and on disk. No DOM. Rules: opening never writes, a write never lands on a version we have not seen,
// a file that cannot be read is listed and left alone.
import { ROOT, FOLDERS, newId, newPage, pathFor } from './pages.js';
import { readPage, writePage, cleanBody } from './format.js';

export const DIRS = [...new Set(Object.values(FOLDERS))].map((d) => `${ROOT}/${d}`);
const DELAY = 600;
const AT_ONCE = 8; // the desktop refuses more than 32 calls in flight, and other parts of the app need some
const nfc = (s) => s.normalize('NFC');
const now = () => new Date().toISOString();
const missing = (e) => /^ENOENT/.test(e?.message || '');

/**
 * @typedef {Object} Entry
 * @property {import('./pages.js').Page} page
 * @property {string} path          where it is on disk, or will be
 * @property {import('./format.js').Source|null} src  the file as it was read; what is not changed is written from it
 * @property {number|null} mtime    of the version we last read or wrote; null when nothing is on disk yet
 * @property {string|null} text     that version
 * @property {number} rev           goes up with every change in memory
 * @property {number} saved         the rev that is on disk
 * @property {string|null} error    why the last save failed
 * @property {boolean=} named       a new page got its final file name
 */

export async function pool(items, n, job) {
  const it = items[Symbol.iterator]();
  await Promise.all(Array.from({ length: n }, async () => { for (let x = it.next(); !x.done; x = it.next()) await job(x.value); }));
}

/** At most n jobs at a time, in order. */
export function gate(n) {
  let free = n; const line = [];
  return async (job) => {
    if (free) free--; else await new Promise((r) => line.push(r));
    try { return await job(); } finally { if (line.length) line.shift()(); else free++; }
  };
}

/**
 * @param desk     anything with d.fs and d.shell
 * @param o.drafts  where unsaved text survives a quit: {getItem,setItem,removeItem}
 * @param o.full    '~/x' to an absolute path, for calls that do not know '~'
 */
export function createStore(desk, { delay = DELAY, drafts = null, full = (p) => p } = {}) {
  const { fs } = desk.d;
  /** @type {Map<string, Entry>} */
  const entries = new Map();
  const byPath = new Map();
  const unreadable = new Map(); // path -> reason
  const listeners = new Set(), held = new Set();
  const timers = new Map(), writing = new Map();
  const oneOfEight = gate(AT_ONCE);
  let scanning = null, kids = null, kept = false;

  const emit = (ids, source, file = null) => { if (source !== 'save') kids = null; for (const f of [...listeners]) f({ ids: new Set(ids), source, file }); };
  const dirty = (e) => e.rev !== e.saved;
  const put = (e) => { entries.set(e.page.id, e); byPath.set(nfc(e.path), e); };
  const drop = (e) => { if (entries.get(e.page.id) === e) entries.delete(e.page.id); if (byPath.get(nfc(e.path)) === e) byPath.delete(nfc(e.path)); clearTimeout(timers.get(e)); timers.delete(e); };

  /**
   * The one list of open fields whose text is not in a page yet: hold(take) adds one, the result takes it off.
   * take({closing}) puts the text into its page now. closing: the window or the screen goes away, so text without a page needs one too.
   */
  const hold = (take) => { held.add(take); return () => held.delete(take); };
  const settle = ({ closing = false } = {}) => { for (const take of [...held]) take({ closing }); };

  // ---------- reading ----------

  const HELPER = 'a Finder helper file'; // "._name" next to a file on some disks; not a page and not worth a word
  /** True when saving this text would destroy bytes that are not UTF-8. */
  async function broken(path, text) {
    if (!text.includes('\uFFFD')) return false;
    try { new TextDecoder('utf-8', { fatal: true }).decode(await fs.readFile(path)); return false; } catch { return true; }
  }
  async function readFile(path) {
    const stat = await fs.stat(path);
    const text = await fs.readFile(path, 'utf8');
    if (await broken(path, text)) throw new Error(/\/\._[^/]*$/.test(path) && text.startsWith('\0') ? HELPER : 'This file is not UTF-8 text.');
    return { text, stat, ...readPage(text, path, stat) };
  }

  /** The id inside a file, unless another file already uses it: a copy made in Finder must not hide the original. */
  function freeId(page, path) {
    if (!entries.has(page.id)) return page.id;
    const other = readPage('', path).page.id;
    if (!entries.has(other)) return other;
    let id; do id = newId(); while (entries.has(id)); return id;
  }

  async function listFiles() {
    const paths = [];
    for (const dir of DIRS) {
      let names;
      try { names = await fs.readdir(dir); }
      catch (e) { if (missing(e)) continue; throw e; }
      for (const f of names) if (!f.isDirectory && /\.md$/i.test(f.name)) paths.push(`${dir}/${f.name}`);
    }
    return paths;
  }

  function adopt(path, { page, src, text, stat }) {
    page.id = freeId(page, path);
    const e = { page, path, src, text, mtime: stat.mtimeMs, rev: 0, saved: 0, error: null };
    put(e);
    return e;
  }

  async function readAll(paths) {
    const got = new Map();
    await pool(paths, AT_ONCE, async (path) => {
      try { got.set(path, await readFile(path)); unreadable.delete(path); }
      catch (e) { if (missing(e) || e.message === HELPER) unreadable.delete(path); else unreadable.set(path, e.message); }
    });
    // The file whose name carries the id keeps it, so which of two copies is "the original" does not depend on reading order.
    return [...got].sort(([a, x], [b, y]) => own(b, y) - own(a, x) || (a < b ? -1 : 1));
  }
  const own = (path, r) => Number(path.endsWith(`${r.page.id}.md`));

  /** Reads the folders again: new files appear, changed ones reload unless they have unsaved changes, missing ones go. */
  function rescan() {
    return (scanning ??= scan().finally(() => { scanning = null; }));
  }
  async function scan() {
    const paths = await listFiles(); // throws before anything is touched, so a folder that cannot be listed never looks empty
    const here = new Set(paths.map(nfc)), changed = new Set(), bad = [...unreadable.keys()].join();
    const fresh = [], again = [];
    for (const k of unreadable.keys()) if (!here.has(nfc(k))) unreadable.delete(k);
    await pool(paths, AT_ONCE, async (path) => {
      const e = byPath.get(nfc(path));
      if (!e) { fresh.push(path); return; }
      if (dirty(e) || writing.has(e)) return;
      const was = e.mtime, stat = await fs.stat(path).catch(() => null);
      if (stat && stat.mtimeMs !== was) again.push([path, e, was, e.rev]);
    });
    const gone = [];
    await pool([...entries.values()].filter((e) => e.mtime !== null && !here.has(nfc(e.path))), AT_ONCE, async (e) => {
      // Asked again: a page saved for the first time during this scan is not in the listing either.
      if (await fs.stat(e.path).then(() => false, missing) && !writing.has(e)) gone.push(e);
    });

    const added = await readAll(fresh), reread = new Map(await readAll(again.map(([p]) => p)));
    settle(); // letters still inside an open field count as unsaved from here on; nothing below waits
    for (const [path, r] of added) {
      if (byPath.has(nfc(path))) continue; // we created it while reading
      const moved = gone.find((e) => e.page.id === r.page.id);
      if (moved) { // renamed in Finder
        gone.splice(gone.indexOf(moved), 1); byPath.delete(nfc(moved.path));
        moved.path = path; byPath.set(nfc(path), moved);
        if (!dirty(moved)) Object.assign(moved, { page: r.page, src: r.src, text: r.text, mtime: r.stat.mtimeMs });
        changed.add(moved.page.id);
      } else changed.add(adopt(path, r).page.id);
    }
    for (const [path, e, was, rev] of again) {
      const r = reread.get(path);
      if (!r || dirty(e) || writing.has(e) || e.mtime !== was || e.rev !== rev || entries.get(e.page.id) !== e) continue;
      Object.assign(e, { page: { ...r.page, id: e.page.id }, src: r.src, text: r.text, mtime: r.stat.mtimeMs });
      changed.add(e.page.id);
    }
    for (const e of gone) if (!dirty(e) && !writing.has(e) && entries.get(e.page.id) === e) { drop(e); changed.add(e.page.id); }
    if (changed.size || [...unreadable.keys()].join() !== bad) emit(changed, 'disk');
    return changed;
  }

  async function load() {
    for (const dir of DIRS) await fs.mkdir(dir, { recursive: true });
    await rescan();
    await restoreDrafts();
  }

  // ---------- writing ----------

  /** A page that was just made and has no words yet. Its first save waits for a title, because the file is named after it once and for good. */
  const blank = (e) => e.mtime === null && !e.page.title && !e.page.body && !e.page.trashed;
  function schedule(e) {
    clearTimeout(timers.get(e));
    timers.set(e, setTimeout(() => save(e).catch(() => {}), e.error ? Math.max(delay, 5000) : blank(e) ? delay * 15 : delay));
  }

  /** One write per page at a time. Resolves when nothing is left to save; rejects when the disk refused. */
  function save(e, turn = oneOfEight) {
    clearTimeout(timers.get(e)); timers.delete(e);
    if (writing.has(e)) return writing.get(e);
    const p = (async () => {
      while (dirty(e) && entries.get(e.page.id) === e) await turn(() => writeOnce(e));
    })().then(() => { if (e.error) { e.error = null; } }, (err) => { e.error = err.message; throw err; })
      .finally(() => { writing.delete(e); if (kept) keepDrafts(); emit([], 'save'); if (e.error) schedule(e); });
    writing.set(e, p);
    emit([], 'save');
    return p;
  }

  async function writeOnce(e) {
    const rev = e.rev, stat = await fs.stat(e.path).catch((err) => { if (missing(err)) return null; throw err; });
    if (e.mtime === null && !stat && !e.named) { e.named = true; rename(e, pathFor(e.page)); return; }
    if (stat && e.mtime === null) { rename(e, e.path.replace(/\.md$/, ` ${newId()}.md`)); return; } // a new page never takes over a file that is already there
    if (stat && stat.mtimeMs !== e.mtime) {
      const text = await fs.readFile(e.path, 'utf8');
      if (await broken(e.path, text)) await keepBytes(e); else if (text !== e.text) await keepOther(e, text);
      e.mtime = stat.mtimeMs; e.text = text;
      return; // look again before writing
    }
    const text = writePage(e.page, e.src);
    if (stat && text === e.text) { e.saved = rev; return; }
    await fs.mkdir(e.path.slice(0, e.path.lastIndexOf('/')), { recursive: true });
    const target = stat ? await fs.realpath(e.path).catch(() => e.path) : e.path; // write through a link instead of replacing it
    const tmp = `${target}.${newId()}.tmp`;
    try {
      await fs.writeFile(tmp, text, 'utf8');
      const { mtimeMs } = await fs.stat(tmp);
      await fs.rename(tmp, target);
      Object.assign(e, { mtime: mtimeMs, text, saved: rev });
    } catch (err) { await fs.rm(tmp, { force: true }).catch(() => {}); throw err; }
  }

  /** Another program changed the file while we had changes: its version becomes a page of its own first. */
  async function keepOther(e, text) {
    const { page, src } = readPage(text, e.path);
    const other = { ...page, id: unusedId(), title: `${page.title || 'Untitled'} (other version)`, parent: e.page.parent, order: e.page.order + 1 };
    const o = { page: other, path: pathFor(other), src, text: null, mtime: null, rev: 1, saved: 0, error: null };
    put(o);
    try { await save(o, (job) => job()); } catch (err) { drop(o); throw err; } // inside the turn of e
    emit([other.id], 'conflict');
  }

  /** The same when that version is not UTF-8: no page could show it without changing it, so the file itself is copied. */
  async function keepBytes(e) {
    const path = pathFor({ ...e.page, id: unusedId(), title: `${e.page.title || 'Untitled'} (other version)` });
    await fs.copyFile(e.path, path);
    unreadable.set(path, 'This file is not UTF-8 text.');
    emit([], 'conflict', path);
  }

  const unusedId = () => { let id; do id = newId(); while (entries.has(id)); return id; };
  const rename = (e, path) => { byPath.delete(nfc(e.path)); e.path = path; byPath.set(nfc(path), e); };

  async function flush() {
    settle({ closing: true });
    kept = false; keepDrafts();
    const all = [...entries.values()].filter((e) => dirty(e) || writing.has(e));
    const done = await Promise.allSettled(all.map((e) => save(e)));
    return done.every((r) => r.status === 'fulfilled');
  }

  // Unsaved pages are also kept in the window's own storage, because a write may not finish when the app quits.
  const DRAFTS = 'ledge.unsaved';
  function keepDrafts() {
    if (!drafts) return;
    const left = [...entries.values()].filter(dirty);
    if (kept && left.length > 20) return; // what is stored already covers these; it is cleared when all are saved
    const list = left.map((e) => ({ path: e.path, text: writePage(e.page, e.src), base: e.mtime }));
    try { if (list.length) drafts.setItem(DRAFTS, JSON.stringify(list)); else drafts.removeItem(DRAFTS); kept = list.length > 0; } catch { /* full or blocked; the normal save still runs */ }
  }
  async function restoreDrafts() {
    let list = [];
    try { list = JSON.parse(drafts?.getItem(DRAFTS) || '[]'); } catch { return; }
    const ids = [];
    for (const d of list) {
      const { page, src } = readPage(d.text, d.path), e = byPath.get(nfc(d.path));
      if (e?.text === d.text) continue;
      if (e && e.mtime === d.base) { Object.assign(e, { page: { ...page, id: e.page.id }, src, rev: e.rev + 1 }); ids.push(e.page.id); schedule(e); continue; }
      const other = { ...page, id: entries.has(page.id) ? unusedId() : page.id, title: e ? `${page.title || 'Untitled'} (other version)` : page.title };
      const o = { page: other, path: e || unreadable.has(d.path) ? pathFor(other) : d.path, src, text: null, mtime: null, rev: 1, saved: 0, error: null };
      put(o); ids.push(other.id); schedule(o);
    }
    if (ids.length) emit(ids, 'disk');
    keepDrafts();
  }

  // ---------- changing ----------

  const touch = (e) => { e.rev++; schedule(e); };

  /** @returns {import('./pages.js').Page} */
  const create = (fields = {}) => addMany([{ ...fields, id: undefined }])[0];
  /** Several pages at once, told to the screen once. `src` is the file it comes from (format.js). An id that is given and free is kept, so pages can point at each other. */
  function addMany(list) {
    const pages = list.map(({ src = null, ...fields }) => {
      const given = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
      const page = newPage({ ...given, id: fields.id && !entries.has(fields.id) ? fields.id : unusedId() });
      const e = { page, path: pathFor(page), src, text: null, mtime: null, rev: 1, saved: 0, error: null };
      put(e); schedule(e);
      return page;
    });
    emit(pages.map((p) => p.id), 'local');
    return pages;
  }

  /** Pages are replaced, never edited in place, so a view can keep the one it drew. quiet: keep the updated time (moving, marking as read). */
  const update = (id, patch, o) => updateMany([[id, patch]], o)[0] ?? null;
  /** list: [[id, patch]]. One operation, one event. Resolves the pages as they are now. */
  function updateMany(list, { quiet = false } = {}) {
    const changed = [], at = now();
    const pages = list.map(([id, patch]) => {
      const e = entries.get(id);
      if (!e) return null;
      if (Object.keys(patch).every((k) => JSON.stringify(patch[k]) === JSON.stringify(e.page[k]))) return e.page;
      e.page = { ...e.page, ...patch, id, ...(!quiet && { updated: at }) };
      touch(e); changed.push(id);
      return e.page;
    });
    if (changed.length) emit(changed, 'local');
    return pages;
  }

  // ---------- the tree ----------

  const get = (id) => entries.get(id)?.page ?? null;
  const all = () => Array.from(entries.values(), (e) => e.page);

  /** Children by parent id, '' for the top. A parent that is missing, in the trash, or its own descendant counts as the top, so no page is ever unreachable. */
  function childMap() {
    if (kids) return kids;
    kids = new Map();
    for (const p of all()) {
      if (p.trashed) continue;
      const key = parentOf(p) ?? '';
      if (!kids.has(key)) kids.set(key, []);
      kids.get(key).push(p);
    }
    for (const list of kids.values()) list.sort((a, b) => a.order - b.order || (a.created < b.created ? -1 : 1) || (a.id < b.id ? -1 : 1));
    return kids;
  }
  function parentOf(p) {
    const up = p.parent && get(p.parent);
    if (!up || (up.trashed && !p.trashed)) return null;
    const seen = new Set([p.id]);
    for (let q = up; q; q = q.parent && get(q.parent)) { if (seen.has(q.id)) return null; seen.add(q.id); }
    return p.parent;
  }
  const children = (id) => childMap().get(id ?? '') ?? [];
  const path = (id) => { const out = []; for (let p = get(id); p; p = get(parentOf(p))) out.unshift(p); return out; };
  const inside = (id, root) => path(id).some((p) => p.id === root);

  /** Moves a page into `parent` (null for the top), before `beforeId` or last. False when that would put it inside itself. */
  function move(id, parent, beforeId = null) {
    if (!get(id) || (parent && (!get(parent) || inside(parent, id)))) return false;
    const list = children(parent).filter((p) => p.id !== id);
    let at = beforeId ? list.findIndex((p) => p.id === beforeId) : list.length;
    if (at < 0) at = list.length;
    const before = list[at - 1]?.order, after = list[at]?.order;
    let order = before === undefined ? (after === undefined ? Date.now() : after - 1024) : after === undefined ? Math.max(before + 1024, Date.now()) : (before + after) / 2;
    const others = [];
    if (order === before || order === after) { // no room left between the two
      list.splice(at, 0, get(id));
      list.forEach((p, i) => { if (p.id !== id) others.push([p.id, { order: (i + 1) * 1024 }]); });
      order = (at + 1) * 1024;
    }
    updateMany([...others, [id, { parent: parent ?? null, order }]], { quiet: true });
    return true;
  }

  /** Every page below, whatever its state. */
  function under(id) {
    const by = new Map(), out = new Set();
    for (const p of all()) if (p.parent) { if (!by.has(p.parent)) by.set(p.parent, []); by.get(p.parent).push(p.id); }
    for (const line = [id]; line.length;) for (const x of by.get(line.pop()) ?? []) if (!out.has(x)) { out.add(x); line.push(x); }
    return out;
  }

  /** Puts a page and everything in it in the trash. Returns the ids, for undo. */
  function trash(id) {
    const at = now(), ids = [id, ...[...under(id)].filter((x) => x !== id && !get(x).trashed)];
    updateMany(ids.map((x) => [x, { trashed: at }]), { quiet: true });
    return ids;
  }
  /** Brings back a page and what was thrown away together with it. */
  function restore(id) {
    const at = get(id)?.trashed;
    updateMany([id, ...under(id)].filter((x) => get(x)?.trashed === at).map((x) => [x, { trashed: null }]), { quiet: true });
  }
  /** Moves the files of trashed pages to the Mac's Trash. Resolves how many could not be moved. */
  async function emptyTrash() {
    let failed = 0;
    const waiting = (e) => entries.get(e.page.id) === e && !!e.page.trashed; // asked again after every wait: it may have been restored
    for (const e of [...entries.values()].filter(waiting)) {
      if (!waiting(e)) continue;
      try {
        await save(e);
        if (!waiting(e)) continue;
        await Promise.resolve(desk.d.shell.trashItem(full(e.path))).catch(() => {}); // what counts is whether the file is gone
        if (await fs.stat(e.path).then(() => true, (err) => !missing(err))) { failed++; continue; }
      } catch { failed++; continue; }
      if (waiting(e)) drop(e);
      else { Object.assign(e, { mtime: null, text: null, named: true, rev: e.rev + 1 }); schedule(e); } // restored while its file was on the way: write it again
    }
    keepDrafts();
    emit([], 'local');
    return failed;
  }

  return {
    load, rescan, flush, hold, settle, create, addMany, update, updateMany, move, trash, restore, emptyTrash, get, all, children, path, inside, unreadable, cleanBody,
    file: (id) => entries.get(id)?.path ?? null,
    live: () => all().filter((p) => !p.trashed),
    /** 'saved' | 'saving' | 'error', and the reason */
    status() {
      const bad = [...entries.values()].find((e) => e.error);
      if (bad) return { state: 'error', reason: bad.error };
      return { state: writing.size || [...entries.values()].some((e) => dirty(e) && !blank(e)) ? 'saving' : 'saved' };
    },
    onChange: (f) => { listeners.add(f); return () => listeners.delete(f); },
  };
}
