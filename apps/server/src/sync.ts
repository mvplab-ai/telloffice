// Live documents. One Yjs document per tab, kept in step between browsers by Hocuspocus and saved to SQLite.
import { Hocuspocus } from '@hocuspocus/server';
import * as Y from 'yjs';
import { WebSocketServer } from 'ws';
import type { Server as HttpServer, IncomingMessage } from 'node:http';
import { kitFor, saved } from './formats.ts';
import type { Store } from './store.ts';
import { hostOk, knownHosts } from './hosts.ts';
import { passwordOk } from './password.ts';

export function createSync(store: Store): Hocuspocus {
  return new Hocuspocus({
    quiet: true, debounce: 800, maxDebounce: 4000,
    async onLoadDocument({ documentName, document }) {
      if (!store.getTab(documentName)) throw new Error(`There is no tab with the id ${documentName}`);
      const saved = store.loadDocument(documentName);
      if (saved) Y.applyUpdate(document, saved);
    },
    async onStoreDocument({ documentName, document }) {
      const tab = store.getTab(documentName), kit = tab && kitFor(tab.format);
      if (!tab || !kit) return; // the file was deleted while it was open
      store.saveDocument(documentName, saved(kit, document));
      store.touchFileOfTab(documentName);
    },
  });
}

/** True when a request comes from a page on another site. Stops a web page you visit from driving your local server. */
export function crossSite(origin: string | undefined, host: string | undefined): boolean {
  if (!origin) return false;
  try { return new URL(origin).host !== host; } catch { return true; }
}

/** Serve live sync on `/sync` of the same port as everything else. */
export function attachSync(http: HttpServer, sync: Hocuspocus, password?: string | null, known: Set<string> = knownHosts()) {
  const wss = new WebSocketServer({ noServer: true });
  http.on('upgrade', (req: IncomingMessage, socket, head) => {
    if (!req.url?.startsWith('/sync') || crossSite(req.headers.origin, req.headers.host) || (password ? !passwordOk(req.headers.authorization, password) : !hostOk(req.headers.host, known))) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, ws => {
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v);
      const connection = sync.handleConnection(ws, new Request(`http://${req.headers.host ?? 'localhost'}${req.url}`, { headers }), {});
      ws.on('message', (data: Buffer) => connection.handleMessage(new Uint8Array(data)));
      ws.on('close', (code, reason) => connection.handleClose({ code, reason: reason.toString() } as CloseEvent));
    });
  });
  return wss;
}
