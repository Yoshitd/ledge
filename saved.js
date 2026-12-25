// Read Later without the screen: addresses, the download command, the text encoding of a web page. No DOM.
const AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';

/** What was pasted, as a public web address, or null. Text around a link is ignored. */
export function cleanUrl(text) {
  const u = webUrl(text);
  return u && isOutside(u.hostname) ? u.href : null;
}
/** True for a web address that leads to this Mac or to something in the house. */
export const isInside = (text) => { const u = webUrl(text); return !!u && !isOutside(u.hostname); };
function webUrl(text) {
  const t = text.trim(), found = /https?:\/\/[^\s<>"]+/i.exec(t)?.[0] ?? (/^[^\s/]+\.[^\s/.]{2,}(?:\/\S*)?$/.test(t) && !t.includes('@') ? `https://${t}` : null);
  if (!found) return null;
  try {
    const u = new URL(found);
    if (!/^https?:$/.test(u.protocol) || u.username || u.password) return null;
    for (const k of [...u.searchParams.keys()]) if (/^(utm_|fbclid$|gclid$|mc_[ce]id$)/.test(k)) u.searchParams.delete(k);
    return u;
  } catch { return null; }
}
/** A host name that can be public: not a bare word, not a name only home networks use, not a private address. URL has already turned 0x7f.1 into 127.0.0.1. */
function isOutside(host) {
  const h = host.replace(/\.$/, '').toLowerCase();
  if (h.startsWith('[')) return isPublic(h.slice(1, -1));
  if (/^\d+(?:\.\d+){3}$/.test(h)) return isPublic(h);
  return h.includes('.') && !/\.(?:local|localhost|internal|intranet|lan|home|corp|private|home\.arpa)$/.test(h);
}

const V4 = [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]].map(([a, n]) => [v4(a) >>> (32 - n), 32 - n]);
function v4(s) { const p = s.split('.').map(Number); return p.length === 4 && p.every((n, i) => Number.isInteger(n) && n >= 0 && n < 256 && s.split('.')[i] !== '') ? ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0 : null; }
/** Eight numbers of an IPv6 address, or null. */
function v6(s) {
  const tail = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(s), last = tail && v4(tail[2]);
  if (tail) { if (last === null) return null; s = `${tail[1]}${(last >>> 16).toString(16)}:${(last & 65535).toString(16)}`; }
  const halves = s.split('::'); if (halves.length > 2 || !/^[0-9a-f:]+$/i.test(s)) return null;
  const [a, b] = halves.map((h) => (h ? h.split(':') : [])), gap = 8 - a.length - (b?.length ?? 0);
  if (halves.length === 2 ? gap < 1 : a.length !== 8) return null;
  const all = [...a, ...Array(halves.length === 2 ? gap : 0).fill('0'), ...(b ?? [])];
  return all.every((x) => /^[0-9a-f]{1,4}$/i.test(x)) ? all.map((x) => parseInt(x, 16)) : null;
}
/** Is this IP address on the open internet? Anything we cannot read is not. */
export function isPublic(ip) {
  const s = String(ip).trim().replace(/%.*$/, ''), four = v4(s);
  if (four !== null) return !V4.some(([net, shift]) => four >>> shift === net);
  const g = v6(s); if (!g) return false;
  const inner = (hi, lo) => isPublic(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`);
  if (g.slice(0, 5).every((x) => !x) && (g[5] === 0xffff || !g[5])) return g[5] === 0xffff && inner(g[6], g[7]); // ::, ::1 and IPv4 written as IPv6
  if (g[0] === 0x64 && g[1] === 0xff9b) return inner(g[6], g[7]);
  if (g[0] === 0x2002) return inner(g[1], g[2]);
  return (g[0] & 0xe000) === 0x2000 && !(g[0] === 0x2001 && g[1] < 0x200); // global addresses, without the tunnels and test ranges
}
export const siteOf = (url) => { try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; } };

/** Arguments for one request, redirects not followed. The page goes to a file, because its bytes may not be UTF-8. pin: the addresses the name was looked up to, so that curl connects to exactly those. */
export function curlArgs(url, file, pin = []) {
  const { hostname, port, protocol } = new URL(url), at = `${hostname}:${port || (protocol === 'https:' ? 443 : 80)}`;
  return ['-q', '--silent', '--show-error', '--globoff', '--noproxy', '*', '--proto', '=http,https', '--max-time', '20', '--max-filesize', '8000000', '--compressed', '-A', AGENT, '-H', 'Accept: text/html,application/xhtml+xml', '-H', 'Accept-Language: bg,en;q=0.8',
    ...(pin.length ? ['--resolve', `${at}:${pin.map((a) => (a.includes(':') ? `[${a}]` : a)).join(',')}`] : []), '-o', file, '-w', '%{content_type}\\n%{url_effective}\\n%{http_code}\\n%{redirect_url}\\n%{remote_ip}', '--url', url];
}
export function readCurl(out) { const [type = '', url = '', code = '', to = '', ip = ''] = out.split('\n').map((l) => l.trim()); return { type, url, code: +code || 0, to, ip }; }

const HOPS = 5;
const INSIDE = 'That link leads into your own network, so Ledge does not open it.';
/**
 * Downloads one page into `file`, following redirects itself. Every step is http or https to a public address: the name is looked up and checked before
 * anything is sent, curl is tied to those addresses, and the address it says it reached is checked again before the page is used.
 * @param o.curl (args) => {code, out, err}   @param o.look (host) => the text dscacheutil prints, '' when it cannot tell
 * @returns {Promise<{type: string, url: string}>}
 */
export async function download(start, file, { curl, look }) {
  let url = start;
  for (let hop = 0; hop <= HOPS; hop++) {
    if (isInside(url)) throw new Error(INSIDE);
    const clean = cleanUrl(url); if (!clean || !/^https?:/i.test(url)) throw new Error('The link leads to something that is not a web page.');
    const { hostname } = new URL(clean), pin = [...(await look(hostname)).matchAll(/^ip(?:v6)?_address:\s*(\S+)/gm)].map((m) => m[1]);
    if (pin.some((a) => !isPublic(a))) throw new Error(INSIDE);
    const r = await curl(curlArgs(clean, file, pin));
    if (r.code !== 0) throw new Error(curlError(r.code, r.err));
    const got = readCurl(r.out);
    if (!isPublic(got.ip)) throw new Error(INSIDE);
    if (got.code >= 400) throw new Error(`The site answered with error ${got.code}.`);
    if (!got.to || got.code < 300) return { type: got.type, url: got.url || clean };
    url = got.to;
  }
  throw new Error(curlError(47, ''));
}
export const curlError = (code, err) => ({ 6: 'The site was not found. Check the address or your connection.', 7: 'The site did not answer.', 28: 'The site took too long to answer.', 47: 'The link kept redirecting.', 60: 'The site has a bad security certificate.', 63: 'The page is larger than 8 MB.' })[code] ?? (err.trim().replace(/^curl: \(\d+\) /, '') || `The download stopped with code ${code}.`);

/** Web page bytes to text. The header wins, then the page's own statement, then UTF-8 if it is valid, then the common Bulgarian encoding. */
export function decodeHtml(bytes, contentType = '') {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  if (b[0] === 0xef && b[1] === 0xbb && b[2] === 0xbf) return new TextDecoder('utf-8').decode(b);
  if ((b[0] === 0xff && b[1] === 0xfe) || (b[0] === 0xfe && b[1] === 0xff)) return new TextDecoder(b[0] === 0xff ? 'utf-16le' : 'utf-16be').decode(b);
  const head = new TextDecoder('latin1').decode(b.subarray(0, 4096));
  const names = [/charset\s*=\s*["']?([\w-]+)/i.exec(contentType)?.[1], /<meta[^>]+charset\s*=\s*["']?\s*([\w-]+)/i.exec(head)?.[1]];
  for (const n of names) if (n && !/^utf-?16/i.test(n)) { try { const t = new TextDecoder(n).decode(b); if (!/^utf-?8$/i.test(n) || !broken(t)) return t; } catch { /* a name no one knows */ } }
  try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch { return new TextDecoder('windows-1251').decode(b); }
}
const broken = (t) => (t.match(/\uFFFD/g)?.length ?? 0) > Math.max(3, t.length / 200);
