// A small in-memory disk with the same calls as the desktop's fs. The browser preview and the tests run the real store on it.

/** @param {Record<string,string|Uint8Array>} files  path starting '~/' to content */
export function memDesk(files = {}) {
  const disk = new Map(), dirs = new Set(['~']);
  let clock = Date.now();
  const enc = new TextEncoder(), dec = new TextDecoder();
  const err = (code, p) => new Error(`${code}: ${p}`);
  const up = (p) => p.slice(0, p.lastIndexOf('/'));
  const mkdirs = (p) => { for (; p && !dirs.has(p); p = up(p)) dirs.add(p); };
  const put = (p, data) => disk.set(p, { data, mtimeMs: ++clock });
  for (const [p, data] of Object.entries(files)) { mkdirs(up(p)); put(p, data); }
  const file = (p) => { const f = disk.get(p); if (!f) throw err(dirs.has(p) ? 'EISDIR' : 'ENOENT', p); return f; };
  const fs = {
    async readFile(p, e) {
      const d = file(p).data;
      if (e === 'utf8') return typeof d === 'string' ? d : dec.decode(d);
      return typeof d === 'string' ? enc.encode(d) : d;
    },
    async writeFile(p, data) { if (!dirs.has(up(p))) throw err('ENOENT', p); put(p, data); },
    async readdir(p) {
      if (!dirs.has(p)) throw err('ENOENT', p);
      const at = (all, isFile) => [...all].filter((x) => up(x) === p).map((x) => ({ name: x.slice(p.length + 1), isFile, isDirectory: !isFile, isSymbolicLink: false }));
      return [...at(disk.keys(), true), ...at(dirs, false)];
    },
    async stat(p) {
      const f = file(p);
      return { size: (typeof f.data === 'string' ? enc.encode(f.data) : f.data).length, mtimeMs: f.mtimeMs, ctimeMs: f.mtimeMs, birthtimeMs: f.mtimeMs, isFile: true, isDirectory: false, isSymbolicLink: false };
    },
    async exists(p) { return disk.has(p) || dirs.has(p); },
    async mkdir(p) { mkdirs(p); },
    async rm(p) { if (!disk.delete(p)) throw err('ENOENT', p); },
    async rename(a, b) { const f = file(a); disk.set(b, f); if (a !== b) disk.delete(a); },
    async copyFile(a, b) { put(b, file(a).data); },
    async realpath(p) { return p; },
  };
  let busy = 0; // like the desktop, refuses the 33rd call in flight
  for (const k of Object.keys(fs)) { const f = fs[k]; fs[k] = async (...a) => { if (++busy > 32) { busy--; throw err('EAGAIN', 'too many calls'); } try { await null; return await f(...a); } finally { busy--; } }; }
  return { disk, put: (p, data) => { mkdirs(up(p)); put(p, data); }, desk: { kind: 'memory', mac: false, home: '~', d: { fs, shell: { trashItem: (p) => fs.rm(p) } } } };
}
