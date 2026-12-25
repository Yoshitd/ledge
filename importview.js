// Bringing Markdown files in: chosen, or dropped on the window.
import { el, toast } from './kit.js';
import { btn, dialog } from './ui.js';
import { newId } from './pages.js';
import { planImport } from './importer.js';
import { isImage } from './assets.js';

function chooseFiles(folder) {
  return new Promise((resolve) => {
    const input = el('input', { type: 'file', multiple: true, ...(folder ? { webkitdirectory: true } : { accept: '.md,.markdown,image/*' }), onchange: () => resolve([...input.files]), oncancel: () => resolve([]) });
    input.click();
  });
}

export async function importFiles(app, files, parent = null) {
  if (!files) {
    const box = dialog('.small', 'Import Markdown', el('p', {}, 'Choose Markdown files, or the unpacked folder of a Notion export. Folders become pages with pages inside. Your files are copied, not moved.'),
      el('div.dialog-end', {}, btn('Cancel', () => box.close()), btn('Choose Folder', () => box.close('folder')), btn('Choose Files', () => box.close('files'))));
    const how = await box.wait;
    if (!how) return;
    files = await chooseFiles(how === 'folder');
  }
  if (!files.length) return;
  const byPath = new Map(files.map((f) => [(f.webkitRelativePath || f.name).normalize('NFC'), f]));
  const unread = [], read = [];
  for (const [path, f] of byPath) {
    if (!/\.(md|markdown)$/i.test(path)) { read.push({ path }); continue; }
    try { read.push({ path, text: new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await f.arrayBuffer()), stat: { mtimeMs: f.lastModified, birthtimeMs: f.lastModified } }); } catch { unread.push(path); }
  }
  const plan = planImport(read, newId, { taken: (id) => !!app.store.get(id) });
  if (!plan.pages.length) { toast('There were no Markdown files to import.'); return; }
  const lost = [];
  for (const { path, token } of plan.pictures) {
    let src = null;
    try { if (isImage(path)) src = await app.assets.save(byPath.get(path), path.split('/').pop()); } catch { /* named below */ }
    if (!src) { lost.push(path); src = encodeURI(path); }
    for (const p of plan.pages) p.body = p.body.replaceAll(token, src);
  }
  const made = app.store.addMany(plan.pages.map((p, i) => ({ ...p, parent: p.parent ?? parent, order: p.order ?? Date.now() + i })));
  const bad = [...unread, ...lost, ...plan.skipped.filter((x) => !/(^|\/)\.DS_Store$/.test(x))], c = plan.changes, some = (n, one, many) => (n === 1 ? one : many.replace('#', n));
  const changed = [
    c.ids && some(c.ids, 'One page got a new id, because a page with its id is here already.', '# pages got new ids, because pages with their ids are here already.'),
    c.links && some(c.links, 'One link now points to the imported page.', '# links now point to the imported pages.'),
    c.headings && some(c.headings, 'The first heading of one page became its title.', 'The first heading of # pages became their title.'),
    c.lost && some(c.lost, 'One link points to a page that was not among the files. It is left as it was.', '# links point to pages that were not among the files. They are left as they were.'),
    plan.pages.some((p) => p.trashed) && some(plan.pages.filter((p) => p.trashed).length, 'One page was in Trash and is in Trash here too.', '# pages were in Trash and are in Trash here too.'),
  ].filter(Boolean);
  const n = made.length, title = `${n} ${n === 1 ? 'Page' : 'Pages'} Imported`;
  if (bad.length || changed.length) {
    const box = dialog('', title, changed.length ? el('ul.changes', {}, changed.map((x) => el('li', {}, x))) : null,
      bad.length ? el('p', {}, `${bad.length} ${bad.length === 1 ? 'file was' : 'files were'} left out, because Ledge reads Markdown and the pictures in it:`) : null, bad.length ? el('ul.bad-files.mono', {}, bad.slice(0, 200).map((x) => el('li', {}, x))) : null, el('div.dialog-end', {}, btn('Done', () => box.close())));
  } else toast(`Imported ${n} ${n === 1 ? 'page' : 'pages'}`);
  app.openPage((made.find((p) => !p.trashed && !(p.parent && made.some((x) => x.id === p.parent))) ?? made[0]).id);
}
