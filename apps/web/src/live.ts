// The live connection to one tab: a Yjs document kept in step with the server, plus news about agent runs.
import { useEffect, useState } from 'react';
import * as Y from 'yjs';
import { HocuspocusProvider } from '@hocuspocus/provider';
import type { Run, RunEvent } from '@telloffice/kernel';

export type SaveState = 'connecting' | 'saved' | 'saving' | 'offline';
export interface Live { doc: Y.Doc; provider: HocuspocusProvider }

/** Null until the saved document has arrived, so an editor never starts from empty and writes over it. */
export function useLive(tabId: string | undefined, onRun: (run: Run) => void, onSave: (s: SaveState) => void): Live | null {
  const [live, setLive] = useState<Live | null>(null);
  useEffect(() => {
    if (!tabId) return;
    const doc = new Y.Doc();
    let connected = false, pending = 0;
    const tell = () => onSave(!connected ? 'offline' : pending ? 'saving' : 'saved');
    const provider = new HocuspocusProvider({
      url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/sync`, name: tabId, document: doc,
      onSynced: () => setLive({ doc, provider }),
      onStatus: ({ status }) => { connected = status === 'connected'; tell(); },
      onUnsyncedChanges: ({ number }) => { pending = number; tell(); },
      onStateless: ({ payload }) => { try { const e = JSON.parse(payload) as RunEvent; if (e.type === 'run') onRun(e.run); } catch { /* not for us */ } },
    });
    onSave('connecting');
    return () => { provider.destroy(); doc.destroy(); setLive(null); };
  }, [tabId, onRun, onSave]);
  return live;
}

/** Redraw a component whenever something under the given shared types changes. */
export function useYjs(...types: (Y.AbstractType<any> | null | undefined)[]) {
  const [, bump] = useState(0);
  useEffect(() => {
    const on = () => bump(n => n + 1);
    const live = types.filter((t): t is Y.AbstractType<any> => !!t);
    for (const t of live) t.observeDeep(on);
    return () => { for (const t of live) t.unobserveDeep(on); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, types);
}
