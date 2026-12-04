import './setup.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../src/server/routes.ts';
import * as store from '../src/server/store.ts';
import { rawJob } from './fixtures.ts';

const H = { host: 'localhost:4600' };
const get = (path: string) => api.request(path, { headers: H });
const post = (path: string, body?: unknown, headers: Record<string, string> = { 'x-kazi': '1' }) =>
  api.request(path, { method: 'POST', headers: { ...H, 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });

let n = 0;
const job = (stage: Parameters<typeof store.insertJob>[2]) => store.insertJob(rawJob({ externalId: `r${++n}` }), `rk${n}`, stage)!;
const stageOf = (id: number) => store.getJob(id)!.stage;

test('foreign Host header is rejected', async () => {
  for (const host of ['evil.com', 'localhost.evil.com', 'evil.com:4600']) {
    assert.equal((await api.request('/status', { headers: { host } })).status, 403, host);
  }
  assert.equal((await api.request('/status')).status, 403);
  assert.equal((await api.request('/status', { headers: { host: '127.0.0.1:4600' } })).status, 200);
});

test('mutating request without X-Kazi is rejected', async () => {
  const id = job('matched');
  assert.equal((await post(`/jobs/${id}/dismiss`, undefined, {})).status, 403);
  assert.equal(stageOf(id), 'matched');
  const put = await api.request('/settings', { method: 'PUT', headers: H, body: '{}' });
  assert.equal(put.status, 403);
});

test('GET /status shape', async () => {
  const res = await get('/status');
  assert.equal(res.status, 200);
  const s: any = await res.json();
  assert.equal(s.profileReady, false);
  assert.equal(typeof s.emailConfigured, 'boolean');
  for (const k of ['new', 'low_fit', 'matched', 'preparing', 'ready', 'approved', 'applying', 'applied', 'needs_manual', 'dismissed', 'interviews', 'rejections', 'offers', 'unmatchedEmails']) {
    assert.equal(typeof s.counts[k], 'number', k);
  }
  assert.ok(Array.isArray(s.running));
  assert.ok(Array.isArray(s.recentRuns));
  assert.equal(typeof s.usage.callsToday, 'number');
  assert.equal(typeof s.usage.callsThisWeek, 'number');
});

test('stage rules return 409', async () => {
  const matched = job('matched');
  assert.equal((await post(`/jobs/${matched}/approve`)).status, 409);
  assert.equal((await post(`/jobs/${matched}/restore`)).status, 409);
  assert.equal((await post(`/jobs/${matched}/outcome`, { outcome: 'interview' })).status, 409);
  const applied = job('applied');
  assert.equal((await post(`/jobs/${applied}/dismiss`)).status, 409);
  assert.equal((await post(`/jobs/${applied}/restore`)).status, 409);
  assert.equal(stageOf(matched), 'matched');
});

test('restore works from dismissed and low_fit', async () => {
  for (const stage of ['dismissed', 'low_fit'] as const) {
    const id = job(stage);
    assert.equal((await post(`/jobs/${id}/restore`)).status, 200);
    assert.equal(stageOf(id), 'matched');
  }
});

test('mark-applied and dismiss change the stage', async () => {
  const a = job('matched');
  assert.equal((await post(`/jobs/${a}/mark-applied`)).status, 200);
  assert.equal(stageOf(a), 'applied');
  const app = store.getApplication(a)!;
  assert.equal(app.appliedBy, 'manual');
  assert.ok(app.appliedAt);
  const b = job('matched');
  assert.equal((await post(`/jobs/${b}/dismiss`)).status, 200);
  assert.equal(stageOf(b), 'dismissed');
});

test('outcome on an applied job updates outcome and furthest', async () => {
  const id = job('applied');
  assert.equal((await post(`/jobs/${id}/outcome`, { outcome: 'interview' })).status, 200);
  assert.equal((await post(`/jobs/${id}/outcome`, { outcome: 'rejected' })).status, 200);
  const app = store.getApplication(id)!;
  assert.equal(app.outcome, 'rejected');
  assert.equal(app.furthestOutcome, 'interview');
  assert.equal((await post(`/jobs/${id}/outcome`, { outcome: 'bogus' })).status, 400);
});

test('unknown or invalid job ids', async () => {
  assert.equal((await post('/jobs/99999/dismiss')).status, 404);
  assert.equal((await get('/jobs/abc')).status, 400);
  assert.equal((await get('/jobs/99999')).status, 404);
});

test('POST /jobs adds by hand and is idempotent per url', async () => {
  const body = { url: 'https://example.com/manual', company: 'Acme', title: 'Dev' };
  const a: any = await (await post('/jobs', body)).json();
  const b: any = await (await post('/jobs', body)).json();
  assert.equal(a.id, b.id);
  assert.equal(stageOf(a.id), 'matched');
  assert.equal((await post('/jobs', { ...body, url: 'nope' })).status, 400);
});

test('PUT /settings rejects an invalid body and accepts a valid one', async () => {
  const put = (b: unknown) => api.request('/settings', { method: 'PUT', headers: { ...H, 'x-kazi': '1', 'content-type': 'application/json' }, body: JSON.stringify(b) });
  const bad = await put({ model: 1 });
  assert.equal(bad.status, 400);
  assert.equal(typeof ((await bad.json()) as any).error, 'string');
  assert.equal((await put({ ...store.DEFAULT_SETTINGS, minFitScore: 61 })).status, 200);
  assert.equal(((await (await get('/settings')).json()) as any).minFitScore, 61);
  assert.equal((await put({ ...store.DEFAULT_SETTINGS, autonomy: 'yolo' })).status, 400);
});

test('POST /run/discover returns 409 when no profile exists', async () => {
  assert.equal(store.getProfile(), null);
  const res = await post('/run/discover');
  assert.equal(res.status, 409);
  assert.equal(typeof ((await res.json()) as any).error, 'string');
});

test('GET /jobs filters by stage and ignores unknown stages', async () => {
  const id = job('needs_manual');
  const list: any[] = await (await get('/jobs?stage=needs_manual,bogus')).json();
  assert.ok(list.every((j) => j.stage === 'needs_manual'));
  assert.ok(list.some((j) => j.id === id));
});
