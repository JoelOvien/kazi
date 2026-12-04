import { z } from 'zod';

export class LlmError extends Error {}
export class LlmLimitError extends LlmError {}

export type McpServerSpec = { command: string; args: string[] };

export type LlmCall<S extends z.ZodType = z.ZodType> = {
  agent: string;
  system: string;
  prompt: string;
  schema: S;
  model: string;
  cwd?: string;
  webSearch?: boolean;
  mcpServers?: Record<string, McpServerSpec>;
  allowedTools?: string[];
  disallowedTools?: string[];
  timeoutMs?: number;
};

export type Provider = {
  label: string;
  run(call: LlmCall, signal: AbortSignal): Promise<unknown>;
};

export const CLAUDE_ALIASES = ['opus', 'sonnet', 'haiku', 'fable'];
export const TIMED_OUT = 'Timed out waiting for the model';

export function jsonSchemaOf(schema: z.ZodType): Record<string, unknown> {
  const { $schema: _drop, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  return rest;
}
