// Screenshots and the words in them. Reads pictures, never changes them. Results stay on the Mac.
import { SUPPORT, abs, jsonFile, run } from './kit.js';
import { READ_TEXT } from './mac.js';
import { isImage } from './assets.js';
import { pool } from './store.js';
import { words, marked } from './search.js';

const PREFIXES = ['screenshot', 'screen shot', 'cleanshot', 'екранна снимка', 'снимка на екрана'];
export const isShot = (name) => isImage(name) && !name.startsWith('.') && PREFIXES.some((p) => name.normalize('NFC').toLowerCase().startsWith(p));
const BATCH = 40;

/** {files: {path: {mtime, text, failed?}}, langs} */
export const parseCache = (v) => ({ langs: Array.isArray(v?.langs) ? v.langs.map(String) : [], files: Object.fromEntries(Object.entries(v?.files && typeof v.files === 'object' ? v.files : {}).filter(([, f]) => typeof f?.mtime === 'number' && typeof f.text === 'string')) });
/** Joins what is on disk with what was read before. text is null until it is read, or after the file changed. */
export const join = (files, cache) => files.map((f) => { const c = cache.files[f.path]; return { ...f, text: c?.mtime === f.mtime ? c.text : null, failed: c?.mtime === f.mtime && !!c.failed }; }).sort((a, b) => b.mtime - a.mtime);
/** Every word must appear in the picture or its name. */
export function searchShots(items, query) {
  const ws = words(query);
  if (!ws.length) return items.map((item) => ({ item, snippet: [] }));
  return items.filter((s) => { const l = `${s.name}\n${s.text ?? ''}`.normalize('NFC').toLowerCase(); return ws.every((w) => l.includes(w)); }).map((item) => ({ item, snippet: snip(item.text ?? '', ws) }));
}
function snip(text, ws) {
  const t = text.normalize('NFC').replace(/\s+/g, ' '), l = t.toLowerCase(), at = Math.min(...ws.map((w) => l.indexOf(w)).filter((i) => i >= 0)), from = Number.isFinite(at) ? Math.max(0, at - 40) : 0;
  return marked(t.slice(from, from + 130), ws);
}
/** Cuts printed text into whole lines. push(chunk) calls each(object) for every complete JSON line. */
export function jsonLines(each) { let rest = ''; return (chunk) => { const parts = (rest + chunk).split('\n'); rest = parts.pop(); for (const p of parts) if (p.trim()) { let v; try { v = JSON.parse(p); } catch { continue; } each(v); } }; }

export function createShots(app, sample) {
  const listeners = new Set();
  const s = {
    /** 'idle' | 'looking' | 'reading' | 'failed' */
    phase: 'idle', error: '', folder: '', items: sample?.items ?? [], done: 0, total: 0, langs: sample?.langs ?? [],
    onChange: (f) => { listeners.add(f); return () => listeners.delete(f); },
    look, read, stop, thumb, choose,
  };
  const tell = () => { for (const f of [...listeners]) f(); };
  const set = (patch) => { Object.assign(s, patch); tell(); };
  let cache = null, file = null, proc = null, stopped = false;

  async function folder() {
    const { desk, prefs } = app;
    if (prefs.shotsFolder) return prefs.shotsFolder;
    const r = await run(desk, 'defaults', ['read', 'com.apple.screencapture', 'location']).catch(() => null);
    const own = r?.code === 0 && abs(desk, r.out.trim()).replace(/\/+$/, '');
    return own && await desk.d.fs.exists(own) ? own : abs(desk, '~/Desktop');
  }

  /** Lists the pictures. Fast: no picture is opened. */
  async function look() {
    if (sample || s.phase === 'reading' || s.phase === 'looking') return;
    const { fs } = app.desk.d;
    set({ phase: 'looking', error: '' });
    try {
      file ??= jsonFile(app.desk, `${SUPPORT}/ledge/shots.json`, parseCache);
      cache ??= await file.load();
      const dir = await folder(), any = !!app.prefs.shotsFolder, found = [];
      const names = (await fs.readdir(dir)).filter((f) => !f.isDirectory && (any ? isImage(f.name) && !f.name.startsWith('.') : isShot(f.name)));
      await pool(names, 8, async (f) => { const path = `${dir}/${f.name}`, st = await fs.stat(path).catch(() => null); if (st) found.push({ path, name: f.name, mtime: st.mtimeMs }); });
      set({ phase: 'idle', folder: dir, items: join(found, cache), langs: cache.langs });
      if (Object.keys(cache.files).length && s.items.some((i) => i.text === null)) read(); // the person asked once; new pictures follow
    } catch (e) { set({ phase: 'failed', error: e.message }); }
  }

  /** Reads the words of every picture that has none yet, newest first. */
  async function read({ again = false } = {}) {
    if (sample || s.phase === 'reading') return;
    const todo = s.items.filter((i) => i.text === null || (again && i.failed)).map((i) => i.path);
    if (!todo.length) return;
    stopped = false; set({ phase: 'reading', done: 0, total: todo.length, error: '' });
    let error = '';
    while (todo.length && !stopped) {
      const batch = todo.splice(0, BATCH), left = new Set(batch);
      const r = await start(batch, (line) => {
        if (line.langs) { cache.langs = line.langs; s.langs = line.langs; return; }
        const item = s.items.find((i) => i.path === line.path); if (!item || !left.delete(line.path)) return;
        cache.files[line.path] = { mtime: item.mtime, text: line.text ?? '', ...(line.error && { failed: true }) };
        s.items = s.items.map((i) => (i === item ? { ...i, text: line.text ?? '', failed: !!line.error } : i));
        set({ done: s.done + 1 });
      });
      file.save(cache).catch(console.error);
      if (stopped) break;
      if (r.error || left.size === batch.length) { error = r.error || 'macOS did not read any of the pictures.'; break; }
      for (const path of left) { const item = s.items.find((i) => i.path === path); cache.files[path] = { mtime: item.mtime, text: '', failed: true }; s.items = s.items.map((i) => (i === item ? { ...i, text: '', failed: true } : i)); s.done++; } // the one that ended the process and those after it in this batch
    }
    proc = null;
    const n = s.done;
    set(error ? { phase: 'failed', error } : { phase: 'idle' });
    if (!error && !stopped && document.hidden && n > 20) app.desk.d.notification.show({ body: `Ledge has read ${n} screenshots. You can search their words now.` }).catch(() => {});
  }
  function start(paths, each) {
    return new Promise((resolve) => {
      let err = '';
      proc = app.desk.d.childProcess.spawn('osascript', ['-l', 'JavaScript', '-e', READ_TEXT, ...paths], { env: { PATH: '/usr/bin:/bin', HOME: app.desk.home, LANG: 'en_US.UTF-8' } });
      const push = jsonLines(each);
      proc.stdout.on('data', push); proc.stderr.on('data', (t) => { err += t; });
      proc.on('error', (e) => resolve({ error: e.message }));
      proc.on('close', (code) => { push('\n'); resolve({ error: code && !stopped ? err.trim() || `osascript stopped with code ${code}` : '' }); });
    });
  }
  function stop() { stopped = true; proc?.kill().catch(() => {}); }

  // ---------- small pictures ----------
  const thumbs = new Map(); let running = 0; const line = [];
  const turn = async (job) => { if (running >= 3) await new Promise((r) => line.push(r)); running++; try { return await job(); } finally { running--; line.shift()?.(); } };
  const nameOf = (item) => { let h = 5381n; for (const c of `${item.path}|${item.mtime}`) h = (h * 33n + BigInt(c.codePointAt(0))) & 0xffffffffffffffffn; return h.toString(36); };
  function thumb(item) {
    if (sample) return sample.thumb(item);
    const key = nameOf(item);
    if (!thumbs.has(key)) thumbs.set(key, turn(async () => {
      const dir = `${SUPPORT}/ledge/thumbs`, small = `${dir}/${key}.png`, { fs } = app.desk.d;
      if (!await fs.exists(small)) {
        await fs.mkdir(dir, { recursive: true });
        const r = await run(app.desk, 'sips', ['-s', 'format', 'png', '-Z', '480', abs(app.desk, item.path), '--out', abs(app.desk, small)]);
        if (r.code !== 0) throw new Error(r.err);
      }
      return URL.createObjectURL(new Blob([await fs.readFile(small)], { type: 'image/png' }));
    }).catch(() => { thumbs.delete(key); return null; }));
    return thumbs.get(key);
  }
  function choose(dir) { app.setPrefs({ shotsFolder: dir }); s.items = []; if (s.phase !== 'reading') s.phase = 'idle'; return look(); }
  return s;
}
