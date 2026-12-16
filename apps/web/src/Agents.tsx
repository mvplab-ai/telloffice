// The Agents screen: how another agent connects to this server, who is connected, and keys for programs.
import { useEffect, useState } from 'react';
import type { ApiKey, FileSummary } from '@telloffice/kernel';
import { ago, api } from './lib.ts';
import { I } from './icons.tsx';
import { useShared } from './App.tsx';
import { ask } from './ui.tsx';

const GUIDE = 'https://telloffice.com/docs/use/connect-an-agent/';
const day = (t: number) => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const site = (address: string) => { try { return new URL(address).hostname; } catch { return address; } };

/** A line of text to copy, with a button that does it. */
function Copy({ label, text, secret }: { label: string; text: string; secret?: boolean }) {
  const [done, setDone] = useState(false);
  async function copy() {
    try { await navigator.clipboard.writeText(text); }
    catch { // a page that is not on HTTPS has no clipboard: the old way still works there
      const t = Object.assign(document.createElement('textarea'), { value: text });
      document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
    }
    setDone(true); setTimeout(() => setDone(false), 1600);
  }
  return (
    <div className="copy">
      <code tabIndex={0} aria-label={label} className={secret ? 'secret' : undefined}>{text}</code>
      <button type="button" className="btn sm" onClick={() => void copy()} aria-live="polite">{done ? <><I n="check" s={13} />Copied</> : 'Copy'}</button>
    </div>
  );
}

export function Agents() {
  const { meta } = useShared();
  const [keys, setKeys] = useState<ApiKey[] | null>(null);
  const [files, setFiles] = useState<FileSummary[]>([]);
  const [name, setName] = useState('');
  const [access, setAccess] = useState<'read' | 'write'>('write');
  const [some, setSome] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [days, setDays] = useState('90');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [made, setMade] = useState<{ name: string; key: string } | null>(null);
  const address = `${location.origin}/mcp`;
  const load = () => api<ApiKey[]>('/keys').then(setKeys, e => { setKeys([]); setError((e as Error).message); });
  useEffect(() => { void load(); api<FileSummary[]>('/files').then(setFiles).catch(() => {}); }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (some && !picked.length) { setError('Select one file or more, or let the key open all files.'); return; }
    setBusy(true); setError('');
    try {
      const k = await api<ApiKey & { key: string }>('/keys', { json: { name: name.trim(), access, files: some ? picked : null, ...(days ? { days: Number(days) } : {}) } });
      setMade({ name: k.name, key: k.key }); setName(''); setPicked([]); setSome(false);
      await load();
    } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  async function remove(k: ApiKey) {
    const sure = await ask(k.client
      ? { title: `End the connection of ${k.name}?`, body: `${k.name} stops at once. To use your files again, it must sign in again.`, ok: 'End connection', danger: true }
      : { title: `Remove the key "${k.name}"?`, body: 'A program that uses this key stops at once. You cannot get the key back.', ok: 'Remove key', danger: true });
    if (!sure) return;
    await api(`/keys/${k.id}`, { method: 'DELETE' }).catch(e => setError((e as Error).message));
    if (made && made.name === k.name) setMade(null);
    void load();
  }

  return (
    <main className="hmain" style={{ paddingTop: 52 }}><div style={{ maxWidth: 980 }}>
      <h1 className="title" style={{ fontSize: 32 }}>Agents</h1>
      <p className="muted" style={{ fontSize: 14, marginTop: 6, maxWidth: 600, lineHeight: 1.5 }}>Let a coding agent or an assistant work in your files. Each change it makes is in the Activity list of the file, and you can undo it.</p>
      <div className="mgrid">
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
          <section className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ fontSize: 14, fontWeight: 600 }}>Connect an agent</h2>
            <div className="fld"><span className="lbl">The MCP address of this server</span><Copy label="The MCP address of this server" text={address} /></div>
            <div className="fld"><span className="lbl">Claude Code: do this command in a terminal</span><Copy label="Command for Claude Code" text={`claude mcp add --transport http telloffice ${address}`} /></div>
            <p className="muted" style={{ fontSize: 12.5, lineHeight: 1.5 }}>
              {meta?.password
                ? <>This server has a password, so an agent must sign in or have a key. Claude and ChatGPT sign in: add the address as a connector there, and this server asks you for the password. For a program that cannot sign in, make a key. </>
                : <>This server has no password, so a program on this computer connects with no sign-in and no key. Claude and ChatGPT connect from the internet: they need a server with a public address and a password. </>}
              <a href={GUIDE} target="_blank" rel="noreferrer" style={{ textDecoration: 'underline', textUnderlineOffset: 2 }}>Read the guide</a>
            </p>
          </section>

          <section className="card" style={{ padding: '6px 12px 6px 18px' }}>
            <h2 className="vh">Connected agents and keys</h2>
            {keys?.length === 0 && <p className="muted" style={{ padding: '18px 0', fontSize: 13.5 }}>No agent signed in yet, and there are no keys.</p>}
            {keys?.map(k => {
              const ended = k.expiresAt !== null && k.expiresAt <= Date.now();
              return (
                <div className="mrow" key={k.id}>
                  <span className="tile">{k.name[0]?.toUpperCase()}</span>
                  <div style={{ flex: 1, minWidth: 160 }}>
                    <div style={{ fontWeight: 600, fontSize: 13.5, overflowWrap: 'anywhere' }}>{k.name}</div>
                    <div className="muted" style={{ fontSize: 12.5, marginTop: 1, lineHeight: 1.45 }}>
                      {k.client ? `Signed in from ${site(k.client)}` : `Key that ends in ${k.hint}`}
                      {' · '}{k.files ? `${k.files.length} file${k.files.length === 1 ? '' : 's'}` : 'All files'}
                      {' · '}{k.lastUsedAt ? `Used ${ago(k.lastUsedAt)}` : 'Not used yet'}
                      {k.expiresAt !== null && <>{' · '}<span style={ended ? { color: 'var(--bad)' } : undefined}>{ended ? 'Ended' : 'Ends'} {day(k.expiresAt)}</span></>}
                    </div>
                  </div>
                  <span className="pill">{k.access === 'write' ? 'Reads and changes' : 'Reads only'}</span>
                  <button className="ib" aria-label={k.client ? `End the connection of ${k.name}` : `Remove the key ${k.name}`} title={k.client ? 'End connection' : 'Remove key'} onClick={() => void remove(k)}><I n="trash" /></button>
                </div>
              );
            })}
          </section>
        </div>

        <form className="card" style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16 }} onSubmit={add}>
          <h2 style={{ fontSize: 14, fontWeight: 600 }}>Make a key for a program</h2>
          {made && <div className="notice" role="status" style={{ flexDirection: 'column', gap: 8 }}>
            <span><b>Copy the key for "{made.name}" now.</b> TellOffice does not show it again.</span>
            <Copy label="The new key" text={made.key} secret />
            <span>The program sends it in the header <code>Authorization: Bearer</code> and the key.</span>
            <button type="button" className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => setMade(null)}>I copied it</button>
          </div>}
          <div className="fld"><label htmlFor="kn">Name</label><input className="inp" id="kn" required maxLength={80} value={name} onChange={e => setName(e.target.value)} placeholder="For example: Report script" /></div>
          <div>
            <div className="lbl" id="ka">What it can do</div>
            <div role="group" aria-labelledby="ka" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              <button type="button" className={`btn sm${access === 'write' ? ' pri' : ''}`} aria-pressed={access === 'write'} onClick={() => setAccess('write')}>Read and change files</button>
              <button type="button" className={`btn sm${access === 'read' ? ' pri' : ''}`} aria-pressed={access === 'read'} onClick={() => setAccess('read')}>Read files only</button>
            </div>
            {access === 'write' && <p className="muted" style={{ fontSize: 12.5, marginTop: 8, lineHeight: 1.45 }}>It can also give instructions to the agent, which uses your model credit.</p>}
          </div>
          <div>
            <div className="lbl" id="kf">Which files</div>
            <div role="group" aria-labelledby="kf" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
              <button type="button" className={`btn sm${some ? '' : ' pri'}`} aria-pressed={!some} onClick={() => setSome(false)}>All files</button>
              <button type="button" className={`btn sm${some ? ' pri' : ''}`} aria-pressed={some} disabled={!files.length} onClick={() => setSome(true)}>Only the files I select</button>
            </div>
            {some && <div className="picks" role="group" aria-label="Files that the key can open">
              {files.map(f => <label key={f.id}><input type="checkbox" checked={picked.includes(f.id)} onChange={e => setPicked(p => (e.target.checked ? [...p, f.id] : p.filter(x => x !== f.id)))} /><span>{f.name}</span></label>)}
            </div>}
            {some && <p className="muted" style={{ fontSize: 12.5, marginTop: 8, lineHeight: 1.45 }}>With a list of files, the key cannot make a file.</p>}
          </div>
          <div className="fld"><label htmlFor="kd">The key stops after</label><select className="inp" id="kd" value={days} onChange={e => setDays(e.target.value)}><option value="30">30 days</option><option value="90">90 days</option><option value="365">1 year</option><option value="">No end date</option></select></div>
          {error && <p className="notice err" role="alert"><I n="alert" s={16} style={{ marginTop: 1 }} /><span style={{ overflowWrap: 'anywhere' }}>{error}</span></p>}
          <button className="btn pri" disabled={busy}>{busy ? 'Making the key' : 'Make key'}</button>
        </form>
      </div>
    </div></main>
  );
}
