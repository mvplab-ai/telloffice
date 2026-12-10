// The run loop: instruction in, tool calls out, until the model says it is done.
import { generateText, isStepCount, tool, type LanguageModel, type ToolSet } from 'ai';
import type { z } from 'zod';

export interface AgentTool { name: string; description: string; label: string; schema: z.ZodType; execute(input: unknown): string | Promise<string> }
export interface AgentRunOptions {
  model: LanguageModel; instructions: string; prompt: string; tools: AgentTool[];
  maxSteps?: number; abortSignal?: AbortSignal;
  /** Called just before each tool runs, with a short label a person can read ("Writing", "Editing"). */
  onActivity?: (label: string, toolName: string) => void;
}
export interface AgentRunResult { text: string; steps: number; toolCalls: number }

export async function runAgent(o: AgentRunOptions): Promise<AgentRunResult> {
  let toolCalls = 0;
  const tools: ToolSet = {};
  for (const t of o.tools) {
    tools[t.name] = tool({
      description: t.description,
      inputSchema: t.schema,
      execute: async (input: unknown) => { toolCalls++; o.onActivity?.(t.label, t.name); return await t.execute(input); },
    });
  }
  const result = await generateText({ model: o.model, instructions: o.instructions, prompt: o.prompt, tools, stopWhen: isStepCount(o.maxSteps ?? 30), abortSignal: o.abortSignal });
  return { text: result.text.trim(), steps: result.steps.length, toolCalls };
}
