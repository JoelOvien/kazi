import './setup.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { z } from 'zod';
import { LlmError, provider, runLlm } from '../src/server/llm.ts';
import { McpSession } from '../src/server/providers/mcp.ts';
import type { LlmCall } from '../src/server/providers/types.ts';

type Seen = { url: string; headers: Record<string, unknown>; body: any };

async function stubApi(replies: unknown[]): Promise<{ url: string; seen: Seen[]; close: () => void }> {
  const seen: Seen[] = [];
  const server = createServer((req, res) => {
    let raw = '';
    req.on('data', (d) => (raw += d));
    req.on('end', () => {
      seen.push({ url: req.url ?? '', headers: req.headers, body: JSON.parse(raw) });
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(replies.shift()));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, seen, close: () => server.close() };
}

const schema = z.object({ outcome: z.string() });
const browserCall = (over: Partial<LlmCall<typeof schema>> = {}): LlmCall<typeof schema> => ({
  agent: 'test',
  system: 'sys',
  prompt: 'go',
  schema,
  model: 'some-model',
  mcpServers: { b: { command: process.execPath, args: [join(import.meta.dirname, 'fake-mcp-server.mjs')] } },
  allowedTools: ['mcp__b__echo', 'mcp__b__run_code'],
  disallowedTools: ['mcp__b__run_code'],
  ...over,
});

function withEnv(vars: Record<string, string>, t: { after: (fn: () => void) => void }): void {
  const before = Object.fromEntries(Object.keys(vars).map((k) => [k, process.env[k]]));
  Object.assign(process.env, vars);
  t.after(() => {
    for (const [k, v] of Object.entries(before)) v === undefined ? delete process.env[k] : (process.env[k] = v);
  });
}

test('provider defaults to Claude Code and rejects unknown names', (t) => {
  withEnv({ KAZI_PROVIDER: '' }, t);
  assert.equal(provider().label, 'Claude Code');
  process.env.KAZI_PROVIDER = 'nope';
  assert.throws(() => provider(), LlmError);
});

test('a tool session offers only tools that are allowed and not denied', async () => {
  const session = await McpSession.start(browserCall(), new AbortController().signal);
  try {
    assert.deepEqual(session.tools.map((t) => t.name), ['mcp__b__echo']);
    assert.deepEqual(await session.call('mcp__b__echo', { text: 'hi' }), { text: 'echo:hi:leaked=', isError: false });
    assert.equal((await session.call('mcp__b__run_code', {})).isError, true);
  } finally {
    session.close();
  }
});

test('openai provider runs tools, keeps keys from them and retries a result in the wrong shape', async (t) => {
  const call = (name: string, args: unknown) => ({ choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: name, type: 'function', function: { name, arguments: JSON.stringify(args) } }] } }] });
  const api = await stubApi([call('mcp__b__echo', { text: 'hi' }), call('submit_result', { outcome: 1 }), call('submit_result', { outcome: 'done' })]);
  t.after(api.close);
  withEnv({ KAZI_PROVIDER: 'openai', OPENAI_BASE_URL: api.url, OPENAI_API_KEY: 'test-key', GMAIL_USER: 'someone' }, t);

  assert.deepEqual(await runLlm(browserCall()), { outcome: 'done' });
  const [first, second, third] = api.seen;
  assert.equal(first!.url, '/chat/completions');
  assert.equal(first!.headers.authorization, 'Bearer test-key');
  assert.deepEqual(first!.body.tools.map((x: any) => x.function.name), ['mcp__b__echo', 'submit_result']);
  assert.equal(first!.body.tool_choice, 'required');
  assert.equal(second!.body.messages.at(-1).content, 'echo:hi:leaked=');
  assert.match(third!.body.messages.at(-1).content, /wrong shape/);
});

test('openai provider forces the result call when there are no tools, and refuses Claude names and web search', async (t) => {
  const api = await stubApi([{ choices: [{ message: { role: 'assistant', content: '```json\n{"outcome":"text"}\n```' } }] }]);
  t.after(api.close);
  withEnv({ KAZI_PROVIDER: 'openai', OPENAI_BASE_URL: api.url, OPENAI_API_KEY: '' }, t);

  const plain = browserCall({ mcpServers: undefined });
  assert.deepEqual(await runLlm(plain), { outcome: 'text' });
  assert.deepEqual(api.seen[0]!.body.tool_choice, { type: 'function', function: { name: 'submit_result' } });
  assert.equal(api.seen[0]!.headers.authorization, undefined);
  await assert.rejects(runLlm({ ...plain, model: 'opus' }), /Claude model name/);
  await assert.rejects(runLlm({ ...plain, webSearch: true }), /web search/);
});

test('anthropic provider maps model names, loops over tool calls and returns the structured result', async (t) => {
  const message = (stop_reason: string, content: unknown[]) => ({ id: 'msg', type: 'message', role: 'assistant', model: 'claude-opus-5-5', stop_reason, content, usage: { input_tokens: 1, output_tokens: 1 } });
  const api = await stubApi([
    message('tool_use', [{ type: 'tool_use', id: 'tu1', name: 'mcp__b__echo', input: { text: 'hi' } }]),
    message('end_turn', [{ type: 'text', text: '{"outcome":"done"}' }]),
  ]);
  t.after(api.close);
  withEnv({ KAZI_PROVIDER: 'anthropic', ANTHROPIC_BASE_URL: api.url, ANTHROPIC_API_KEY: 'test-key' }, t);

  assert.deepEqual(await runLlm(browserCall({ model: 'opus' })), { outcome: 'done' });
  const [first, second] = api.seen;
  assert.match(first!.url, /^\/v1\/messages/);
  assert.equal(first!.body.model, 'claude-opus-5-5');
  assert.equal(first!.body.output_config.format.type, 'json_schema');
  assert.deepEqual(first!.body.tools.map((x: any) => x.name), ['mcp__b__echo']);
  assert.equal(first!.body.tool_choice, undefined);
  assert.deepEqual(second!.body.messages.at(-1).content, [{ type: 'tool_result', tool_use_id: 'tu1', content: 'echo:hi:leaked=', is_error: false }]);
});
