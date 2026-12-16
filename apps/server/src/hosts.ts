// Which names a request can use for this server. A page on another website can point its own name at this computer
// (DNS rebinding); the browser then treats the page and the server as one site, and the check on the Origin header
// passes. The Host header gives it away: it holds the name of the other website. A server with a password does not
// need this check, because that page does not have the password.
import { isIP } from 'node:net';
import { hostname } from 'node:os';

/** The name in a Host header, without the port: `localhost:4300` gives `localhost`, `[::1]:4300` gives `::1`. */
export function hostName(header: string | undefined): string | null {
  const h = (header ?? '').trim().toLowerCase();
  if (!h) return null;
  if (h.startsWith('[')) { const end = h.indexOf(']'); return end > 0 ? h.slice(1, end) : null; }
  const at = h.lastIndexOf(':');
  return (at > 0 && /^\d*$/.test(h.slice(at + 1)) ? h.slice(0, at) : h).replace(/\.$/, '') || null;
}

/** The names this computer has without any setting, and the names from TELLOFFICE_ALLOWED_HOSTS. */
export function knownHosts(extra: string[] = []): Set<string> {
  const own = hostname().toLowerCase(), short = own.split('.')[0]!;
  return new Set([own, short, `${short}.local`, ...extra.map(h => hostName(h.replace(/^[a-z]+:\/\//i, '').split('/')[0]) ?? '')].filter(Boolean));
}

/** True when the request names this server in a way that another website cannot fake: an address in numbers, localhost, or a known name. A request with no Host header is not from a browser. */
export function hostOk(header: string | undefined, known: Set<string>): boolean {
  if (!header) return true;
  const name = hostName(header);
  return !!name && (isIP(name) !== 0 || name === 'localhost' || name.endsWith('.localhost') || known.has(name));
}

export const unknownHost = (header: string | undefined) => `This server does not accept requests for the name "${hostName(header) ?? header ?? ''}". Set TELLOFFICE_PASSWORD, or add the name to TELLOFFICE_ALLOWED_HOSTS.`;

/** The address of this server as the caller sees it, for links and for sign-in: the scheme (which a proxy with HTTPS passes on) and the name from the Host header. */
export function publicOrigin(request: Request): string {
  const url = new URL(request.url), proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  return `${proto === 'https' || proto === 'http' ? `${proto}:` : url.protocol}//${request.headers.get('host') ?? url.host}`;
}
