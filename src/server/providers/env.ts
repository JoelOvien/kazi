// The Claude Code CLI gets neither the variables that would make it a nested Claude Code session
// (when Kazi is started from inside one) nor Kazi's own mailbox credentials.
export function childEnv(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env = { ...source };
  for (const key of Object.keys(env)) {
    const nested = key === 'CLAUDECODE' || key === 'CLAUDE_PID' || key === 'CLAUDE_EFFORT' || key.startsWith('CLAUDE_CODE_');
    if (nested || key.startsWith('GMAIL_') || key.startsWith('IMAP_')) delete env[key];
  }
  return env;
}

// Tool servers Kazi starts itself (the agent's browser) also get no model-provider credentials.
export function toolEnv(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env = childEnv(source);
  for (const key of Object.keys(env)) {
    if (/^(ANTHROPIC|OPENAI)_|_API_KEY$|_AUTH_TOKEN$/.test(key)) delete env[key];
  }
  return env;
}
