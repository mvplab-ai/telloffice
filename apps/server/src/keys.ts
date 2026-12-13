// What a program with an access key can do. A key is an answer to "which files, and read or write": it never reaches the
// models, the sign-ins or the other keys. Those stay with the person who has the password of the server.
import type { ApiKey } from '@telloffice/kernel';
import type { Store } from './store.ts';

/** The key in an `Authorization: Bearer ...` header, or null when the header holds something else. */
export const bearer = (header: string | undefined): string | null => { const m = /^Bearer\s+(\S+)\s*$/i.exec(header ?? ''); return m ? m[1]! : null; };

/** Routes that only read, though they are not GET: nothing on the server is different after them. */
const READS = [/^\/tabs\/[^/]+\/calculate$/, /^\/convert$/];
/** Routes that every key can use, whatever its list of files. */
const OPEN = [/^\/health$/, /^\/meta$/, /^\/templates$/, /^\/tools$/, /^\/convert$/, /^\/assets(\/|$)/, /^\/providers$/];

/** Why a key cannot make this request, in words for the program's author, or null when it can. `path` is the part after /api. */
export function refusal(key: ApiKey, method: string, path: string, store: Store): string | null {
  const read = method === 'GET' || method === 'HEAD' || READS.some(r => r.test(path));
  if (/^\/(keys|connect)(\/|$)/.test(path) || (/^\/providers(\/|$)/.test(path) && !(read && path === '/providers'))) return 'An access key cannot change the access keys or the models of a server. Only a person with the password of the server can do that.';
  if (!read && key.access === 'read') return 'This access key can only read. To change something, make an access key with the access "write".';
  if (!key.files || OPEN.some(r => r.test(path))) return null;
  if (path === '/files') return read ? null : 'This access key opens only the files in its list, so it cannot make a file.';
  if (path === '/import' || path === '/fill') return 'This access key opens only the files in its list, so it cannot make a file.';
  const m = /^\/(files|tabs|runs)\/([^/]+)/.exec(path);
  if (!m) return 'This access key opens only the files in its list.';
  const id = decodeURIComponent(m[2]!);
  const fileId = m[1] === 'files' ? id : m[1] === 'tabs' ? store.getTab(id)?.fileId : store.getTab(store.getRun(id, false)?.tabId ?? '')?.fileId;
  // A file, a tab or a run that does not exist gets the usual 404 from its route.
  return !fileId || (m[1] === 'files' && !store.getFile(id)) || key.files.includes(fileId) ? null : 'This access key cannot open that file. The file is not in the list of the key.';
}
