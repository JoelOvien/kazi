import { spawn } from 'node:child_process';
import { childEnv } from './env.ts';
import { LlmError, LlmLimitError, TIMED_OUT, jsonSchemaOf } from './types.ts';
import type { LlmCall, Provider } from './types.ts';

export function buildArgs(call: LlmCall): string[] {
  const builtin = call.webSearch ? ['WebSearch'] : [];
  const allowed = [...builtin, ...(call.allowedTools ?? [])];
  const args = [
    '-p',
    '--output-format', 'json',
    '--json-schema', JSON.stringify(jsonSchemaOf(call.schema)),
    '--model', call.model,
    '--system-prompt', call.system,
    '--tools', builtin.join(','),
    '--strict-mcp-config',
    '--setting-sources', '',
    '--disable-slash-commands',
    '--no-session-persistence',
    '--permission-prompts', 'none',
  ];
  if (call.mcpServers) args.push('--mcp-config', JSON.stringify({ mcpServers: call.mcpServers }));
  if (allowed.length) args.push('--allowedTools', allowed.join(','));
  if (call.disallowedTools?.length) args.push('--disallowedTools', call.disallowedTools.join(','));
  return args;
}

type CliResult = {
  is_error?: boolean;
  subtype?: string;
  result?: string;
  structured_output?: unknown;
  api_error_status?: number | null;
};

function execCli(call: LlmCall, signal: AbortSignal): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.env.CLAUDE_BIN || 'claude', buildArgs(call), {
      cwd: call.cwd,
      env: childEnv(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const stop = () => {
      child.kill('SIGTERM');
      setTimeout(() => child.kill('SIGKILL'), 5000).unref();
    };
    signal.addEventListener('abort', stop, { once: true });

    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('error', (err) => {
      signal.removeEventListener('abort', stop);
      reject(new LlmError(`Could not start the Claude Code CLI: ${err.message}`));
    });
    child.on('close', () => {
      signal.removeEventListener('abort', stop);
      if (signal.aborted) return reject(new LlmError(TIMED_OUT));
      const line = stdout.trim().split('\n').filter((l) => l.startsWith('{')).at(-1);
      try {
        resolve(JSON.parse(line ?? ''));
      } catch {
        reject(new LlmError((stderr || stdout).trim().slice(0, 500) || 'Claude returned no output'));
      }
    });
    // A CLI that exits before reading a large prompt would otherwise crash the server with EPIPE;
    // the close handler reports the failure.
    child.stdin.on('error', () => {});
    child.stdin.end(call.prompt);
  });
}

export const claudeCode: Provider = {
  label: 'Claude Code',
  async run(call, signal) {
    const out = await execCli(call, signal);
    if (out.is_error || out.structured_output == null) {
      const detail = (out.result || out.subtype || 'no structured output').slice(0, 500);
      if (out.api_error_status === 429 || /usage limit|rate limit|limit reached/i.test(detail)) {
        throw new LlmLimitError(`Claude usage limit reached: ${detail}`);
      }
      throw new LlmError(`Claude call failed: ${detail}`);
    }
    return out.structured_output;
  },
};
