import './setup.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { preflight } from '../src/server/agents/applier.ts';
import { nextOutcome } from '../src/server/agents/tracker.ts';
import { breakdown, fitBand, tune } from '../src/server/agents/analyst.ts';
import type { AppliedRow } from '../src/server/agents/analyst.ts';
import type { Outcome } from '../src/shared/types.ts';

const reason = (url: string) => {
  const v = preflight(url);
  return v.ok ? 'ok' : v.reason;
};

test('preflight restricted hosts and subdomains', () => {
  for (const url of [
    'https://linkedin.com/jobs/1',
    'https://www.linkedin.com/jobs/view/1',
    'https://uk.indeed.com/viewjob',
    'https://www.glassdoor.com/job/1',
    'https://wellfound.com/jobs/1',
    'https://WWW.LINKEDIN.COM/jobs/1',
  ]) {
    assert.equal(reason(url), 'site_terms', url);
  }
});

test('preflight account-required hosts', () => {
  for (const url of ['https://acme.wd5.myworkdayjobs.com/en-US/careers/job/1', 'https://careers-acme.icims.com/jobs/1', 'https://acme.taleo.net/x', 'https://jobs.oraclecloud.com/x']) {
    assert.equal(reason(url), 'account_required', url);
  }
});

test('preflight email-based and unusable links', () => {
  assert.equal(reason('https://news.ycombinator.com/item?id=1'), 'email_application');
  assert.equal(reason('mailto:jobs@acme.com'), 'email_application');
  assert.equal(reason('not a url'), 'other');
  assert.equal(reason(''), 'other');
  assert.equal(reason('ftp://acme.com/job'), 'other');
  assert.equal(reason('javascript:alert(1)'), 'other');
});

test('preflight passes ordinary ATS urls and look-alike hosts', () => {
  for (const url of [
    'https://job-boards.greenhouse.io/acme/jobs/1',
    'https://jobs.lever.co/acme/1',
    'https://jobs.ashbyhq.com/acme/1',
    'http://acme.com/careers',
    'https://notlinkedin.com/jobs',
    'https://linkedin.com.evil.example/jobs',
    'https://myworkdayjobs.com.example.org/x',
  ]) {
    assert.equal(reason(url), 'ok', url);
  }
});

const state = (outcome: Outcome, outcomeAt: string | null, furthestOutcome: Outcome) => ({ outcome, outcomeAt, furthestOutcome });

test('nextOutcome moves from none on first mail', () => {
  assert.deepEqual(nextOutcome(state('none', null, 'none'), 'confirmation', '2026-01-02'), state('acknowledged', '2026-01-02', 'acknowledged'));
  assert.deepEqual(nextOutcome(state('none', null, 'none'), 'rejection', '2026-01-02'), state('rejected', '2026-01-02', 'none'));
});

test('nextOutcome confirmation never downgrades a later status', () => {
  const cur = state('interview', '2026-01-02', 'interview');
  assert.deepEqual(nextOutcome(cur, 'confirmation', '2026-01-05'), cur);
  const rej = state('rejected', '2026-01-02', 'none');
  assert.equal(nextOutcome(rej, 'confirmation', '2026-01-05').outcome, 'rejected');
});

test('nextOutcome older mail does not override but raises furthest', () => {
  const cur = state('rejected', '2026-01-10', 'acknowledged');
  assert.deepEqual(nextOutcome(cur, 'interview', '2026-01-05'), state('rejected', '2026-01-10', 'interview'));
  assert.deepEqual(nextOutcome(cur, 'confirmation', '2026-01-05'), cur);
});

test('nextOutcome rejection after interview keeps furthest at interview', () => {
  const out = nextOutcome(state('interview', '2026-01-02', 'interview'), 'rejection', '2026-01-09');
  assert.deepEqual(out, state('rejected', '2026-01-09', 'interview'));
});

test('nextOutcome later progress replaces earlier status', () => {
  const out = nextOutcome(state('acknowledged', '2026-01-01', 'acknowledged'), 'offer', '2026-02-01');
  assert.deepEqual(out, state('offer', '2026-02-01', 'offer'));
});

test('nextOutcome ignores unrelated and follow_up', () => {
  const cur = state('assessment', '2026-01-02', 'assessment');
  assert.equal(nextOutcome(cur, 'unrelated', '2026-03-01'), cur);
  assert.equal(nextOutcome(cur, 'follow_up', '2026-03-01'), cur);
});

test('fitBand boundaries', () => {
  assert.equal(fitBand(null), 'Not scored');
  assert.equal(fitBand(90), '90+');
  assert.equal(fitBand(100), '90+');
  assert.equal(fitBand(89), '80–89');
  assert.equal(fitBand(80), '80–89');
  assert.equal(fitBand(79), '70–79');
  assert.equal(fitBand(70), '70–79');
  assert.equal(fitBand(69), 'Below 70');
  assert.equal(fitBand(0), 'Below 70');
});

test('breakdown counts and sorts', () => {
  const row = (source: string, outcome: Outcome, furthestOutcome: Outcome = outcome): AppliedRow => ({ source, fitScore: 80, roleFamily: null, outcome, furthestOutcome });
  const rows = [
    row('b', 'none'),
    row('a', 'rejected', 'interview'),
    row('a', 'acknowledged'),
    row('a', 'offer'),
    row('c', 'rejected'),
  ];
  assert.deepEqual(breakdown(rows, (r) => r.source), [
    { label: 'a', applied: 3, responded: 3, advanced: 2, rejected: 1 },
    { label: 'b', applied: 1, responded: 0, advanced: 0, rejected: 0 },
    { label: 'c', applied: 1, responded: 1, advanced: 0, rejected: 1 },
  ]);
  assert.deepEqual(breakdown([], (r) => r.source), []);
});

test('tune limits step and bounds', () => {
  const o = { min: 50, max: 95, step: 5 };
  assert.equal(tune(70, 90, o), 75);
  assert.equal(tune(70, 40, o), 65);
  assert.equal(tune(70, 72, o), 72);
  assert.equal(tune(52, 10, o), 50);
  assert.equal(tune(93, 99, o), 95);
  assert.equal(tune(70, 72.6, o), 73);
});

test('tune raiseOnly never lowers', () => {
  const o = { min: 50, max: 95, step: 5, raiseOnly: true };
  assert.equal(tune(70, 60, o), 70);
  assert.equal(tune(70, 80, o), 75);
});

test('tune treats 0, NaN and negatives as no change', () => {
  const o = { min: 50, max: 95, step: 5 };
  assert.equal(tune(70, 0, o), 70);
  assert.equal(tune(70, Number.NaN, o), 70);
  assert.equal(tune(70, Number.POSITIVE_INFINITY, o), 70);
  assert.equal(tune(70, -3, o), 70);
});

test('tune clamps a current value outside bounds', () => {
  assert.equal(tune(40, 45, { min: 50, max: 95, step: 5 }), 50);
});
