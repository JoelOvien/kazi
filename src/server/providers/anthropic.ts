import Anthropic from '@anthropic-ai/sdk';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';
import { fenced } from '../text.ts';
import { McpSession } from './mcp.ts';
import { LlmError, LlmLimitError, TIMED_OUT } from './types.ts';
import type { LlmCall, Provider } from './types.ts';


const ALIASES: Record<string, string> = {
  opus: 'claude-opus-5-5',
  sonnet: 'claude-sonnet-5-5',
  haiku: 'claude-haiku-5-5',
  fable: 'claude-fable-5-2',
};
const MAX_TURNS = 150;
const MAX_SEARCH_RESUMES = 6;

let client: Anthropic | undefined;

async function request(
  params: Omit<Anthropic.Beta.Messages.MessageCreateParamsNonStreaming, 'max_tokens' | 'betas' | 'fallbacks'>,
  signal: AbortSignal,
): Promise<Anthropic.Beta.BetaMessage> {
  try {
    client ??= new Anthropic();
    const message = await client.beta.messages.create(
      {
        ...params,
        max_tokens: 16000,
        cache_control: { type: 'ephemeral' },
        // If the model declines a request on policy grounds, the API retries it on that model's
        // default fallback instead of failing the job.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
      },
      { signal },
    );
    if (message.stop_reason === 'refusal') {
      throw new LlmError(`The model declined this request${message.stop_details?.explanation ? `: ${message.stop_details.explanation}` : ''}`);
    }
    if (message.stop_reason === 'max_tokens') throw new LlmError('The model ran out of room before finishing its reply');
    return message;
  } catch (err) {
    if (err instanceof Anthropic.APIUserAbortError) throw new LlmError(TIMED_OUT);
    if (err instanceof Anthropic.RateLimitError) throw new LlmLimitError(`Anthropic rate or usage limit reached: ${err.message}`);
    if (err instanceof Anthropic.AuthenticationError) throw new LlmError('Anthropic rejected the credentials. Check ANTHROPIC_API_KEY in the .env file.');
    if (err instanceof Anthropic.APIConnectionError) throw new LlmError(`Could not reach the Anthropic API: ${err.message}`);
    if (err instanceof Anthropic.APIError) throw new LlmError(`Anthropic API error${err.status ? ` ${err.status}` : ''}: ${err.message}`);
    throw err;
  }
}

const textOf = (message: Anthropic.Beta.BetaMessage) =>
  message.content.flatMap((block) => (block.type === 'text' ? [block.text] : [])).join('\n');

// Web search results come back with citations, which cannot be combined with a JSON output
// format. So the search runs first as plain text, and its notes go into the structured request.
async function research(call: LlmCall, model: string, signal: AbortSignal): Promise<string> {
  const legacy = /^claude-(3|(opus|sonnet|haiku)-4(-[015])?(-\d{8})?$)/.test(model);
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: call.prompt }];
  for (let attempt = 0; attempt < MAX_SEARCH_RESUMES; attempt++) {
    const message = await request(
      {
        model,
        system: `${call.system}\n\nSearch the web, then write up what you found as plain text, keeping every name and link. A later step turns your notes into the final answer.`,
        messages,
        tools: [{ type: legacy ? 'web_search_20250305' : 'web_search_20260209', name: 'web_search', max_uses: 15 }],
      },
      signal,
    );
    // A paused turn resumes when the same conversation is sent back with the partial reply.
    if (message.stop_reason === 'pause_turn') {
      messages[1] = { role: 'assistant', content: message.content as Anthropic.Beta.BetaContentBlockParam[] };
      continue;
    }
    return `${call.prompt}\n\n${fenced('research_notes', textOf(message))}\n\nGive the final answer from these notes.`;
  }
  throw new LlmError('The web search did not finish');
}

export const anthropic: Provider = {
  label: 'The Anthropic API',
  async run(call, signal) {
    const model = ALIASES[call.model] ?? call.model;
    const prompt = call.webSearch ? await research(call, model, signal) : call.prompt;
    const session = call.mcpServers ? await McpSession.start(call, signal) : null;
    try {
      const tools = session?.tools.map((t) => ({ name: t.name, description: t.description, input_schema: t.inputSchema as Anthropic.Tool.InputSchema }));
      // The conversation only ever grows: replayed thinking blocks are rejected if earlier turns change.
      const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: prompt }];
      for (let turn = 0; turn < MAX_TURNS; turn++) {
        const message = await request(
          { model, system: call.system, messages, tools, output_config: { format: zodOutputFormat(call.schema) } },
          signal,
        );
        if (message.stop_reason !== 'tool_use' || !session) {
          try {
            return JSON.parse(message.content.findLast((block) => block.type === 'text')?.text ?? '');
          } catch {
            throw new LlmError('The model did not return a structured result');
          }
        }
        messages.push({ role: 'assistant', content: message.content as Anthropic.Beta.BetaContentBlockParam[] });
        const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
        // One at a time: the tools drive a single browser.
        for (const block of message.content) {
          if (block.type !== 'tool_use') continue;
          const out = await session.call(block.name, block.input);
          results.push({ type: 'tool_result', tool_use_id: block.id, content: out.text, is_error: out.isError });
        }
        messages.push({ role: 'user', content: results });
      }
      throw new LlmError('The agent used all of its steps without finishing');
    } finally {
      session?.close();
    }
  },
};
