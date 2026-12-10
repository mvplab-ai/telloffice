// Pictures placed in documents. They are kept as files in the data folder and the document holds only their address,
// so a document stays small however many photos it has.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import type { FileContext } from '@telloffice/kernel/kit';

const KINDS: Record<string, string> = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
const MIME = Object.fromEntries(Object.entries(KINDS).map(([mime, ext]) => [ext, mime]));
export const MAX_ASSET = 10 * 1024 * 1024;

export class Assets implements FileContext {
  private readonly dir: string;
  constructor(dataDir: string) { this.dir = join(dataDir, 'assets'); mkdirSync(this.dir, { recursive: true }); }

  /** Stores a picture and gives the address to put in a document, or says in words why it cannot. */
  save(bytes: Uint8Array, mime: string): { url: string } | { error: string } {
    const ext = KINDS[mime.split(';')[0]!.trim().toLowerCase()];
    if (!ext) return { error: 'Only PNG, JPEG, GIF, WebP and SVG pictures can be added.' };
    if (!bytes.byteLength) return { error: 'That picture is empty.' };
    if (bytes.byteLength > MAX_ASSET) return { error: 'That picture is larger than 10 MB.' };
    const name = `a_${randomBytes(12).toString('hex')}.${ext}`;
    writeFileSync(join(this.dir, name), bytes);
    return { url: `/api/assets/${name}` };
  }
  /** Reads a picture by its file name or its address. Names are checked, so nothing outside the folder can be read. */
  read(nameOrUrl: string): { bytes: Uint8Array; mime: string } | null {
    const name = nameOrUrl.split('?')[0]!.split('/').pop() ?? '';
    const m = /^a_[0-9a-f]{24}\.([a-z]+)$/.exec(name);
    if (!m || !MIME[m[1]!] || !existsSync(join(this.dir, name))) return null;
    return { bytes: new Uint8Array(readFileSync(join(this.dir, name))), mime: MIME[m[1]!]! };
  }

  asset = async (url: string) => this.read(url);
  saveAsset = async (bytes: Uint8Array, mime: string) => { const r = this.save(bytes, mime); if ('error' in r) throw new Error(r.error); return r.url; };
}
