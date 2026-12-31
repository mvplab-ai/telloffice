// A scripted stand-in for a model. It involves no AI: it writes a fixed outline so the whole loop
// (instruction, edits, activity, undo) can be tried and tested without a key. Enabled only with TELLOFFICE_DEMO_MODEL=1.
import { MockLanguageModelV4 } from 'ai/test';
import type { LanguageModel } from 'ai';

const usage = { inputTokens: { total: 0, noCache: 0, cacheRead: undefined, cacheWrite: undefined }, outputTokens: { total: 0, text: 0, reasoning: undefined } };

export function demoModel(delayMs = 350): LanguageModel {
  return new MockLanguageModelV4({
    provider: 'demo', modelId: 'scripted',
    doGenerate: async ({ prompt, tools }) => {
      await new Promise(r => setTimeout(r, delayMs));
      const toolTurns = prompt.filter(m => m.role === 'tool').length;
      const user = prompt.filter(m => m.role === 'user').at(-1);
      const said = user && Array.isArray(user.content) ? user.content.map(p => (p.type === 'text' ? p.text : '')).join('') : '';
      const instruction = (said.split('Instruction:').at(-1) ?? '').trim().slice(0, 120) || 'your request';
      // The script uses the tools of the tab it is in: a deck gets slides, a sheet gets cells, a doc gets text.
      const has = (name: string) => !!tools?.some(t => t.name === name);
      const call = (id: string, toolName: string, input: unknown) => ({ content: [{ type: 'tool-call' as const, toolCallId: id, toolName, input: JSON.stringify(input) }], finishReason: { unified: 'tool-calls' as const, raw: undefined }, usage, warnings: [] });
      const say = (text: string) => ({ content: [{ type: 'text' as const, text }], finishReason: { unified: 'stop' as const, raw: undefined }, usage, warnings: [] });
      if (has('deck_from_doc') && /\b(make|turn|convert)\b/i.test(instruction) && /\bdoc\b/i.test(instruction) && /\b(slides?|deck)\b/i.test(instruction)) {
        if (toolTurns === 0) return call('demo-1', 'deck_from_doc', {});
        return say('Made a deck from the doc.');
      }
      if (has('add_slide')) {
        if (toolTurns === 0) return call('demo-1', 'add_slide', { layout: 'title', title: 'Demo deck', subtitle: `You asked: ${instruction}` });
        if (toolTurns === 1) return call('demo-2', 'add_slide', { layout: 'content', title: 'This is the demo model', body: '- A fixed script wrote these slides, with no AI in it\n- Connect a real model on the Models screen\n- Use Undo to remove these slides in one step', notes: 'The demo model always writes the same two slides.' });
        return say('Added two demo slides: a title slide and a slide with three points.');
      }
      if (has('set_cells')) {
        if (toolTurns === 0) return call('demo-1', 'set_cells', { start: 'A1', rows: [['Demo', 'Amount'], ['First item', 120], ['Second item', 80], ['Total', '=SUM(B2:B3)']] });
        return say('Added a small demo table with a total. A fixed script wrote it, with no AI in it.');
      }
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
