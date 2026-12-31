// Shared shapes used by the server, the web app and every format plug-in.

export type Format = 'doc' | 'slides' | 'sheet' | 'design' | 'data' | 'board';

export const FORMATS: { id: Format; label: string; plural: string; ready: boolean }[] = [
  { id: 'doc', label: 'Doc', plural: 'Docs', ready: true },
  { id: 'slides', label: 'Slides', plural: 'Slides', ready: true },
  { id: 'sheet', label: 'Sheet', plural: 'Sheets', ready: true },
  { id: 'design', label: 'Design', plural: 'Designs', ready: false },
  { id: 'data', label: 'Data', plural: 'Data', ready: false },
  { id: 'board', label: 'Whiteboard', plural: 'Whiteboards', ready: false },
];

export interface Tab { id: string; fileId: string; format: Format; title: string; position: number }
export const formatLabel = (f: Format) => FORMATS.find(x => x.id === f)?.label ?? f;
/** A template as the browser lists it. `thumb` is the format's own miniature data. */
export interface TemplateCard { id: string; format: Format; name: string; description: string; category: string; thumb: unknown }
export interface FileSummary { id: string; name: string; createdAt: number; updatedAt: number; tabs: Tab[]; preview?: string; thumb?: unknown; /** Doc page setup when it is not Letter, portrait, 1 inch. Older readers ignore it. */ page?: unknown; lastRun?: { status: RunStatus; finishedAt: number | null } }

export type RunStatus = 'running' | 'done' | 'failed' | 'stopped';
export type RunDecision = 'pending' | 'kept' | 'undone';
export interface Run {
  id: string; tabId: string; instruction: string; scopeLabel: string | null; model: string;
  status: RunStatus; decision: RunDecision; activity: string | null; summary: string | null; error: string | null;
  changed: string[]; canUndo: boolean; createdAt: number; finishedAt: number | null;
}

/** `chatgpt` runs on a ChatGPT plan the person signed in to, `copilot` on the GitHub Copilot the server's machine is signed in to. Neither has a key. */
export type ProviderKind = 'anthropic' | 'openai' | 'openai-compatible' | 'mock' | 'chatgpt' | 'copilot';
/** How much a model that thinks before answering should think. Less thinking means the writing starts sooner. */
export type Effort = 'default' | 'low' | 'none';
export const EFFORTS: { id: Effort; label: string }[] = [{ id: 'default', label: "Model's own default" }, { id: 'low', label: 'Less, starts writing sooner' }, { id: 'none', label: 'Off, fastest' }];
/** Where a person reviews and limits what an app may use of their ChatGPT plan. */
export const CHATGPT_USAGE_URL = 'https://chatgpt.com/settings/usage';
export interface Provider { id: string; kind: ProviderKind; label: string; baseUrl: string | null; model: string; effort: Effort; hasKey: boolean; isDefault: boolean }

/** Ready-made provider choices for the Models screen. Model names are loaded from the provider, not hard-coded. */
export const PROVIDER_PRESETS: { id: string; label: string; kind: ProviderKind; baseUrl: string | null; needsKey: boolean; hint: string; effort?: Effort }[] = [
  { id: 'anthropic', label: 'Anthropic (Claude)', kind: 'anthropic', baseUrl: null, needsKey: true, hint: 'Key from console.anthropic.com' },
  { id: 'openai', label: 'OpenAI', kind: 'openai', baseUrl: null, needsKey: true, hint: 'Key from platform.openai.com' },
  { id: 'kimi', label: 'Kimi (Moonshot)', kind: 'openai-compatible', baseUrl: 'https://api.moonshot.ai/v1', needsKey: true, hint: 'Key from platform.moonshot.ai' },
  { id: 'deepseek', label: 'DeepSeek', kind: 'openai-compatible', baseUrl: 'https://api.deepseek.com/v1', needsKey: true, hint: 'Key from platform.deepseek.com' },
  { id: 'openrouter', label: 'OpenRouter', kind: 'openai-compatible', baseUrl: 'https://openrouter.ai/api/v1', needsKey: true, hint: 'One key for many models' },
  { id: 'ollama', label: 'Ollama (on this machine)', kind: 'openai-compatible', baseUrl: 'http://localhost:11434/v1', needsKey: false, hint: 'No key needed. Ollama must be running', effort: 'low' },
  { id: 'custom', label: 'Other OpenAI-compatible', kind: 'openai-compatible', baseUrl: '', needsKey: false, hint: 'Any server that speaks the OpenAI chat API' },
];

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
/** A short random id with a readable prefix, for example `f_k3x9q2m1ab`. */
export function newId(prefix: string, length = 10): string {
  const bytes = new Uint8Array(length);
  globalThis.crypto.getRandomValues(bytes);
  let out = '';
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return `${prefix}_${out}`;
}

/** A key that lets a program use the API. `files` is the list of files it can open, or null for all of them. `hint` is the last four characters of the key. `client` is set when an assistant got the key by sign-in: the address that identifies that assistant. */
export interface ApiKey { id: string; name: string; access: 'read' | 'write'; files: string[] | null; hint: string; createdAt: number; expiresAt: number | null; lastUsedAt: number | null; client: string | null }

/** Message sent to every open copy of a tab when an agent run changes. */
export interface RunEvent { type: 'run'; run: Run }
