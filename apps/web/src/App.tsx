import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { FORMATS, PROVIDER_PRESETS, type Provider } from '@telloffice/kernel';
import { api, link, usePath } from './lib.ts';
import { I, Mark } from './icons.tsx';
import { Home } from './Home.tsx';
import { Models } from './Models.tsx';
import { Agents } from './Agents.tsx';
import { FilePage } from './FilePage.tsx';
import { READY } from './views.tsx';
import { Asks } from './ui.tsx';

interface Meta { version: string; build: string; demo: boolean; /** True when the server has a password, so that an agent must sign in or have a key. */ password?: boolean; presets: typeof PROVIDER_PRESETS; /** What each format can be opened from and downloaded as. */ files?: Record<string, { exports: { ext: string; label: string }[]; imports: { ext: string; label: string }[] }> }
interface Shared { providers: Provider[] | null; current: Provider | null; meta: Meta | null; reload(): Promise<void> }
const Ctx = createContext<Shared>({ providers: null, current: null, meta: null, reload: async () => {} });
export const useShared = () => useContext(Ctx);

export function App() {
  const path = usePath();
  const [providers, setProviders] = useState<Provider[] | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const reload = useCallback(async () => { setProviders(await api<Provider[]>('/providers').catch(() => [])); }, []);
  useEffect(() => { void reload(); api<Meta>('/meta').then(setMeta).catch(() => {}); }, [reload]);
  // A tab left open keeps running the version it loaded. Notice when the server has a newer one and offer it.
  const [stale, setStale] = useState(false);
  useEffect(() => {
    if (!meta) return;
    const check = () => { if (!document.hidden) api<{ build: string }>('/health').then(h => { if (h.build !== meta.build) setStale(true); }).catch(() => {}); };
    const timer = setInterval(check, 60_000);
    addEventListener('focus', check); document.addEventListener('visibilitychange', check);
    return () => { clearInterval(timer); removeEventListener('focus', check); document.removeEventListener('visibilitychange', check); };
  }, [meta]);
  const current = providers?.find(p => p.isDefault) ?? providers?.[0] ?? null;
  const [, file, tab] = /^\/f\/([\w-]+)(?:\/([\w-]+))?/.exec(path) ?? [];
  useEffect(() => { if (!file) document.title = path === '/models' ? 'Models · TellOffice' : path === '/agents' ? 'Agents · TellOffice' : 'TellOffice'; }, [path, file]);
  return (
    <Ctx.Provider value={{ providers, current, meta, reload }}>
      <Asks />
      {stale && <div className="upd" role="status"><span>TellOffice was updated on this server. Your work is saved.</span><button className="btn sm pri" onClick={() => location.reload()}>Reload to update</button></div>}
      {file ? <FilePage key={file} fileId={file} tabId={tab} /> : (
        <div className="app">
          <header className="mtop"><a className="row" style={{ gap: 9 }} {...link('/')} aria-label="TellOffice home"><span className="logo"><Mark /></span><span className="brand">TellOffice</span></a><span className="grow" /><a className={`nav${path === '/' ? ' on' : ''}`} {...link('/')}><I n="home" />Home</a><a className={`nav${path === '/models' ? ' on' : ''}`} {...link('/models')}><I n="chip" />Models</a><a className={`nav${path === '/agents' ? ' on' : ''}`} {...link('/agents')}><I n="cursor" />Agents</a></header>
          <div className="body">
          <Sidebar on={path === '/models' ? 'models' : path === '/agents' ? 'agents' : 'home'} />
          {path === '/models' ? <Models /> : path === '/agents' ? <Agents /> : path === '/' ? <Home /> : <main className="hmain"><div><h1 className="title">This page does not exist</h1><p className="muted" style={{ marginTop: 10, fontSize: 14 }}><a {...link('/')} style={{ textDecoration: 'underline' }}>Go to your files</a></p></div></main>}
        </div></div>
      )}
    </Ctx.Provider>
  );
}

export const Logo = () => <a className="logo" {...link('/')} aria-label="TellOffice home"><Mark /></a>;

function Sidebar({ on }: { on: 'home' | 'models' | 'agents' }) {
  const { providers, current } = useShared();
  return (
    <nav className="sb" aria-label="Workspace">
      <div className="row" style={{ gap: 10, padding: '2px 8px 16px' }}><Logo /><span className="brand">TellOffice</span></div>
      <a className={`nav${on === 'home' ? ' on' : ''}`} {...link('/')}><I n="home" />Home</a>
      <h3>Formats</h3>
      {FORMATS.map(f => READY.includes(f.id)
        ? <a key={f.id} className="nav" {...link('/')}><I n={f.id} />{f.plural}</a>
        : <span key={f.id} className="nav off"><I n={f.id} />{f.plural}<span className="end">Planned</span></span>)}
      <h3>This server</h3>
      <a className={`nav${on === 'models' ? ' on' : ''}`} {...link('/models')}><I n="chip" />Models</a>
      <a className={`nav${on === 'agents' ? ' on' : ''}`} {...link('/agents')}><I n="cursor" />Agents</a>
      <div className="model">
        {current ? <span className="dot" style={{ background: 'var(--good)' }} /> : <I n="alert" s={15} style={{ color: 'var(--acc)' }} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <b>{providers === null ? ' ' : current ? current.model : 'No model yet'}</b>
          <div className="muted" style={{ fontSize: 12 }}>{current ? current.label : 'The agent needs one'}</div>
        </div>
        <a className="btn sm" {...link('/models')}>{current ? 'Change' : 'Connect'}</a>
      </div>
    </nav>
  );
}
