// The model layer: one function turns a saved provider into a model the run loop can call.
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenAI } from '@ai-sdk/openai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { generateText, type LanguageModel } from 'ai';
import type { Effort, ProviderKind } from '@telloffice/kernel';

export interface ModelConfig { kind: ProviderKind; apiKey?: string | null; baseUrl?: string | null; model: string; effort?: Effort }

export function languageModel(c: ModelConfig): LanguageModel {
  const apiKey = c.apiKey || undefined, baseURL = c.baseUrl || undefined;
  if (c.kind === 'anthropic') return createAnthropic({ apiKey, baseURL })(c.model);
  if (c.kind === 'openai') return createOpenAI({ apiKey, baseURL })(c.model);
  if (c.kind === 'openai-compatible') {
    if (!baseURL) throw new Error('This provider needs a server address.');
    const effort = c.effort && c.effort !== 'default' ? c.effort : null;
    return createOpenAICompatible({ name: 'custom', apiKey, baseURL, transformRequestBody: effort ? body => ({ ...body, reasoning_effort: effort }) : undefined }).chatModel(c.model);
  }
  throw new Error(`Unknown provider kind: ${c.kind}`);
}

const DEFAULT_BASE: Partial<Record<ProviderKind, string>> = { anthropic: 'https://api.anthropic.com/v1', openai: 'https://api.openai.com/v1' };

/** Ask the provider which models this key can use, so nobody has to type a model name from memory. */
export async function listModels(c: Omit<ModelConfig, 'model'>): Promise<string[]> {
  const base = (c.baseUrl || DEFAULT_BASE[c.kind] || '').replace(/\/+$/, '');
  if (!base) throw new Error('This provider needs a server address.');
  const headers: Record<string, string> = {};
  if (c.kind === 'anthropic') { headers['x-api-key'] = c.apiKey ?? ''; headers['anthropic-version'] = '2023-06-01'; }
  else if (c.apiKey) headers.authorization = `Bearer ${c.apiKey}`;
  const res = await fetch(`${base}/models`, { headers, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`The provider answered ${res.status} ${res.statusText}. ${res.status === 401 || res.status === 403 ? 'Check the key.' : ''}`.trim());
  const body = (await res.json()) as { data?: { id?: string }[]; models?: { name?: string; id?: string }[] };
  const ids = (body.data ?? body.models ?? []).map(m => ('id' in m && m.id) || ('name' in m && m.name) || '').filter(Boolean) as string[];
  return [...new Set(ids)].sort();
}

/** Send one tiny prompt to prove the key, the address and the model name work together. */
export async function testModel(model: LanguageModel): Promise<{ ok: true; reply: string; ms: number } | { ok: false; error: string }> {
  const started = Date.now();
  try {
    const { text } = await generateText({ model, prompt: 'Reply with the single word: ready', maxOutputTokens: 512, abortSignal: AbortSignal.timeout(30_000) });
    return { ok: true, reply: text.trim().slice(0, 80), ms: Date.now() - started };
  } catch (e) { return { ok: false, error: errorText(e) }; }
}

export function errorText(e: unknown): string {
  if (e instanceof Error) { const cause = (e as { cause?: unknown }).cause; return cause instanceof Error && cause.message && !e.message.includes(cause.message) ? `${e.message} (${cause.message})` : e.message; }
  return String(e);
}
