import { useEffect, useState } from 'react';
import { CHATGPT_USAGE_URL, EFFORTS, type Effort, type Provider, type ProviderKind } from '@telloffice/kernel';
import { api } from './lib.ts';
import { I } from './icons.tsx';
import { useShared } from './App.tsx';
import { ask } from './ui.tsx';

/** The kinds of model that run on a pasted key, which can be replaced. */
const KEYED: ProviderKind[] = ['anthropic', 'openai', 'openai-compatible'];

type Test = { ok: true; reply: string; ms: number } | { ok: false; error: string } | 'running';

export function Models() {
  const { providers, meta, reload } = useShared();
  const [tests, setTests] = useState<Record<string, Test>>({});
  const presets = [...(meta?.presets ?? []), ...(meta?.demo ? [{ id: 'demo', label: 'Demo (no AI)', kind: 'mock' as ProviderKind, baseUrl: null, needsKey: false, hint: 'A fixed script for trying the app. It does not understand instructions.' }] : [])];
  const [pick, setPick] = useState('anthropic');
  const preset = presets.find(p => p.id === pick) ?? presets[0];
  const [baseUrl, setBaseUrl] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState('');
  const [effort, setEffort] = useState<Effort>('default');
  const [found, setFound] = useState<string[]>([]);
  const [busy, setBusy] = useState('');
  const [paste, setPaste] = useState<{ kind: 'chatgpt' | 'openrouter'; state: string } | null>(null);
  const [pasted, setPasted] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState('');
  const [welcome, setWelcome] = useState(false);

  // Back from signing in at a provider: the address says which model was connected, or why none was.
  useEffect(() => {
    const q = new URLSearchParams(location.search), id = q.get('connected'), failed = q.get('connect_error');
    if (!id && !failed) return;
    history.replaceState(null, '', '/models');
    if (failed) setNotice(failed); else if (id) void connected(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  async function connected(id: string) {
    setNotice('');
    const all = await api<Provider[]>('/providers').catch(() => [] as Provider[]);
    await reload();
    // The first time, say plainly whose plan pays from now on. After that the row says it.
    if (all.find(p => p.id === id)?.kind === 'chatgpt' && !localStorage.getItem('telloffice.chatgpt.seen')) setWelcome(true);
    setEditing(id); void test(id);
  }
  async function remove(p: Provider) {
    const sure = await ask({ title: `Remove ${p.model}?`, body: p.kind === 'chatgpt' ? 'TellOffice signs out of your ChatGPT plan and deletes the sign-in from this server. To use the plan again, sign in again.' : p.kind === 'copilot' ? 'TellOffice stops using Copilot. The sign-in of this machine stays as it is.' : 'The key is deleted from this server. To use this model again, add it with its key again.', ok: 'Remove', danger: true });
    if (!sure) return;
    const r = await api<{ revoked?: boolean }>(`/providers/${p.id}`, { method: 'DELETE' }).catch(() => ({ revoked: true }));
    setNotice(r.revoked === false ? 'Removed from TellOffice. ChatGPT did not confirm the sign-out, so also disconnect TellOffice in ChatGPT under Settings, Security and login.' : '');
    void reload();
  }

  /** A new key for a model, when the old one expired or was replaced. The model and its settings stay. */
  async function changeKey(p: Provider) {
    const key = await ask({ title: `New key for ${p.model}`, body: `The key for ${p.label} is replaced, and the model is tested with it.`, ok: 'Save key', field: { label: 'API key', type: 'password', placeholder: 'Paste your key' } });
    if (!key) return;
    try { await api(`/providers/${p.id}`, { method: 'PATCH', json: { apiKey: key } }); setNotice(''); void test(p.id); }
    catch (e) { setNotice((e as Error).message); }
  }
  function choose(id: string) { const p = presets.find(x => x.id === id)!; setPick(id); setBaseUrl(p.baseUrl ?? ''); setModel(p.kind === 'mock' ? 'scripted' : ''); setEffort(p.effort ?? 'default'); setFound([]); setError(''); }
  async function test(id: string) { setTests(t => ({ ...t, [id]: 'running' })); const r = await api<Test>(`/providers/${id}/test`, { method: 'POST' }).catch(e => ({ ok: false as const, error: (e as Error).message })); setTests(t => ({ ...t, [id]: r })); }
  async function find() {
    if (!preset) return;
    setBusy('find'); setError('');
    try { const r = await api<{ models: string[] }>('/providers/models', { json: { kind: preset.kind, baseUrl: baseUrl || null, apiKey: apiKey || null } }); setFound(r.models); if (!model && r.models[0]) setModel(r.models[0]); if (!r.models.length) setError('The provider answered, but listed no models. Type the model name instead.'); }
    catch (e) { setError((e as Error).message); }
    setBusy('');
  }
  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!preset) return;
    setBusy('add'); setError('');
    try {
      const made = await api<Provider>('/providers', { json: { kind: preset.kind, label: preset.id === 'custom' ? new URL(baseUrl).host : preset.label.replace(/ \(.*/, ''), baseUrl: preset.kind === 'openai-compatible' ? baseUrl : null, model, apiKey: apiKey || null, effort: preset.kind === 'openai-compatible' ? effort : 'default' } });
      setApiKey(''); setModel(preset.kind === 'mock' ? 'scripted' : ''); setFound([]);
      await reload(); void test(made.id);
    } catch (e) { setError((e as Error).message.includes('Invalid URL') ? 'The server address is not a full web address. It should start with http:// or https://' : (e as Error).message); }
    setBusy('');
  }

  /** Leaves for the provider's own sign-in page. When that page cannot send the browser back here, the result is pasted instead. */
  async function signIn(kind: 'chatgpt' | 'openrouter', providerId?: string) {
    setBusy(kind); setNotice(''); setPaste(null); setPasted('');
    try {
      const r = await api<{ url: string; paste: boolean; state?: string }>(`/connect/${kind}/start`, { json: { origin: location.origin, providerId } });
      if (r.paste) { open(r.url, '_blank', 'noopener'); setPaste({ kind, state: r.state ?? '' }); }
      else { location.href = r.url; return; }
    } catch (e) { setNotice((e as Error).message); }
    setBusy('');
  }
  /** Copilot has nothing to approve in the browser: the server checks that its machine is signed in and allowed to use Copilot. */
  async function copilot() {
    setBusy('copilot'); setNotice(''); setPaste(null);
    try { const p = await api<Provider>('/connect/copilot', { method: 'POST' }); await connected(p.id); } catch (e) { setNotice((e as Error).message); }
    setBusy('');
  }
  async function finish() {
    if (!paste) return;
    setBusy('finish'); setNotice('');
    try {
      const p = await api<Provider>(`/connect/${paste.kind}/finish`, { json: paste.kind === 'chatgpt' ? { url: pasted.trim() } : { code: pasted.trim(), state: paste.state } });
      setPaste(null); setPasted(''); await connected(p.id);
    } catch (e) { setNotice((e as Error).message); }
    setBusy('');
  }

  return (
    <main className="hmain" style={{ paddingTop: 52 }}><div style={{ maxWidth: 980 }}>
      <h1 className="title" style={{ fontSize: 32 }}>Models</h1>
      <p className="muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 560, lineHeight: 1.5 }}>Use any model that can call tools. Keys are encrypted and stored on this server, and are only ever sent to the provider you pick.</p>
      {welcome && <div className="notice" role="status" style={{ marginTop: 20, maxWidth: 640, alignItems: 'center' }}><span style={{ flex: 1 }}><b>You're using your ChatGPT plan.</b> What the agent does in TellOffice now counts toward your plan. You can review and limit it in <a href={CHATGPT_USAGE_URL} target="_blank" rel="noreferrer">ChatGPT settings</a>.</span><button className="btn sm" onClick={() => { localStorage.setItem('telloffice.chatgpt.seen', '1'); setWelcome(false); }}>Got it</button></div>}
      <div className="mgrid">
        <section className="card" style={{ padding: '6px 12px 6px 18px' }}>
          <h2 className="vh">Connected models</h2>
          {providers?.length === 0 && <p className="muted" style={{ padding: '18px 0', fontSize: 13.5 }}>No model is connected yet. Add one to let the agent work.</p>}
          {providers?.map(p => {
            const t = tests[p.id];
            return (
              <div className="mrow" key={p.id}>
                <span className="tile">{p.label[0]?.toUpperCase()}</span>
                {/* While the model is being changed its box takes the row, and the other controls move to the line below. */}
                <div style={editing === p.id ? { flex: '1 1 100%', minWidth: 0, order: -1 } : { flex: 1, minWidth: 140 }}>
                  {editing === p.id
                    ? <PickModel p={p} onDone={async changed => { setEditing(''); if (changed) { await reload(); void test(p.id); } }} />
                    : <div style={{ fontWeight: 600, fontSize: 13.5, overflowWrap: 'anywhere' }}>{p.model}</div>}
                  <div className="muted" style={{ fontSize: 12.5, marginTop: 1 }}>{p.label}{p.kind === 'mock' ? ', a fixed script' : ''}{p.kind !== 'mock' && editing !== p.id && <button type="button" className="lnk" onClick={() => setEditing(p.id)}>Change model</button>}{KEYED.includes(p.kind) && editing !== p.id && <button type="button" className="lnk" onClick={() => void changeKey(p)}>Change key</button>}{p.kind === 'chatgpt' && <a className="lnk" href={CHATGPT_USAGE_URL} target="_blank" rel="noreferrer">Manage usage</a>}</div>
                  {t && t !== 'running' && (t.ok
                    ? <div className="ok" style={{ marginTop: 5 }}><span className="dot" />Answered in {(t.ms / 1000).toFixed(1)} seconds</div>
                    : <div className="ok bad" role="alert" style={{ marginTop: 5, alignItems: 'flex-start' }}><I n="alert" s={14} style={{ marginTop: 1 }} /><span style={{ overflowWrap: 'anywhere' }}>{t.error}</span></div>)}
                  {p.kind === 'chatgpt' && t && t !== 'running' && !t.ok && <button type="button" className="btn sm" style={{ marginTop: 7 }} onClick={() => void signIn('chatgpt', p.id)}>Sign in with ChatGPT again</button>}
                </div>
                {p.kind === 'openai-compatible' && <><label className="vh" htmlFor={`ef-${p.id}`}>Thinking before writing, for {p.model}</label><select id={`ef-${p.id}`} className="btn sm" style={{ padding: '0 6px' }} value={p.effort} title="Thinking before writing" onChange={async e => { await api(`/providers/${p.id}`, { method: 'PATCH', json: { effort: e.target.value } }); void reload(); }}>{EFFORTS.map(x => <option key={x.id} value={x.id}>Thinking: {x.id === 'default' ? 'default' : x.id === 'low' ? 'less' : 'off'}</option>)}</select></>}
                {p.isDefault ? <span className="pill">Default</span> : <button className="btn sm" onClick={async () => { await api(`/providers/${p.id}`, { method: 'PATCH', json: { isDefault: true } }); void reload(); }}>Make default</button>}
                <button className="btn sm" disabled={t === 'running'} onClick={() => test(p.id)}>{t === 'running' ? <><span className="spin" />Testing</> : 'Test'}</button>
                <button className="ib" aria-label={`Remove ${p.model}`} onClick={() => void remove(p)}><I n="trash" /></button>
              </div>
            );
          })}
        </section>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <section className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 style={{ fontSize: 14, fontWeight: 600 }}>Sign in, with no key to paste</h2>
          <button type="button" className="btn pri" disabled={!!busy} onClick={() => void signIn('chatgpt')}>{busy === 'chatgpt' ? <span className="spin" /> : null}Continue with ChatGPT</button>
          <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.45, marginTop: -4 }}>The agent runs on your ChatGPT plan (Go, Plus, Pro or Business). No API key and no separate bill.</p>
          <button type="button" className="btn" disabled={!!busy} onClick={() => void signIn('openrouter')}>{busy === 'openrouter' ? <span className="spin" /> : null}Sign in with OpenRouter</button>
          <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.45, marginTop: -4 }}>One account for GPT, Claude, Gemini, DeepSeek and many more, paid from your OpenRouter credits.</p>
          <button type="button" className="btn" disabled={!!busy} onClick={() => void copilot()}>{busy === 'copilot' ? <span className="spin" /> : null}Use GitHub Copilot</button>
          <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.45, marginTop: -4 }}>The agent runs on the Copilot plan of the GitHub account this server's machine is signed in to.</p>
          {paste && <div className="fld" style={{ marginTop: 4 }}>
            <label htmlFor="paste">{paste.kind === 'chatgpt' ? 'After you approve, your browser lands on a page that cannot open, at an address starting with http://127.0.0.1. Copy that whole address from the address bar and paste it here' : 'After you approve, OpenRouter shows a code. Paste it here'}</label>
            <div className="row" style={{ gap: 6 }}><input className="inp" id="paste" autoFocus autoComplete="off" value={pasted} onChange={e => setPasted(e.target.value)} /><button type="button" className="btn" style={{ height: 36 }} disabled={!pasted.trim() || busy === 'finish'} onClick={() => void finish()}>Connect</button></div>
          </div>}
          {notice && <p className="notice err" role="alert"><I n="alert" s={16} style={{ marginTop: 1 }} /><span style={{ overflowWrap: 'anywhere' }}>{notice}</span></p>}
          <p className="muted" style={{ fontSize: 12, lineHeight: 1.45 }}>Everyone who can open this TellOffice server uses the account you connect here.</p>
        </section>
        <form className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16 }} onSubmit={add}>
          <h2 style={{ fontSize: 14, fontWeight: 600 }}>Add a model with a key</h2>
          <div>
            <div className="lbl" id="pl">Provider</div>
            <div role="group" aria-labelledby="pl" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              {presets.map(p => <button type="button" key={p.id} className={`btn sm${p.id === preset?.id ? ' pri' : ''}`} aria-pressed={p.id === preset?.id} onClick={() => choose(p.id)}>{p.label.replace(/ \(.*/, '')}</button>)}
            </div>
            {preset && <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>{preset.hint}</p>}
          </div>
          {preset?.kind === 'openai-compatible' && <div className="fld"><label htmlFor="url">Server address</label><input className="inp" id="url" required value={baseUrl} onChange={e => setBaseUrl(e.target.value)} placeholder="https://example.com/v1" /></div>}
          {preset && preset.kind !== 'mock' && <div className="fld"><label htmlFor="key">API key{preset.needsKey ? '' : ' (if the server needs one)'}</label><input className="inp" id="key" type="password" autoComplete="off" required={preset.needsKey} value={apiKey} onChange={e => setApiKey(e.target.value)} placeholder="Paste your key" /></div>}
          <div className="fld">
            <label htmlFor="mn">Model name</label>
            <div className="row" style={{ gap: 6 }}>
              <input className="inp" id="mn" required list="found" value={model} onChange={e => setModel(e.target.value)} placeholder="Type it, or find the ones your key can use" readOnly={preset?.kind === 'mock'} />
              {preset?.kind !== 'mock' && <button type="button" className="btn" style={{ height: 36 }} disabled={busy === 'find'} onClick={find}>{busy === 'find' ? <span className="spin" /> : <I n="search" s={14} />}Find</button>}
            </div>
            <datalist id="found">{found.map(m => <option key={m} value={m} />)}</datalist>
            {found.length > 0 && <span className="muted" style={{ fontSize: 12 }}>{found.length} models found. Start typing to pick one.</span>}
          </div>
          {preset?.kind === 'openai-compatible' && <div className="fld"><label htmlFor="eff">Thinking before writing</label><select className="inp" id="eff" value={effort} onChange={e => setEffort(e.target.value as Effort)}>{EFFORTS.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}</select><span className="muted" style={{ fontSize: 12 }}>Only matters for models that think first. If a server rejects the setting, choose the model's own default.</span></div>}
          {error && <p className="notice err" role="alert"><I n="alert" s={16} style={{ marginTop: 1 }} /><span style={{ overflowWrap: 'anywhere' }}>{error}</span></p>}
          <button className="btn pri" disabled={busy === 'add'}>{busy === 'add' ? 'Adding' : 'Add and test'}</button>
        </form>
        </div>
      </div>
    </div></main>
  );
}

/** Change which model a connected provider uses, picked from the ones its key or sign-in can use. */
function PickModel({ p, onDone }: { p: Provider; onDone(changed: boolean): void }) {
  const [model, setModel] = useState(p.model);
  const [found, setFound] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => { api<{ models: string[] }>('/providers/models', { json: { providerId: p.id } }).then(r => setFound(r.models), e => { setFound([]); setError((e as Error).message); }); }, [p.id]);
  async function save() {
    if (!model.trim() || model.trim() === p.model) { onDone(false); return; }
    try { await api(`/providers/${p.id}`, { method: 'PATCH', json: { model: model.trim() } }); onDone(true); } catch (e) { setError((e as Error).message); }
  }
  return (
    <div className="fld" style={{ gap: 5 }}>
      <label className="vh" htmlFor={`pm-${p.id}`}>Model for {p.label}</label>
      <div className="row" style={{ gap: 6 }}>
        <input className="inp" style={{ height: 32, flex: 1, minWidth: 0 }} id={`pm-${p.id}`} autoFocus list={`pl-${p.id}`} value={model} onFocus={e => e.currentTarget.select()} onChange={e => setModel(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void save(); } if (e.key === 'Escape') onDone(false); }} />
        <button type="button" className="btn sm pri" onClick={() => void save()}>Use</button>
        <button type="button" className="btn sm" onClick={() => onDone(false)}>Cancel</button>
      </div>
      <datalist id={`pl-${p.id}`}>{found?.map(m => <option key={m} value={m} />)}</datalist>
      <span className="muted" style={{ fontSize: 12 }}>{error || (found === null ? 'Finding the models you can use' : found.length ? `${found.length} models to choose from. Clear the box and type to search.` : 'Type the model name.')}</span>
    </div>
  );
}
