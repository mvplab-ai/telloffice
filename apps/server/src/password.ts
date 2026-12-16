// The optional password for a server on a public address (TELLOFFICE_PASSWORD). TellOffice has no accounts:
// the browser asks once with its own sign-in box (HTTP Basic), and any user name is accepted.
import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (s: string) => createHash('sha256').update(s).digest();

/** True when the Authorization header carries the password. */
export function passwordOk(header: string | undefined, password: string): boolean {
  const m = /^Basic\s+([A-Za-z0-9+/=]+)\s*$/i.exec(header ?? '');
  if (!m) return false;
  const pair = Buffer.from(m[1]!, 'base64').toString('utf8'), at = pair.indexOf(':');
  return at >= 0 && timingSafeEqual(digest(pair.slice(at + 1)), digest(password));
}

/** True when a password that somebody typed is the password of the server. */
export const samePassword = (given: string, password: string) => timingSafeEqual(digest(given), digest(password));

/** What a request without the password gets: the browser shows its sign-in box. */
export const ASK = { 'WWW-Authenticate': 'Basic realm="TellOffice", charset="UTF-8"' };

/** The health check stays open, so a host can see that the server runs. It tells nothing but the version. */
export const OPEN_PATHS = new Set(['/api/health']);
