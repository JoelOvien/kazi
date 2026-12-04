import './setup.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeFit } from '../src/server/agents/scout.ts';
import { groundResume, reviewPassed, shouldAutoApprove } from '../src/server/agents/writer.ts';
import type { Fit } from '../src/shared/types.ts';
import { profile, resume } from './fixtures.ts';

const fit = (over: Partial<Fit> = {}): Fit => ({
  score: 80,
  locationEligible: 'yes',
  roleFamily: 'backend',
  seniority: 'senior',
  strengths: [],
  gaps: [],
  dealbreakers: [],
  summary: '',
  ...over,
});

test('normalizeFit clamps and rounds', () => {
  assert.equal(normalizeFit(fit({ score: 150 })).score, 100);
  assert.equal(normalizeFit(fit({ score: -5 })).score, 0);
  assert.equal(normalizeFit(fit({ score: 72.6 })).score, 73);
  assert.equal(normalizeFit(fit({ score: 72.4 })).score, 72);
});

test('normalizeFit caps at 30 on a dealbreaker or ineligible location', () => {
  assert.equal(normalizeFit(fit({ score: 95, dealbreakers: ['needs clearance'] })).score, 30);
  assert.equal(normalizeFit(fit({ score: 95, locationEligible: 'no' })).score, 30);
  assert.equal(normalizeFit(fit({ score: 20, locationEligible: 'no' })).score, 20);
  assert.equal(normalizeFit(fit({ score: 95, locationEligible: 'unclear' })).score, 95);
});

test('normalizeFit preserves other fields', () => {
  const f = fit({ summary: 's', gaps: ['g'] });
  const out = normalizeFit(f);
  assert.equal(out.summary, 's');
  assert.deepEqual(out.gaps, ['g']);
});

test('groundResume drops bad, non-integer and duplicate experience refs', () => {
  const r = resume({
    experience: [
      { ref: 0, bullets: ['a'], technologies: [] },
      { ref: 0, bullets: ['dup'], technologies: [] },
      { ref: 5, bullets: [], technologies: [] },
      { ref: -1, bullets: [], technologies: [] },
      { ref: 1.5, bullets: [], technologies: [] },
      { ref: Number.NaN, bullets: [], technologies: [] },
      { ref: 1, bullets: ['b'], technologies: [] },
    ],
  });
  const out = groundResume(r, profile()).resume.experience;
  assert.deepEqual(out.map((e) => e.ref), [0, 1]);
  assert.deepEqual(out[0]!.bullets, ['a']);
});

test('groundResume removes ungrounded technologies, skills and projects and reports them', () => {
  const r = resume({
    experience: [{ ref: 0, bullets: [], technologies: ['TypeScript', 'Kubernetes'] }],
    skills: [
      { category: 'Languages', items: ['Python', 'Haskell'] },
      { category: 'Cloud', items: ['Terraform'] },
    ],
    projects: [
      { name: 'Widget Tracker', description: '', url: '' },
      { name: 'Secret Rocket', description: '', url: '' },
    ],
  });
  const { resume: out, removed } = groundResume(r, profile());
  assert.deepEqual(out.experience[0]!.technologies, ['TypeScript']);
  assert.deepEqual(out.skills, [{ category: 'Languages', items: ['Python'] }]);
  assert.deepEqual(out.projects.map((p) => p.name), ['Widget Tracker']);
  assert.deepEqual(removed.sort(), ['Haskell', 'Kubernetes (not named for Initech)', 'Terraform', 'project "Secret Rocket"']);
});

test('groundResume keeps single terms with plural tolerance and multi-word items only as phrases', () => {
  const p = profile({ summary: 'Worked with APIs and microservices, wrote API tests' });
  const r = resume({ skills: [{ category: 'Languages', items: ['API', 'microservice', 'API tests', 'API gateway', 'microservices tests'] }] });
  const { resume: out, removed } = groundResume(r, p);
  assert.deepEqual(out.skills[0]!.items, ['API', 'microservice', 'API tests']);
  assert.deepEqual(removed, ['API gateway', 'microservices tests']);
});

test('groundResume counts otherSources text', () => {
  const r = resume({ skills: [{ category: 'x', items: ['Kubernetes'] }] });
  assert.equal(groundResume(r, profile()).resume.skills.length, 0);
  assert.equal(groundResume(r, profile(), ['I deployed Kubernetes clusters']).resume.skills.length, 1);
});

test('groundResume handles symbols and empty items', () => {
  const p = profile({ summary: 'C++ and C#' });
  const r = resume({ skills: [{ category: 'x', items: ['C++', 'C#', '', '!!!'] }] });
  const { resume: out, removed } = groundResume(r, p);
  assert.deepEqual(out.skills[0]!.items, ['C++', 'C#']);
  assert.deepEqual(removed, ['', '!!!']);
});

const review = (over = {}) => ({ score: 90, unsupportedClaims: [], issues: [], strengths: [], keywordsCovered: [], keywordsMissing: [], ...over });

test('reviewPassed', () => {
  assert.equal(reviewPassed(review(), 80), true);
  assert.equal(reviewPassed(review({ score: 80 }), 80), true);
  assert.equal(reviewPassed(review({ score: 79 }), 80), false);
  assert.equal(reviewPassed(review({ unsupportedClaims: ['x'] }), 80), false);
  const issue = (severity: 'blocker' | 'major' | 'minor') => ({ severity, where: 'resume' as const, problem: '', fix: '' });
  assert.equal(reviewPassed(review({ issues: [issue('blocker')] }), 80), false);
  assert.equal(reviewPassed(review({ issues: [issue('major'), issue('minor')] }), 80), true);
});

test('shouldAutoApprove', () => {
  const pass = (score: number) => ({ passed: true, score });
  assert.equal(shouldAutoApprove({ autonomy: 'approve', autoSubmitScore: 90 }, pass(100)), false);
  assert.equal(shouldAutoApprove({ autonomy: 'auto', autoSubmitScore: 99 }, pass(50)), true);
  assert.equal(shouldAutoApprove({ autonomy: 'auto', autoSubmitScore: 90 }, { passed: false, score: 100 }), false);
  assert.equal(shouldAutoApprove({ autonomy: 'auto_high_bar', autoSubmitScore: 92 }, pass(92)), true);
  assert.equal(shouldAutoApprove({ autonomy: 'auto_high_bar', autoSubmitScore: 92 }, pass(91)), false);
  assert.equal(shouldAutoApprove({ autonomy: 'auto_high_bar', autoSubmitScore: 92 }, { passed: false, score: 99 }), false);
});
