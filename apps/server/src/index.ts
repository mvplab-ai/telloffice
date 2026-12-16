// Start TellOffice. Settings come from the environment and all have working defaults.
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startServer } from './server.ts';

const here = dirname(fileURLToPath(import.meta.url));
const webDir = process.env.TELLOFFICE_WEB ?? [join(here, 'web'), join(here, '../../web/dist')].find(d => existsSync(join(d, 'index.html'))) ?? null;

const server = await startServer({
  dataDir: process.env.TELLOFFICE_DATA ?? './telloffice-data',
  port: Number(process.env.PORT ?? 4300),
  host: process.env.HOST ?? '127.0.0.1',
  demo: process.env.TELLOFFICE_DEMO_MODEL === '1',
  password: process.env.TELLOFFICE_PASSWORD || null,
  origins: (process.env.TELLOFFICE_ALLOWED_ORIGINS ?? '').split(',').map(o => o.trim()).filter(Boolean),
  hosts: (process.env.TELLOFFICE_ALLOWED_HOSTS ?? '').split(',').map(h => h.trim()).filter(Boolean),
  webDir,
}).catch(e => {
  console.error(e?.code === 'EADDRINUSE' ? `Port ${process.env.PORT ?? 4300} is already in use. Set PORT to another number and try again.` : e);
  process.exit(1);
});

console.log(`\n  TellOffice is running at ${server.url}\n  Your files are kept in ${process.env.TELLOFFICE_DATA ?? './telloffice-data'}${process.env.TELLOFFICE_PASSWORD ? '\n  The browser asks for the password in TELLOFFICE_PASSWORD' : ''}\n`);
const host = process.env.HOST ?? '127.0.0.1';
if (!process.env.TELLOFFICE_PASSWORD && !['127.0.0.1', 'localhost', '::1'].includes(host)) {
  console.warn(`  Other machines can reach this server, and it has no password. Anyone who can open the address can\n  read every file and use your models. Set TELLOFFICE_PASSWORD, or put a proxy with a password in front.\n`);
}
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { void server.close().finally(() => process.exit(0)); });
