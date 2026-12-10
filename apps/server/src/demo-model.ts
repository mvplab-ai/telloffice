// A scripted stand-in for a model. It involves no AI: it writes a fixed outline so the whole loop
// (instruction, edits, activity, undo) can be tried and tested without a key. Enabled only with TELLOFFICE_DEMO_MODEL=1.
import { MockLanguageModelV4 } from 'ai/test';
import type { LanguageModel } from 'ai';

const usage = { inputTokens: { total: 0, noCache: 0, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 0, text: 0, reasoning: undefined } };

export function demoModel(delayMs = 350): LanguageModel {
  return new MockLanguageModelV4({
    provider: 'demo', modelId: 'scripted',
    doGenerate: async ({ prompt }) => {
      await new Promise(r => setTimeout(r, delayMs));
      const toolTurns = prompt.filter(m => m.role === 'tool').length;
      const user = prompt.filter(m => m.role === 'user').at(-1);
      const said = user && Array.isArray(user.content) ? user.content.map(p => (p.type === 'text' ? p.text : '')).join('') : '';
      const instruction = (said.split('Instruction:').at(-1) ?? '').trim().slice(0, 120) || 'your request';
      if (toolTurns === 0) return { content: [{ type: 'tool-call', toolCallId: 'demo-1', toolName: 'insert_blocks', input: JSON.stringify({ after: 'end', blocks: [
        { type: 'heading', level: 2, text: 'Demo draft' },
        { type: 'paragraph', text: `This text was written by the **demo model**, a fixed script with no AI in it. You asked: *${instruction}*` },
      ] }) }], finishReason: { unified: 'tool-calls', raw: undefined }, usage, warnings: [] };
      if (toolTurns === 1) return { content: [{ type: 'tool-call', toolCallId: 'demo-2', toolName: 'insert_blocks', input: JSON.stringify({ after: 'end', blocks: [
        { type: 'bullet_list', items: ['Connect a real model on the Models screen', 'Ask again, and the agent will do the actual work', 'Use Undo to remove this draft in one step'] },
      ] }) }], finishReason: { unified: 'tool-calls', raw: undefined }, usage, warnings: [] };
      return { content: [{ type: 'text', text: 'Added a demo draft with a heading, a paragraph and a short list.' }], finishReason: { unified: 'stop', raw: undefined }, usage, warnings: [] };
    },
  });
}
