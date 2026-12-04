import { spawn } from 'node:child_process';
import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { toolEnv } from './env.ts';
import { LlmError } from './types.ts';
import type { LlmCall, McpServerSpec } from './types.ts';

export type McpTool = { name: string; description: string; inputSchema: Record<string, unknown> };
export type McpResult = { text: string; isError: boolean };

type Pending = { resolve: (value: any) => void; reject: (err: Error) => void };

// A minimal Model Context Protocol client over stdio: newline-delimited JSON-RPC.
class Connection {
  private child: ChildProcessWithoutNullStreams;
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private buffer = '';
  private closed: Error | null = null;

  constructor(spec: McpServerSpec, cwd?: string) {
    this.child = spawn(spec.command, spec.args, { cwd, env: toolEnv(), stdio: ['pipe', 'pipe', 'pipe'] });
    this.child.stderr.resume();
    this.child.stdout.on('data', (chunk) => {
      this.buffer += chunk;
      for (let end = this.buffer.indexOf('\n'); end >= 0; end = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, end);
        this.buffer = this.buffer.slice(end + 1);
        this.receive(line);
      }
    });
    this.child.on('error', (err) => this.fail(new LlmError(`Could not start a tool server: ${err.message}`)));
    this.child.on('close', () => this.fail(new LlmError('The tool server stopped')));
    this.child.stdin.on('error', () => {});
  }

  private fail(err: Error): void {
    this.closed ??= err;
    for (const p of this.pending.values()) p.reject(this.closed);
    this.pending.clear();
  }

  private send(message: Record<string, unknown>): void {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  }

  private receive(line: string): void {
    let msg: any;
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (msg.method) {
      // Requests from the server: answer pings, refuse everything else (sampling, roots, elicitation).
      if (msg.id != null) this.send(msg.method === 'ping' ? { id: msg.id, result: {} } : { id: msg.id, error: { code: -32601, message: 'Method not found' } });
      return;
    }
    const waiting = this.pending.get(msg.id);
    if (!waiting) return;
    this.pending.delete(msg.id);
    if (msg.error) waiting.reject(new LlmError(`Tool server error: ${msg.error.message ?? 'unknown'}`));
    else waiting.resolve(msg.result);
  }

  request(method: string, params: Record<string, unknown> = {}): Promise<any> {
    if (this.closed) return Promise.reject(this.closed);
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.send({ id, method, params });
    });
  }

  async initialize(): Promise<void> {
    await this.request('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'kazi', version: '0.1.0' } });
    this.send({ method: 'notifications/initialized' });
  }

  async listTools(): Promise<McpTool[]> {
    const tools: McpTool[] = [];
    let cursor: string | undefined;
    do {
      const page = await this.request('tools/list', cursor ? { cursor } : {});
      for (const t of page.tools ?? []) tools.push({ name: t.name, description: t.description ?? '', inputSchema: t.inputSchema ?? { type: 'object' } });
      cursor = page.nextCursor;
    } while (cursor);
    return tools;
  }

  close(): void {
    this.fail(new LlmError('The tool server was closed'));
    this.child.kill('SIGTERM');
    setTimeout(() => this.child.kill('SIGKILL'), 5000).unref();
  }
}

// Tools carry the same mcp__<server>__<tool> names the Claude Code CLI gives them, so one allow
// list and one deny list govern every provider. A tool is offered only if it is allowed and not denied.
export class McpSession {
  readonly tools: McpTool[] = [];
  private routes = new Map<string, { connection: Connection; tool: string }>();
  private connections: Connection[] = [];

  static async start(call: LlmCall, signal: AbortSignal): Promise<McpSession> {
    const session = new McpSession();
    signal.addEventListener('abort', () => session.close(), { once: true });
    try {
      for (const [server, spec] of Object.entries(call.mcpServers ?? {})) {
        const connection = new Connection(spec, call.cwd);
        session.connections.push(connection);
        await connection.initialize();
        for (const tool of await connection.listTools()) {
          const name = `mcp__${server}__${tool.name}`;
          if (!call.allowedTools?.includes(name) || call.disallowedTools?.includes(name)) continue;
          session.tools.push({ ...tool, name });
          session.routes.set(name, { connection, tool: tool.name });
        }
      }
    } catch (err) {
      session.close();
      throw err;
    }
    return session;
  }

  async call(name: string, args: unknown): Promise<McpResult> {
    const route = this.routes.get(name);
    if (!route) return { text: `There is no tool named ${name}.`, isError: true };
    const result = await route.connection.request('tools/call', { name: route.tool, arguments: args ?? {} });
    const text = (result.content ?? [])
      .map((part: any) => (part.type === 'text' ? part.text : `[${part.type} content omitted]`))
      .join('\n');
    return { text: text || '(no output)', isError: Boolean(result.isError) };
  }

  close(): void {
    for (const connection of this.connections) connection.close();
  }
}
