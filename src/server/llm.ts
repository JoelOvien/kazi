import { z } from 'zod';
import { anthropic } from './providers/anthropic.ts';
import { claudeCode } from './providers/claude-code.ts';
import { openai } from './providers/openai.ts';
import { LlmError } from './providers/types.ts';
import type { LlmCall, Provider } from './providers/types.ts';
import { logCall } from './store.ts';

export { fenced } from './text.ts';
export { LlmError, LlmLimitError } from './providers/types.ts';
export type { LlmCall } from './providers/types.ts';

const PROVIDERS: Record<string, Provider> = { 'claude-code': claudeCode, anthropic, openai };

export function provider(): Provider {
  const id = process.env.KAZI_PROVIDER || 'claude-code';
  const found = PROVIDERS[id];
  if (!found) throw new LlmError(`Unknown KAZI_PROVIDER "${id}". Use one of: ${Object.keys(PROVIDERS).join(', ')}.`);
  return found;
}

const MAX_CONCURRENT = 3;
let active = 0;
const waiting: (() => void)[] = [];

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiting.push(resolve));
  active++;
  try {
    return await fn();
  } finally {
    active--;
    waiting.shift()?.();
  }
}

export async function runLlm<S extends z.ZodType>(call: LlmCall<S>): Promise<z.infer<S>> {
  return withSlot(async () => {
    const started = Date.now();
    let ok = false;
    try {
      const out = await provider().run(call, AbortSignal.timeout(call.timeoutMs ?? 5 * 60_000));
      const parsed = call.schema.parse(out);
      ok = true;
      return parsed;
    } finally {
      logCall(call.agent, call.model, Date.now() - started, ok);
    }
  });
}

export async function checkLlm(model: string): Promise<{ ok: boolean; detail: string }> {
  try {
    const out = await runLlm({
      agent: 'check',
      system: 'You are a connectivity check.',
      prompt: 'Reply with ok set to true.',
      schema: z.object({ ok: z.boolean() }),
      model,
      timeoutMs: 60_000,
    });
    return { ok: out.ok, detail: `${provider().label} responded using the "${model}" model.` };
  } catch (err) {
    return { ok: false, detail: err instanceof Error ? err.message : String(err) };
  }
}
