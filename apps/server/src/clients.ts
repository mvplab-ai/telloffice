// Who an assistant is, when it asks to sign in. An assistant names itself with a web address (its client id), and the
// document at that address says what it is called and where the browser can go back to (OAuth Client ID Metadata
// Documents). Anybody can send such an address, so the server reads it with care: HTTPS only, public addresses only,
// the address looked up one time, no redirects, a small size and a short wait.
import { lookup } from 'node:dns/promises';
import { request } from 'node:https';
import { BlockList, isIP } from 'node:net';

/** What the server knows about an assistant that asks to sign in. */
export interface ClientInfo { id: string; name: string; redirects: string[] }

const MAX_BYTES = 64 * 1024, WAIT_MS = 5000, KEPT_MS = 10 * 60 * 1000, MAX_KEPT = 200, MAX_AT_ONCE = 4;

const inside = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 3]] as const) inside.addSubnet(net, bits, 'ipv4');
for (const [net, bits] of [['::', 127], ['64:ff9b::', 96], ['2001:db8::', 32], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8]] as const) inside.addSubnet(net, bits, 'ipv6');

/** True for an address on the public internet: not this computer, not a private network, not a reserved range. */
export function publicAddress(address: string): boolean {
  const family = isIP(address);
  if (!family) return false;
  if (family === 4) return !inside.check(address, 'ipv4');
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address) ?? /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(address);
  if (mapped) return publicAddress(mapped[2] === undefined ? mapped[1]! : [parseInt(mapped[1]!, 16) >> 8, parseInt(mapped[1]!, 16) & 255, parseInt(mapped[2], 16) >> 8, parseInt(mapped[2], 16) & 255].join('.'));
  return !inside.check(address, 'ipv6');
}

/** True for a place on the computer of the person: an assistant that is a program there, not a website. */
export const loopback = (url: URL) => url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);

/** The address of a client id, when it has the form that the standard asks for. Otherwise the reason. */
export function clientUrl(id: string): URL | string {
  let url: URL;
  try { url = new URL(id); } catch { return 'The client id is not a web address.'; }
  if (url.protocol !== 'https:') return 'The client id must be an https address.';
  if (url.href !== id) return 'The client id must be written in its plain form.';
  if (url.username || url.password || url.hash) return 'The client id must not hold a user name or a fragment.';
  if (url.pathname === '/' || url.pathname.split('/').some(s => s === '.' || s === '..')) return 'The client id must have a path.';
  if (isIP(url.hostname.replace(/^\[|\]$/g, ''))) return 'The client id must use a name, not an address in numbers.';
  return url;
}

/** Read the document of a client, and refuse one that does not say what the standard asks for. */
export function readClient(id: string, doc: unknown): ClientInfo {
  const d = doc as { client_id?: unknown; client_name?: unknown; redirect_uris?: unknown } | null;
  if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('The document of the client is not a JSON object.');
  if (d.client_id !== id) throw new Error('The document of the client names a different client id.');
  if (!Array.isArray(d.redirect_uris) || !d.redirect_uris.length || d.redirect_uris.length > 50) throw new Error('The document of the client has no list of redirect addresses.');
  const redirects = d.redirect_uris.map(r => {
    let url: URL | null = null;
    try { url = typeof r === 'string' && r.length <= 2000 ? new URL(r) : null; } catch { /* refused below */ }
    if (!url || url.hash || !(url.protocol === 'https:' || loopback(url))) throw new Error('The document of the client has a redirect address that is not https.');
    return r as string;
  });
  const name = typeof d.client_name === 'string' ? d.client_name.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, 80) : '';
  return { id, name: name || new URL(id).hostname, redirects };
}

/** True when the browser can go back to this address: it is in the list of the client. A program on the computer of the person takes any port. */
export function redirectOk(client: ClientInfo, redirect: string): boolean {
  if (client.redirects.includes(redirect)) return true;
  let to: URL;
  try { to = new URL(redirect); } catch { return false; }
  if (!loopback(to)) return false;
  return client.redirects.some(r => { const u = new URL(r); return loopback(u) && u.hostname === to.hostname && u.pathname === to.pathname && u.search === to.search; });
}

/** Get the JSON document at a public https address. */
async function fetchDocument(url: URL): Promise<unknown> {
  const found = await lookup(url.hostname, { all: true }).catch(() => []);
  if (!found.length) throw new Error('The address of the client was not found.');
  if (found.some(a => !publicAddress(a.address))) throw new Error('The address of the client is not on the public internet.');
  const to = found[0]!;
  return new Promise((done, fail) => {
    const req = request({
      protocol: 'https:', hostname: url.hostname, port: url.port || 443, path: url.pathname + url.search, method: 'GET', headers: { accept: 'application/json', 'user-agent': 'TellOffice' }, timeout: WAIT_MS,
      // The connection goes to the address that was just checked, and not to one that a second lookup gives.
      lookup: ((_name: string, options: { all?: boolean }, cb: (...args: unknown[]) => void) => (options?.all ? cb(null, [to]) : cb(null, to.address, to.family))) as never,
    }, res => {
      if (res.statusCode !== 200) { res.resume(); fail(new Error(`The address of the client answered ${res.statusCode}.`)); return; }
      const parts: Buffer[] = [];
      let size = 0;
      res.on('data', (part: Buffer) => { size += part.length; if (size > MAX_BYTES) { req.destroy(); fail(new Error('The document of the client is too large.')); } else parts.push(part); });
      res.on('end', () => { try { done(JSON.parse(Buffer.concat(parts).toString('utf8'))); } catch { fail(new Error('The document of the client is not JSON.')); } });
      res.on('error', fail);
    });
    req.on('timeout', () => { req.destroy(); fail(new Error('The address of the client did not answer in time.')); });
    req.on('error', () => fail(new Error('The address of the client could not be read.')));
    req.end();
  });
}

/** The clients that asked to sign in, kept for a short time so that one sign-in reads a document once. */
export class Clients {
  private kept = new Map<string, { client: ClientInfo; until: number }>();
  private busy = 0;
  constructor(private get: (url: URL) => Promise<unknown> = fetchDocument) {}

  /** The client with this id. Throws an error with the reason when the id or its document is not acceptable. */
  async find(id: string): Promise<ClientInfo> {
    const url = clientUrl(id.length <= 2000 ? id : '');
    if (typeof url === 'string') throw new Error(url);
    const had = this.kept.get(id);
    if (had && had.until > Date.now()) return had.client;
    if (this.busy >= MAX_AT_ONCE) throw new Error('The server is busy. Try again in a moment.');
    this.busy++;
    try {
      const client = readClient(id, await this.get(url));
      if (this.kept.size >= MAX_KEPT) this.kept.delete(this.kept.keys().next().value!);
      this.kept.set(id, { client, until: Date.now() + KEPT_MS });
      return client;
    } finally { this.busy--; }
  }
}
