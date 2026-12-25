// Read Later on the screen: the list, adding a link, getting the text on the Mac.
import { el, toast, when, run, SUPPORT, abs } from './kit.js';
import { newId } from './pages.js';
import { btn, icon, iconBtn, menu, langOf } from './ui.js';
import { cleanUrl, isInside, siteOf, download, decodeHtml } from './saved.js';
import { emptyPlace } from './cover.js';
import { pageMenu } from './page.js';
export { siteOf };

const working = new Set();   // ids being downloaded

export async function addLink(app, text) {
  const url = cleanUrl(text);
  if (!url) { toast(isInside(text) ? 'That address is inside your own network. Ledge only saves pages from the web.' : 'That is not a web address.'); return null; }
  const have = app.store.live().find((p) => p.kind === 'saved' && p.url === url);
  if (have) { toast('This link is saved already.', { label: 'Open', run: () => app.openPage(have.id) }); return have; }
  const p = app.store.create({ kind: 'saved', title: siteOf(url), url });
  if (app.mac) await fetchArticle(app, p.id);
  else if (app.preview) toast('The link is in the list. In the installed app Ledge also gets the text.');
  return p;
}

/** Downloads the page with curl and keeps its text. Whatever happens, the link stays saved. */
export async function fetchArticle(app, id) {
  if (working.has(id)) return;
  const { store, desk } = app, { url, title } = store.get(id), dir = `${SUPPORT}/ledge`, file = `${dir}/page-${newId()}.html`;
  working.add(id); app.view?.update?.({ ids: new Set([id]), source: 'local' });
  let why = '';
  try {
    await desk.d.fs.mkdir(dir, { recursive: true });
    const got = await download(url, abs(desk, file), { curl: (args) => run(desk, 'curl', args), look: (host) => run(desk, 'dscacheutil', ['-q', 'host', '-a', 'name', host]).then((r) => r.out, () => '') });
    if (got.type && !/html|xml|text\/plain/i.test(got.type)) throw new Error(`The link is a file (${got.type.split(';')[0]}), not an article.`);
    const html = decodeHtml(await desk.d.fs.readFile(file), got.type);
    const { readArticle } = await import('./article.js');
    const a = readArticle(html, got.url);
    store.settle(); // the page may be open, with letters not in the store yet
    const now = store.get(id);
    if (!now) return;
    // What the person wrote while it was loading stays, in front of the article.
    store.update(id, { ...(a.title && now.title === title && { title: a.title }), ...(a.body && { body: now.body ? `${now.body}\n\n${a.body}` : a.body }) });
    if (!a.body) why = 'No article text was found on that page, so only the link and its title are saved.';
    else if (document.hidden) desk.d.notification.show({ body: `Saved to read later: ${a.title.slice(0, 200)}` }).catch(() => {});
  } catch (e) { why = `${e.message} The link is saved without its text.`; }
  finally { desk.d.fs.rm(file, { force: true }).catch(() => {}); working.delete(id); app.view?.update?.({ ids: new Set([id]), source: 'local' }); }
  if (why) toast(why, null, 9000);
}

let shown = 'unread';
export function saved(app) {
  const { store } = app;
  const input = el('input.ct-input.k-input', { type: 'text', inputMode: 'url', placeholder: 'Paste a link', 'aria-label': 'Link to save', spellcheck: false });
  const add = async () => { const v = input.value; if (!v.trim()) { input.focus(); return; } if (cleanUrl(v)) input.value = ''; draw(); await addLink(app, v); };
  const list = el('div.rows'), seg = el('div.seg', { role: 'group', 'aria-label': 'Show' });
  function draw() {
    const all = store.live().filter((p) => p.kind === 'saved').sort((a, b) => (a.created < b.created ? 1 : -1)), un = all.filter((p) => !p.done);
    const sets = { unread: ['Unread', un], read: ['Read', all.filter((p) => p.done)], all: ['All', all] };
    seg.replaceChildren(...Object.entries(sets).map(([k, [label, l]]) => el('button', { type: 'button', 'aria-pressed': String(k === shown), onclick: () => { shown = k; draw(); } }, label, el('span.mono', {}, String(l.length)))));
    const pages = sets[shown][1];
    if (!all.length) { list.replaceChildren(emptyPlace('Nothing To Read Yet', app.mac ? 'Paste a link above. Ledge gets the article and keeps its text on this Mac.' : 'Paste a link above to keep it here.')); return; }
    list.replaceChildren(...(pages.length ? pages.map((p) => {
      const n = Math.round((app.index.text(p).match(/\S+/g)?.length ?? 0) / 200);
      return el('div.line.with-tools', { oncontextmenu: (e) => { e.preventDefault(); menu({ x: e.clientX, y: e.clientY }, pageMenu(app, p.id)); } },
        el('button.line-hit', { type: 'button', onclick: () => app.openPage(p.id) }, icon('saved'), el('span.line-main', {}, el('strong', { lang: langOf(p.title) }, p.title || siteOf(p.url)), el('small.mono', {}, working.has(p.id) ? 'Getting the text' : `${siteOf(p.url)}${p.body ? `, ${Math.max(1, n)} min` : ', link only'}`)), el('time.mono', { dateTime: p.created }, when(p.created))),
        iconBtn(p.done ? 'saved' : 'check', p.done ? `Mark ${p.title} as unread` : `Mark ${p.title} as read`, () => { store.update(p.id, { done: !p.done }, { quiet: true }); }), p.url && iconBtn('open', `Open the original of ${p.title}`, () => app.open(p.url)));
    }) : [el('p.ct-muted', {}, shown === 'unread' ? 'You have read everything here.' : 'Nothing marked as read yet.')]));
  }
  draw();
  return { el: el('div.screen', {}, el('h1.ct-title', {}, 'Read Later'), el('form.bar-form', { onsubmit: (e) => { e.preventDefault(); add(); } }, input, el('button.ct-btn.ct-btn--outline.k-sm', { type: 'submit' }, 'Save Link')), seg, list), crumbs: () => [{ label: 'Read Later' }], update: draw };
}
