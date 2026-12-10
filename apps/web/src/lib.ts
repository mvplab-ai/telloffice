import { useEffect, useState } from 'react';

export async function api<T>(path: string, init?: { method?: string; json?: unknown }): Promise<T> {
  const res = await fetch(`/api${path}`, { method: init?.method ?? (init?.json !== undefined ? 'POST' : 'GET'), headers: init?.json !== undefined ? { 'content-type': 'application/json' } : undefined, body: init?.json !== undefined ? JSON.stringify(init.json) : undefined });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error((body as { error?: string }).error ?? `The server answered ${res.status}.`), { code: (body as { code?: string }).code });
  return body as T;
}

export function go(to: string) { history.pushState({}, '', to); dispatchEvent(new PopStateEvent('popstate')); }
export function usePath(): string {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => { const on = () => setPath(location.pathname); addEventListener('popstate', on); return () => removeEventListener('popstate', on); }, []);
  return path;
}
/** Props for an in-app link: a real address for the browser, without a full page load. */
export const link = (to: string) => ({ href: to, onClick: (e: React.MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); go(to); } });

/** Hand the person a file made in the browser. */
export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ago(t: number): string {
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) { const h = Math.round(s / 3600); return `${h} hour${h === 1 ? '' : 's'} ago`; }
  if (s < 172800) return 'yesterday';
  if (s < 604800) return `${Math.round(s / 86400)} days ago`;
  return new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
