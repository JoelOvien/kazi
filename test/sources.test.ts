import './setup.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { detectAts, parseHnPosting, prefilter } from '../src/server/sources.ts';
import { prefs, rawJob } from './fixtures.ts';

const NOW = Date.parse('2026-06-30T00:00:00Z');
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();

test('prefilter rejects incomplete postings', () => {
  for (const over of [{ title: ' ' }, { company: '' }, { url: '' }]) {
    assert.deepEqual(prefilter(rawJob(over), prefs(), 30, NOW), { ok: false, reason: 'incomplete posting' });
  }
});

test('prefilter rejects excluded title keywords by whole word', () => {
  const p = prefs({ excludeKeywords: ['intern'] });
  const v = prefilter(rawJob({ title: 'Software Intern' }), p, 30, NOW);
  assert.deepEqual(v, { ok: false, reason: 'title contains "intern"' });
  assert.equal(prefilter(rawJob({ title: 'International Engineer' }), p, 30, NOW).ok, true);
});

test('prefilter rejects excluded companies case-insensitively', () => {
  const p = prefs({ excludeCompanies: ['  ACME '] });
  assert.deepEqual(prefilter(rawJob({ company: 'acme' }), p, 30, NOW), { ok: false, reason: 'excluded company' });
  assert.equal(prefilter(rawJob({ company: 'Acme Corp' }), p, 30, NOW).ok, true);
});

test('prefilter remoteOnly', () => {
  const p = prefs({ remoteOnly: true });
  assert.deepEqual(prefilter(rawJob({ remote: false }), p, 30, NOW), { ok: false, reason: 'not remote' });
  assert.equal(prefilter(rawJob({ remote: null }), p, 30, NOW).ok, true);
  assert.equal(prefilter(rawJob({ remote: true }), p, 30, NOW).ok, true);
  assert.equal(prefilter(rawJob({ remote: false }), prefs({ remoteOnly: false }), 30, NOW).ok, true);
});

test('prefilter age cutoff uses nowMs', () => {
  assert.deepEqual(prefilter(rawJob({ postedAt: daysAgo(31) }), prefs(), 30, NOW), { ok: false, reason: 'too old' });
  assert.equal(prefilter(rawJob({ postedAt: daysAgo(29) }), prefs(), 30, NOW).ok, true);
  assert.equal(prefilter(rawJob({ postedAt: daysAgo(400) }), prefs(), 0, NOW).ok, true);
  assert.equal(prefilter(rawJob({ postedAt: null }), prefs(), 30, NOW).ok, true);
});

test('prefilter keyword in title passes', () => {
  const p = prefs({ keywords: ['python', 'rust'] });
  assert.equal(prefilter(rawJob({ title: 'Python Developer', description: 'nothing' }), p, 30, NOW).ok, true);
});

test('prefilter needs the first keyword plus another in the body when the title lacks them', () => {
  const p = prefs({ keywords: ['python', 'rust', 'go'] });
  const one = rawJob({ title: 'Engineer', description: 'python python python' });
  assert.deepEqual(prefilter(one, p, 30, NOW), { ok: false, reason: 'no keyword match' });
  const two = rawJob({ title: 'Engineer', description: 'python and rust' });
  assert.equal(prefilter(two, p, 30, NOW).ok, true);
  const withoutFirst = rawJob({ title: 'Engineer', description: 'rust and go' });
  assert.deepEqual(prefilter(withoutFirst, p, 30, NOW), { ok: false, reason: 'no keyword match' });
  assert.equal(prefilter(rawJob({ title: 'Engineer', description: 'google' }), p, 30, NOW).ok, false);
});

test('prefilter with a single keyword accepts one body mention', () => {
  const p = prefs({ keywords: ['python'] });
  assert.equal(prefilter(rawJob({ title: 'Engineer', description: 'we like python' }), p, 30, NOW).ok, true);
});

test('prefilter empty or blank keyword list passes', () => {
  assert.equal(prefilter(rawJob(), prefs({ keywords: [] }), 30, NOW).ok, true);
  assert.equal(prefilter(rawJob(), prefs({ keywords: ['  '] }), 30, NOW).ok, true);
});

test('detectAts greenhouse', () => {
  const gh = { ats: 'greenhouse', slug: 'acme' };
  assert.deepEqual(detectAts('https://boards.greenhouse.io/acme'), gh);
  assert.deepEqual(detectAts('https://job-boards.greenhouse.io/acme/jobs/123'), gh);
  assert.deepEqual(detectAts('https://boards.greenhouse.io/embed/job_board?for=acme'), gh);
  assert.deepEqual(detectAts('https://boards-api.greenhouse.io/v1/boards/acme/jobs'), gh);
  assert.equal(detectAts('https://boards.greenhouse.io/embed/job_board'), null);
});

test('detectAts lever and ashby', () => {
  assert.deepEqual(detectAts('https://jobs.lever.co/acme/abc-123'), { ats: 'lever', slug: 'acme' });
  assert.deepEqual(detectAts('https://jobs.eu.lever.co/acme'), { ats: 'lever', slug: 'acme' });
  assert.deepEqual(detectAts('  https://jobs.ashbyhq.com/acme/uuid  '), { ats: 'ashby', slug: 'acme' });
  assert.deepEqual(detectAts('https://jobs.ashbyhq.com/Acme%20Co'), { ats: 'ashby', slug: 'Acme Co' });
});

test('detectAts returns null for unrelated or garbage input', () => {
  for (const input of ['https://example.com/acme', 'not a url', '', 'https://jobs.lever.co/', 'https://jobs.ashbyhq.com', 'https://evilgreenhouse.io/acme']) {
    assert.equal(detectAts(input), null, input);
  }
});

test('parseHnPosting extracts company, role and location', () => {
  const r = parseHnPosting('Acme | Senior Backend Engineer | Remote (US) | $150k\nWe build stuff', []);
  assert.deepEqual(r, { company: 'Acme', title: 'Senior Backend Engineer', location: 'Remote (US)' });
});

test('parseHnPosting prefers a keyword-matching part', () => {
  const r = parseHnPosting('Acme | Designer | Python Developer | Onsite', ['python']);
  assert.equal(r.title, 'Python Developer');
  assert.equal(r.location, 'Onsite');
});

test('parseHnPosting fallbacks', () => {
  assert.deepEqual(parseHnPosting('', []), { company: 'Unknown company', title: 'See posting', location: '' });
  assert.equal(parseHnPosting('Acme | Something vague', []).title, 'Something vague');
  assert.equal(parseHnPosting('\n\nAcme | Engineer', []).company, 'Acme');
  assert.equal(parseHnPosting('x'.repeat(200), []).company.length, 80);
});
