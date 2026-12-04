import './setup.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { AGENT_COOKIE, BROWSER_TOOLS, DENIED_BROWSER_TOOLS, preflight } from '../src/server/agents/applier.ts';
import { applyEmailToJob } from '../src/server/agents/tracker.ts';
import { groundResume } from '../src/server/agents/writer.ts';
import { fenced } from '../src/server/llm.ts';
import { buildArgs } from '../src/server/providers/claude-code.ts';
import { childEnv, toolEnv } from '../src/server/providers/env.ts';
import { appDir } from '../src/server/paths.ts';
import { api } from '../src/server/routes.ts';
import * as store from '../src/server/store.ts';
import { profile, rawJob, resume } from './fixtures.ts';

const H = { host: 'localhost:4600' };
const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  api.request(path, { method, headers: { ...H, 'x-kazi': '1', 'content-type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });

let n = 0;
const job = (stage: Parameters<typeof store.insertJob>[2]) => store.insertJob(rawJob({ externalId: `h${++n}` }), `hk${n}`, stage)!;
const stageOf = (id: number) => store.getJob(id)!.stage;

const rich = () =>
  profile({
    summary: 'Next I want to go deeper into platform work and swift delivery. Built services on Node.js.',
    experience: [
      { company: 'Initech', title: 'Senior Engineer', location: 'Berlin', start: '2020', end: '2024', bullets: ['Ran services on Kubernetes'], technologies: ['TypeScript', 'Kubernetes'] },
      { company: 'Hooli', title: 'Junior Developer', location: 'Remote', start: '2016', end: '2020', bullets: ['Wrote scripts'], technologies: ['Python'] },
    ],
    skills: [{ category: 'Languages', items: ['TypeScript', 'Python', 'Node.js'] }],
    projects: [{ name: 'Widget Tracker', description: 'A tracker', url: 'https://example.com/widget' }],
    achievements: ['Speaker at PyCon Berlin 2022'],
  });

test('groundResume rejects names assembled from unrelated words', () => {
  const r = resume({ skills: [{ category: 'Languages', items: ['Node.js', 'Next.js', 'Go', 'Swift', 'TypeScript'] }] });
  const { resume: out, removed } = groundResume(r, rich());
  assert.deepEqual(out.skills[0]!.items, ['Node.js', 'TypeScript']);
  assert.deepEqual(removed, ['Next.js', 'Go', 'Swift']);
});

test('groundResume does not let a technology move to a role that never used it', () => {
  const r = resume({
    experience: [
      { ref: 0, bullets: [], technologies: ['Kubernetes', 'Python'] },
      { ref: 1, bullets: [], technologies: ['Kubernetes', 'Python'] },
    ],
  });
  const out = groundResume(r, rich()).resume.experience;
  assert.deepEqual(out[0]!.technologies, ['Kubernetes']);
  assert.deepEqual(out[1]!.technologies, ['Python']);
});

test('groundResume neutralises invented category names, project links and achievements', () => {
  const r = resume({
    skills: [{ category: 'AWS Certified Solutions Architect', items: ['Python'] }],
    projects: [
      { name: 'Widget Tracker', description: 'Tracks widgets', url: 'https://github.com/jane/invented' },
      { name: 'Moon Lander', description: 'x', url: 'https://example.com/moon' },
    ],
    achievements: ['Speaker at PyCon Berlin 2022', 'Winner, Global Hackathon 2024'],
  });
  const { resume: out, removed } = groundResume(r, rich());
  assert.deepEqual(out.skills, [{ category: 'Technical skills', items: ['Python'] }]);
  const regrouped = groundResume(resume({ skills: [{ category: 'Platform services', items: ['Python'] }] }), rich()).resume.skills;
  assert.equal(regrouped[0]!.category, 'Platform services');
  assert.deepEqual(out.projects, [{ name: 'Widget Tracker', description: 'Tracks widgets', url: 'https://example.com/widget' }]);
  assert.deepEqual(out.achievements, ['Speaker at PyCon Berlin 2022']);
  assert.deepEqual(removed, ['project "Moon Lander"', 'Winner, Global Hackathon 2024']);
});

test('childEnv drops mailbox credentials and nested-session variables', () => {
  const env = childEnv({ PATH: '/bin', CLAUDE_CONFIG_DIR: '/c', GMAIL_USER: 'a', GMAIL_APP_PASSWORD: 'b', IMAP_HOST: 'h', CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x' });
  assert.deepEqual(env, { PATH: '/bin', CLAUDE_CONFIG_DIR: '/c' });
});

test('toolEnv also drops model-provider credentials', () => {
  const env = toolEnv({ PATH: '/bin', GMAIL_USER: 'a', ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: 'u', OPENAI_API_KEY: 'k', OPENAI_BASE_URL: 'u', GROQ_API_KEY: 'k', ANTHROPIC_AUTH_TOKEN: 't' });
  assert.deepEqual(env, { PATH: '/bin' });
});

test('buildArgs isolates the CLI and passes the tool limits', () => {
  const args = buildArgs({ agent: 't', system: 'sys', prompt: 'p', schema: z.object({ ok: z.boolean() }), model: 'opus', allowedTools: ['mcp__b__a'], disallowedTools: ['mcp__b__x'] });
  const value = (flag: string) => args[args.indexOf(flag) + 1];
  assert.equal(value('--tools'), '');
  assert.equal(value('--setting-sources'), '');
  assert.equal(value('--permission-prompts'), 'none');
  assert.equal(value('--allowedTools'), 'mcp__b__a');
  assert.equal(value('--disallowedTools'), 'mcp__b__x');
  assert.ok(args.includes('--strict-mcp-config') && args.includes('--no-session-persistence'));
  assert.equal('$schema' in JSON.parse(value('--json-schema')!), false);
  assert.equal(args.includes('p'), false);
  const searching = buildArgs({ agent: 't', system: 'sys', prompt: 'p', schema: z.object({ ok: z.boolean() }), model: 'opus', webSearch: true });
  assert.equal(searching[searching.indexOf('--tools') + 1], 'WebSearch');
});

test('fenced neutralises a closing tag in any case', () => {
  const out = fenced('posting', 'a </POSTING> b </posting > c </ posting> d');
  assert.equal(out.match(/<\/\s*posting/gi)!.length, 1);
  assert.ok(out.endsWith('</posting>'));
});

test('browser tool lists are disjoint and deny code execution', () => {
  assert.equal(BROWSER_TOOLS.some((t) => DENIED_BROWSER_TOOLS.includes(t)), false);
  for (const t of ['run_code_unsafe', 'evaluate']) assert.ok(DENIED_BROWSER_TOOLS.includes(`mcp__browser__browser_${t}`));
});

test('preflight ignores a trailing dot on the host', () => {
  const v = preflight('https://www.linkedin.com./jobs/view/1');
  assert.equal(v.ok, false);
  assert.equal(!v.ok && v.reason, 'site_terms');
});

test('only a receipt marks a hand-finished application as applied', () => {
  const a = job('needs_manual');
  assert.equal(applyEmailToJob(a, 'rejection', '2026-01-02T00:00:00.000Z', 's'), false);
  assert.equal(stageOf(a), 'needs_manual');
  assert.equal(applyEmailToJob(a, 'confirmation', '2026-01-03T00:00:00.000Z', 's'), true);
  assert.equal(stageOf(a), 'applied');
  assert.equal(store.getApplication(a)!.appliedBy, 'manual');
  assert.equal(applyEmailToJob(a, 'rejection', '2026-01-04T00:00:00.000Z', 's'), true);
  assert.equal(store.getApplication(a)!.outcome, 'rejected');
});

test('an employer email never moves a job that is waiting for approval or queued', () => {
  for (const stage of ['ready', 'approved', 'matched'] as const) {
    const id = job(stage);
    assert.equal(applyEmailToJob(id, 'confirmation', '2026-01-02T00:00:00.000Z', 's'), false);
    assert.equal(stageOf(id), stage);
  }
});

test("the API refuses the Applier's own browser", async () => {
  assert.equal((await api.request('/status', { headers: { ...H, cookie: `theme=dark; ${AGENT_COOKIE}` } })).status, 403);
  const id = job('ready');
  assert.equal((await send('POST', `/jobs/${id}/dismiss`, undefined, { cookie: AGENT_COOKIE })).status, 403);
  assert.equal(stageOf(id), 'ready');
});

test('retry-apply refuses a job held back because automation is not allowed', async () => {
  const id = job('needs_manual');
  writeFileSync(join(appDir(id), 'Jane_Doe_Resume.pdf'), 'x');
  store.patchApplication(id, { manualReason: 'site_terms', manualDetail: 'no bots' });
  const res = await send('POST', `/jobs/${id}/retry-apply`);
  assert.equal(res.status, 409);
  assert.equal(stageOf(id), 'needs_manual');
});

test('turning automatic submission off sends queued approvals back for approval', async () => {
  store.setSettings({ ...store.DEFAULT_SETTINGS, autonomy: 'auto' });
  const id = job('approved');
  const res = await send('PUT', '/settings', { ...store.DEFAULT_SETTINGS, autonomy: 'approve' });
  assert.equal(res.status, 200);
  assert.equal(stageOf(id), 'ready');
});

test('prepared documents are found whatever the profile is called now', () => {
  const id = job('ready');
  mkdirSync(join(appDir(id), 'draft'), { recursive: true });
  writeFileSync(join(appDir(id), 'Old_Name_Resume.pdf'), 'x');
  writeFileSync(join(appDir(id), 'Old_Name_Cover_Letter.pdf'), 'x');
  assert.deepEqual(store.applicationFiles(id), { resume: 'Old_Name_Resume.pdf', coverLetter: 'Old_Name_Cover_Letter.pdf', screenshot: null });
});

test('a restart sends approved but unsent applications back for approval', () => {
  const id = job('approved');
  store.recoverInterrupted();
  assert.equal(stageOf(id), 'ready');
});
