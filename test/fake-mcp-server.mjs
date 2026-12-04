import { createInterface } from 'node:readline';

const tool = (name) => ({ name, description: name, inputSchema: { type: 'object', properties: { text: { type: 'string' } } } });
const send = (message) => process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);

createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id == null) return;
  if (method === 'initialize') return send({ id, result: { protocolVersion: params.protocolVersion, capabilities: { tools: {} }, serverInfo: { name: 'fake', version: '1' } } });
  if (method === 'tools/list') return send({ id, result: { tools: [tool('echo'), tool('run_code'), tool('unlisted')] } });
  if (method === 'tools/call') {
    const leaked = Object.keys(process.env).filter((k) => /API_KEY|GMAIL/.test(k));
    return send({ id, result: { content: [{ type: 'text', text: `${params.name}:${params.arguments.text}:leaked=${leaked.join(',')}` }] } });
  }
  send({ id, error: { code: -32601, message: 'Method not found' } });
});
