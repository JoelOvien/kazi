import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve, sep } from 'node:path';
import { serve } from '@hono/node-server';
import { Hono } from 'hono';
import { ROOT } from './paths.ts';
import { startScheduler } from './pipeline.ts';
import { api } from './routes.ts';
import { recoverInterrupted } from './store.ts';

const DIST = join(ROOT, 'dist');
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
};

const app = new Hono();
app.route('/api', api);

app.get('*', (c) => {
  const requested = resolve(DIST, `.${decodeURIComponent(new URL(c.req.url).pathname)}`);
  const inside = requested === DIST || requested.startsWith(DIST + sep);
  const file = inside && existsSync(requested) && statSync(requested).isFile() ? requested : join(DIST, 'index.html');
  if (!existsSync(file)) return c.text('The dashboard has not been built yet. Run "pnpm build", or use "pnpm dev".', 503);
  return new Response(readFileSync(file), { headers: { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' } });
});

recoverInterrupted();
startScheduler();

const port = Number(process.env.PORT) || 4600;
serve({ fetch: app.fetch, port, hostname: process.env.KAZI_HOST || '127.0.0.1' }, () => {
  console.log(`Kazi is running at http://localhost:${port}`);
});
