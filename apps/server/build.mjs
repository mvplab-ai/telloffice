// Bundle the server into one file and put the built browser app next to it.
import { build } from 'esbuild';
import { cpSync, existsSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
await build({
  entryPoints: ['src/index.ts'], outfile: 'dist/telloffice.mjs', bundle: true, platform: 'node', format: 'esm', target: 'node22',
  banner: { js: "#!/usr/bin/env node\nimport { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  logLevel: 'info',
});
if (existsSync('../web/dist/index.html')) cpSync('../web/dist', 'dist/web', { recursive: true });
else console.warn('The browser app is not built yet, so the server bundle has no pages. Run "pnpm build" from the project root.');
