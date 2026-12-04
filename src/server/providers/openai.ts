import { z } from 'zod';
import { errorMessage } from '../text.ts';
import { McpSession } from './mcp.ts';
import { CLAUDE_ALIASES, LlmError, LlmLimitError, TIMED_OUT, jsonSchemaOf } from './types.ts';
import type { Provider } from './types.ts';

type ToolCall = { id: string; function: { name: string; arguments: string } };
type Message = { role: string; content: string | null; tool_calls?: ToolCall[]; tool_call_id?: string };

const SUBMIT = 'submit_result';
const MAX_TURNS = 150;
const MAX_INVALID = 3;
const KEEP_TOOL_OUTPUTS = 4;
const RETRY_DELAYS_MS = [2000, 8000];

const baseUrl = () => (process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, '');

async function chat(body: Record<string, unknown>, signal: AbortSignal): Promise<Message> {
  const key = process.env.OPENAI_API_KEY;
  for (let attempt = 0; ; attempt++) {
    let res: Response;
    try {
      res = await fetch(`${baseUrl()}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) },
        body: JSON.stringify(body),
        signal,
      });
    } catch (err) {
      if (signal.aborted) throw new LlmError(TIMED_OUT);
      throw new LlmError(`Could not reach ${baseUrl()}: ${errorMessage(err)}`);
    }
    if (res.ok) {
      const data = (await res.json()) as { choices?: { message?: Message }[] };
      const message = data.choices?.[0]?.message;
      if (!message) throw new LlmError('The model returned no message');
      return message;
    }
    const detail = (await res.text()).slice(0, 500);
    const retryable = res.status === 429 || res.status >= 500;
    const delay = RETRY_DELAYS_MS[attempt];
    if (retryable && delay && !signal.aborted) {
      await new Promise((r) => setTimeout(r, delay));
      continue;
    }
    if (res.status === 429) throw new LlmLimitError(`Model rate or usage limit reached: ${detail}`);
    if (res.status === 401 || res.status === 403) throw new LlmError(`The model API rejected the key. Check OPENAI_API_KEY in the .env file. ${detail}`);
    throw new LlmError(`Model API error ${res.status}: ${detail}`);
  }
}

// A page snapshot is superseded by the next one, and a long browser session would otherwise
// outgrow the context window of smaller models.
function dropOldToolOutputs(messages: Message[]): void {
  const outputs = messages.filter((m) => m.role === 'tool');
  for (const m of outputs.slice(0, -KEEP_TOOL_OUTPUTS)) {
    if ((m.content?.length ?? 0) > 2000) m.content = '[Earlier tool output removed to save space]';
  }
}

// Works with any server that speaks the OpenAI chat completions API with function calling:
// OpenAI, OpenRouter, Gemini, Groq, Mistral, Ollama, LM Studio and others. The result comes back
// as a call to a submit function, which far more servers support than JSON-schema response formats.
export const openai: Provider = {
  label: 'The OpenAI-compatible API',
  async run(call, signal) {
    if (call.webSearch) {
      throw new LlmError('This needs web search, which Kazi only has with Claude (KAZI_PROVIDER=claude-code or anthropic). You can still add company boards by link.');
    }
    if (CLAUDE_ALIASES.includes(call.model)) {
      throw new LlmError(`"${call.model}" is a Claude model name. Set the model names your provider uses under Settings → Models.`);
    }
    const session = call.mcpServers ? await McpSession.start(call, signal) : null;
    try {
      const fn = (name: string, description: string, parameters: unknown) => ({ type: 'function', function: { name, description, parameters } });
      const tools = [
        ...(session?.tools ?? []).map((t) => fn(t.name, t.description, t.inputSchema)),
        fn(SUBMIT, 'Report the final result. Call this once, when the work is finished.', jsonSchemaOf(call.schema)),
      ];
      const messages: Message[] = [
        { role: 'system', content: `${call.system}\n\nWhen you are finished, report the result by calling the ${SUBMIT} function. Do not give the result as plain text.` },
        { role: 'user', content: call.prompt },
      ];
      let invalid = 0;
      const rejected = (problem: string) => {
        if (++invalid >= MAX_INVALID) throw new LlmError(`The model did not return a usable result: ${problem}`);
        return `${problem}\nCall ${SUBMIT} again with a corrected result.`;
      };
      const check = (value: unknown) => {
        const parsed = call.schema.safeParse(value);
        return parsed.success ? { ok: true as const, value: parsed.data } : { ok: false as const, problem: `The result has the wrong shape:\n${z.prettifyError(parsed.error)}` };
      };

      for (let turn = 0; turn < MAX_TURNS; turn++) {
        dropOldToolOutputs(messages);
        const message = await chat(
          { model: call.model, messages, tools, tool_choice: session ? 'required' : { type: 'function', function: { name: SUBMIT } } },
          signal,
        );
        // Pushed as received: some servers attach fields that must be sent back unchanged.
        messages.push(message);

        // Some servers ignore tool_choice and answer in text.
        if (!message.tool_calls?.length) {
          let value: unknown;
          try {
            value = JSON.parse((message.content ?? '').replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ''));
          } catch {
            messages.push({ role: 'user', content: rejected('The reply was not a function call.') });
            continue;
          }
          const result = check(value);
          if (result.ok) return result.value;
          messages.push({ role: 'user', content: rejected(result.problem) });
          continue;
        }

        for (const toolCall of message.tool_calls) {
          const reply = (content: string) => messages.push({ role: 'tool', tool_call_id: toolCall.id, content });
          let args: unknown;
          try {
            args = JSON.parse(toolCall.function.arguments || '{}');
          } catch {
            reply('The arguments were not valid JSON.');
            continue;
          }
          if (toolCall.function.name !== SUBMIT) {
            reply(session ? (await session.call(toolCall.function.name, args)).text : `There is no tool named ${toolCall.function.name}.`);
            continue;
          }
          const result = check(args);
          if (result.ok) return result.value;
          reply(rejected(result.problem));
        }
      }
      throw new LlmError('The agent used all of its steps without finishing');
    } finally {
      session?.close();
    }
  },
};
