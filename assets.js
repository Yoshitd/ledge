// Pictures in pages: saved into ~/Ledge/Assets, written in Markdown as a path relative to the page, shown through blob addresses.
import { ROOT, newId } from './pages.js';
import { gate } from './store.js';

const TYPES = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', heic: 'image/heic', tif: 'image/tiff', tiff: 'image/tiff', bmp: 'image/bmp' };
export const DIR = `${ROOT}/Assets`;
export const extOf = (name) => /\.([a-z0-9]+)$/i.exec(name)?.[1].toLowerCase() ?? '';
export const isImage = (name) => extOf(name) in TYPES;

/** The path on disk that `src` in the file `page` points to, or null when it is not a picture inside the Ledge folder. */
export function resolve(src, page) {
  if (!src || /^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('/')) return null;
  let rel; try { rel = decodeURIComponent(src.split(/[?#]/)[0]); } catch { rel = src; }
  const out = page.split('/').slice(0, -1);
  for (const part of rel.split('/')) { if (part === '..') out.pop(); else if (part && part !== '.') out.push(part); }
  const path = out.join('/');
  return path.startsWith(`${ROOT}/`) && isImage(path) ? path : null;
}

export function createAssets(desk) {
  const urls = new Map(), turn = gate(6); // path -> Promise<string|null>
  const url = (path) => {
    if (!urls.has(path)) urls.set(path, turn(() => desk.d.fs.readFile(path)).then((b) => URL.createObjectURL(new Blob([b], { type: TYPES[extOf(path)] })), () => { urls.delete(path); return null; }));
    return urls.get(path);
  };
  /** Saves a picture under a new name. Resolves the src to write in the page. */
  async function save(blob, name = '') {
    const ext = isImage(name) ? extOf(name) : Object.keys(TYPES).find((k) => TYPES[k] === blob.type) || 'png';
    const base = name.replace(/\.[^.]*$/, '').normalize('NFC').replace(/[^\p{L}\p{N}_-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'image';
    const file = `${base}-${newId()}.${ext}`;
    await desk.d.fs.mkdir(DIR, { recursive: true });
    await desk.d.fs.writeFile(`${DIR}/${file}`, new Uint8Array(await blob.arrayBuffer()));
    return `../Assets/${file}`;
  }
  return { url, save, show: (src, page) => { const p = resolve(src, page); return p ? url(p) : Promise.resolve(/^data:image\//.test(src || '') ? src : null); } };
}
