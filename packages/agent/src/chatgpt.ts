// A ChatGPT plan as a model. OpenAI lets open-source, locally run apps complete Responses API requests on the plan of a
// person who signed in with ChatGPT (developers.openai.com/siwc). That route is stricter than the API-key one, so every
// request is reshaped here: it must stream and not be stored, a fixed list of fields is refused, function tools have to
// sit inside a namespace, and system messages have to be developer messages.
import { createOpenAI } from '@ai-sdk/openai';
import { defaultSettingsMiddleware, wrapLanguageModel, type LanguageModel } from 'ai';
import { CHATGPT_USAGE_URL } from '@telloffice/kernel';

export const CHATGPT_API = 'https://api.openai.com/v1';
const NAMESPACE = 'telloffice';
const REFUSED = ['background', 'conversation', 'max_output_tokens', 'max_tool_calls', 'metadata', 'moderation', 'multi_agent', 'prompt', 'prompt_cache_retention', 'safety_identifier', 'temperature', 'top_logprobs', 'top_p', 'truncation', 'user', 'previous_response_id'];

type Json = Record<string, unknown>;

/** The request as the ChatGPT-plan route accepts it. */
export function planRequest(body: Json): Json {
  const out: Json = { ...body, store: false, stream: true };
  for (const k of REFUSED) delete out[k];
  if (Array.isArray(body.tools)) {
    const fns = (body.tools as Json[]).filter(t => t.type === 'function'), rest = (body.tools as Json[]).filter(t => t.type !== 'function');
    out.tools = fns.length ? [{ type: 'namespace', name: NAMESPACE, description: 'Tools that read and change the document the person has open in TellOffice.', tools: fns }, ...rest] : rest;
    if (!(out.tools as unknown[]).length) { delete out.tools; delete out.tool_choice; }
  }
  const input = typeof body.input === 'string' ? [{ role: 'user', content: body.input }] : Array.isArray(body.input) ? (body.input as Json[]) : [];
  out.input = input.filter(i => i.type !== 'item_reference').map(i =>
    i.role === 'system' ? { ...i, role: 'developer' } : i.type === 'function_call' && !i.namespace ? { ...i, namespace: NAMESPACE } : i);
  return out;
}

const WORDS: Record<string, string> = {
  subscription_sharing_usage_limit_exceeded: `The usage limit of your ChatGPT plan, or the limit you set for this app, is reached. Review it in ChatGPT under Settings, Usage (${CHATGPT_USAGE_URL}).`,
  subscription_sharing_user_not_eligible: 'This ChatGPT account, workspace or plan cannot be used in other apps. Use an API key, or sign in with another ChatGPT account on the Models screen.',
  subscription_sharing_usage_unavailable: 'ChatGPT could not check your plan usage just now. Try again in a minute.',
  subscription_sharing_user_unavailable: 'ChatGPT could not read your account just now. Try again in a minute.',
  subscription_sharing_invalid_user: 'ChatGPT no longer accepts this sign-in. Sign in with ChatGPT again on the Models screen.',
  subscription_sharing_route_not_supported: 'ChatGPT plans cannot be used for this kind of request.',
  chatpass_v2_scope_not_authorized: 'This sign-in does not include permission to use your ChatGPT plan. Sign in with ChatGPT again on the Models screen and allow plan use.',
  chatpass_v2_invalid_authorization_context: 'This sign-in does not include permission to use your ChatGPT plan. Sign in with ChatGPT again on the Models screen and allow plan use.',
};
/** What went wrong, for a person. `param` names the refused part of a request when OpenAI gives one. */
export function planError(code: string | undefined, message: string | undefined, status: number, param?: string | null): string {
  if (code && WORDS[code]) return WORDS[code]!;
  if (code === 'subscription_sharing_unsupported_capability') return `This model or request is not available on a ChatGPT plan${param ? ` (${param})` : ''}. Pick another model on the Models screen.`;
  if (status === 401) return 'ChatGPT did not accept this sign-in. Sign in with ChatGPT again on the Models screen.';
  if (status === 403 && !message) return 'ChatGPT refused this request for your account or region.';
  return message || `ChatGPT answered ${status}.`;
}
/** A failure in the shape the OpenAI client reads. Usage limits are sent as 403, not 429, so nothing retries them. */
const failure = (status: number, code: string | undefined, text: string) =>
  new Response(JSON.stringify({ error: { message: text, type: 'invalid_request_error', param: null, code: code ?? null } }), { status: status === 429 ? 403 : status, headers: { 'content-type': 'application/json' } });

/** Reads a finished event stream down to its last word: the completed response, or the reason there is none. */
export async function readPlanStream(res: Response): Promise<Response> {
  const text = await res.text();
  let done: Json | null = null, failed: { code?: string; message?: string } | null = null, sawEnd = false;
  for (const block of text.split(/\r?\n\r?\n/)) {
    const data = block.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('\n');
    if (!data || data === '[DONE]') continue;
    let e: Json;
    try { e = JSON.parse(data) as Json; } catch { continue; }
    if (e.type === 'response.completed' || e.type === 'response.incomplete') { done = e.response as Json; sawEnd = true; }
    else if (e.type === 'response.failed') { failed = ((e.response as Json | undefined)?.error as { code?: string; message?: string } | undefined) ?? { message: 'The response failed.' }; sawEnd = true; }
    else if (e.type === 'error') { failed = { code: e.code as string | undefined, message: e.message as string | undefined }; sawEnd = true; }
  }
  if (failed) return failure(failed.code?.includes('usage_limit') ? 429 : 400, failed.code, planError(failed.code, failed.message, 400));
  if (!done || !sawEnd) return failure(502, undefined, 'ChatGPT stopped answering before the response was complete. Try again.');
  return new Response(JSON.stringify(done), { status: 200, headers: { 'content-type': 'application/json' } });
}

export interface PlanAccess {
  /** A bearer token that is valid now. With `fresh`, one newly renewed: the last one was refused. */
  token(fresh?: boolean): Promise<string>;
  api?: string;
  fetch?: typeof globalThis.fetch;
}

/** The fetch the OpenAI client is given: it signs, reshapes, and turns the mandatory stream back into one answer. */
export function planFetch(access: PlanAccess): typeof globalThis.fetch {
  const net = access.fetch ?? globalThis.fetch;
  return async (url, init) => {
    let wanted = false, body = init?.body;
    if (typeof body === 'string' && String(url).endsWith('/responses')) {
      const asked = JSON.parse(body) as Json;
      wanted = asked.stream === true;
      body = JSON.stringify(planRequest(asked));
    }
    const send = async (fresh: boolean) => {
      const headers = new Headers(init?.headers);
      headers.set('authorization', `Bearer ${await access.token(fresh)}`);
      return net(url, { ...init, headers, body });
    };
    let res = await send(false);
    if (res.status === 401) res = await send(true);
    if (!res.ok) {
      // Before a stream opens the body is not always the usual error object: it can be {"detail": "..."}.
      const raw = await res.text();
      let code: string | undefined, message: string | undefined, param: string | null | undefined;
      try { const j = JSON.parse(raw) as { error?: { code?: string; message?: string; param?: string | null }; detail?: unknown }; code = j.error?.code; message = j.error?.message ?? (typeof j.detail === 'string' ? j.detail : undefined); param = j.error?.param; } catch { message = raw.slice(0, 300) || undefined; }
      return failure(res.status, code, planError(code, message, res.status, param));
    }
    return wanted ? res : readPlanStream(res);
  };
}

/** A model that runs on the signed-in person's ChatGPT plan. */
export function chatgptModel(model: string, access: PlanAccess): LanguageModel {
  const openai = createOpenAI({ apiKey: 'chatgpt-plan', baseURL: access.api ?? CHATGPT_API, fetch: planFetch(access) });
  // Saying "not stored" up front makes the client send whole items back on later steps instead of references to stored ones.
  return wrapLanguageModel({ model: openai.responses(model), middleware: defaultSettingsMiddleware({ settings: { providerOptions: { openai: { store: false, systemMessageMode: 'developer' } } } }) });
}

/** The models the signed-in account may use, in the order ChatGPT lists them. */
export async function chatgptModels(access: PlanAccess): Promise<{ id: string; name: string }[]> {
  const net = access.fetch ?? globalThis.fetch;
  const get = async (fresh: boolean) => net(`${access.api ?? CHATGPT_API}/models`, { headers: { authorization: `Bearer ${await access.token(fresh)}` }, signal: AbortSignal.timeout(15_000) });
  let res = await get(false);
  if (res.status === 401) res = await get(true);
  if (!res.ok) throw new Error(planError(undefined, undefined, res.status));
  const body = (await res.json()) as { models?: { slug?: string; display_name?: string; visibility?: string }[]; data?: { id?: string }[] };
  const listed = (body.models ?? []).filter(m => m.slug && (m.visibility ?? 'list') === 'list').map(m => ({ id: m.slug!, name: m.display_name || m.slug! }));
  return listed.length ? listed : (body.data ?? []).filter(m => m.id).map(m => ({ id: m.id!, name: m.id! }));
}
