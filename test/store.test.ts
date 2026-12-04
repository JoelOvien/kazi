import './setup.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../src/server/store.ts';
import { rawJob } from './fixtures.ts';

let n = 0;
const add = (over = {}, stage: Parameters<typeof store.insertJob>[2] = 'new') => store.insertJob(rawJob({ externalId: `e${++n}`, ...over }), `k${n}`, stage)!;

test('insertJob ignores a duplicate (source, externalId)', () => {
  const first = store.insertJob(rawJob({ externalId: 'dup' }), 'dk', 'new');
  assert.equal(typeof first, 'number');
  assert.equal(store.insertJob(rawJob({ externalId: 'dup', title: 'Other' }), 'dk2', 'new'), null);
  assert.equal(store.getJob(first!)!.title, 'Backend Engineer');
  assert.notEqual(store.insertJob(rawJob({ externalId: 'dup', source: 'other' }), 'dk3', 'new'), null);
  assert.equal(store.hasDedupeKey('dk'), true);
  assert.equal(store.hasDedupeKey('nope'), false);
});

test('insertJob round-trips remote tri-state', () => {
  assert.equal(store.getJob(add({ remote: true }))!.remote, true);
  assert.equal(store.getJob(add({ remote: false }))!.remote, false);
  assert.equal(store.getJob(add({ remote: null }))!.remote, null);
});

test('patchApplication upserts and round-trips JSON fields', () => {
  const id = add();
  assert.equal(store.getApplication(id), null);
  const resume = { headline: 'h', summary: 's', experience: [{ ref: 0, bullets: ['b'], technologies: ['t'] }], skills: [], projects: [], achievements: [] };
  const review = { score: 88, unsupportedClaims: [], issues: [], strengths: [], keywordsCovered: [], keywordsMissing: [], passed: true, rounds: 2 };
  store.patchApplication(id, { resume, coverLetter: 'Dear', review });
  let app = store.getApplication(id)!;
  assert.deepEqual(app.resume, resume);
  assert.deepEqual(app.review, review);
  assert.equal(app.coverLetter, 'Dear');
  assert.equal(app.outcome, 'none');
  store.patchApplication(id, { outcome: 'interview', manualReason: 'captcha' });
  store.patchApplication(id, { manualReason: null });
  app = store.getApplication(id)!;
  assert.equal(app.outcome, 'interview');
  assert.equal(app.manualReason, null);
  assert.deepEqual(app.resume, resume);
});

test('patchApplication can clear a JSON column', () => {
  const id = add();
  store.patchApplication(id, { report: { outcome: 'blocked', blocker: 'captcha', summary: 's', confirmationText: '', answered: [], unanswered: [] } });
  assert.equal(store.getApplication(id)!.report!.blocker, 'captcha');
  store.patchApplication(id, { report: null });
  assert.equal(store.getApplication(id)!.report, null);
});

test('listJobs filters by stage and text', () => {
  const a = add({ title: 'Zebra Wrangler', company: 'ZooCo', location: 'Mars' }, 'matched');
  const b = add({ title: 'Other', company: 'Quux', location: 'Venus' }, 'dismissed');
  const ids = (f: Parameters<typeof store.listJobs>[0]) => store.listJobs(f).map((j) => j.id);
  assert.deepEqual(ids({ stages: ['matched'], q: 'zebra' }), [a]);
  assert.deepEqual(ids({ q: 'zooco' }), [a]);
  assert.deepEqual(ids({ q: 'venus' }), [b]);
  assert.deepEqual(ids({ stages: ['dismissed'], q: 'zebra' }), []);
  assert.ok(ids({ stages: ['matched', 'dismissed'] }).includes(a));
  assert.ok(ids({ stages: ['matched', 'dismissed'] }).includes(b));
  assert.ok(!('description' in store.listJobs({})[0]!));
});

test('listJobs q treats LIKE wildcards literally', () => {
  add({ title: 'Plain Title' });
  assert.deepEqual(store.listJobs({ q: '%' }).filter((j) => j.title === 'Plain Title'), []);
});

test('recoverInterrupted resets preparing and applying jobs', () => {
  const prep = add({}, 'preparing');
  const app = add({}, 'applying');
  const keep = add({}, 'ready');
  const run = store.startRun('discover', 'x');
  store.recoverInterrupted();
  assert.equal(store.getJob(prep)!.stage, 'matched');
  assert.equal(store.getJob(app)!.stage, 'needs_manual');
  assert.equal(store.getApplication(app)!.manualReason, 'agent_error');
  assert.ok(store.jobEvents(app).length > 0);
  assert.equal(store.getJob(keep)!.stage, 'ready');
  assert.equal(store.runningRuns().some((r) => r.id === run), false);
});

test('settings merge defaults with saved partial values', () => {
  assert.deepEqual(store.getSettings(), store.DEFAULT_SETTINGS);
  store.kvSet('settings', { minFitScore: 55, sources: { hn: false } });
  const s = store.getSettings();
  assert.equal(s.minFitScore, 55);
  assert.equal(s.model, store.DEFAULT_SETTINGS.model);
  assert.deepEqual(s.sources, { ...store.DEFAULT_SETTINGS.sources, hn: false });
});

test('preferences and answers merge or default', () => {
  assert.deepEqual(store.getPreferences(), store.DEFAULT_PREFERENCES);
  assert.deepEqual(store.getAnswers(), store.DEFAULT_ANSWERS);
  store.kvSet('preferences', { basedIn: 'Oslo' });
  const p = store.getPreferences();
  assert.equal(p.basedIn, 'Oslo');
  assert.deepEqual(p.excludeKeywords, store.DEFAULT_PREFERENCES.excludeKeywords);
});
