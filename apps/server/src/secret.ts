// Provider keys are encrypted before they reach the database. The encryption key lives in its own file
// in the data folder, readable only by the user who runs the server.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export class Vault {
  private key: Buffer;
  constructor(dataDir: string) {
    const path = join(dataDir, 'secret.key');
    if (!existsSync(path)) writeFileSync(path, randomBytes(32), { mode: 0o600 });
    this.key = readFileSync(path);
    if (this.key.length !== 32) throw new Error(`${path} is damaged: expected 32 bytes.`);
  }
  seal(text: string): Uint8Array {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]);
  }
  open(sealed: Uint8Array): string {
    const b = Buffer.from(sealed);
    const decipher = createDecipheriv('aes-256-gcm', this.key, b.subarray(0, 12));
    decipher.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([decipher.update(b.subarray(28)), decipher.final()]).toString('utf8');
  }
}
