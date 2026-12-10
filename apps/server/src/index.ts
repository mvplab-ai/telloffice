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
  webDir,
}).catch(e => {
  console.error(e?.code === 'EADDRINUSE' ? `Port ${process.env.PORT ?? 4300} is already in use. Set PORT to another number and try again.` : e);
  process.exit(1);
});

console.log(`\n  TellOffice is running at ${server.url}\n  Your files are kept in ${process.env.TELLOFFICE_DATA ?? './telloffice-data'}\n`);
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { void server.close().finally(() => process.exit(0)); });
