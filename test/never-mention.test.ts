import './setup.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { withoutExcluded } from '../src/server/profile.ts';
import { api } from '../src/server/routes.ts';
import * as store from '../src/server/store.ts';
import { mentions, withoutSentencesMentioning } from '../src/server/text.ts';
import { profile, rawJob } from './fixtures.ts';

const NAMES = ['AX Chat', 'Deltawork', 'Beyond The Ridge'];

test('mentions finds a name however it is spaced or punctuated', () => {
  for (const text of ['At AX Chat I built', 'axchat', 'AX-Chat app', 'the AXChat team', 'A.X. Chat']) {
    assert.deepEqual(mentions(text, ['AX Chat']), ['AX Chat'], text);
    assert.deepEqual(mentions(text, ['axchat']), ['axchat'], text);
  }
  assert.deepEqual(mentions('Worked at Deltawork.co and Beyond The Ridge Technologies', NAMES), ['Deltawork', 'Beyond The Ridge']);
});

test('mentions respects word boundaries and ignores empty names', () => {
  for (const text of ['we relax chatbots', 'relax chat flows', 'AX chatter', 'deltaworks', 'beyond the ridges']) {
    assert.deepEqual(mentions(text, NAMES), [], text);
  }
  assert.deepEqual(mentions('anything', ['', ' - ']), []);
});

test('withoutSentencesMentioning drops only the sentences that name one', () => {
  const text = 'I built Radius from scratch. At AX Chat I added rich push. I lead a team of four!';
  assert.equal(withoutSentencesMentioning(text, NAMES), 'I built Radius from scratch. I lead a team of four!');
  assert.equal(withoutSentencesMentioning(text, []), text);
  assert.equal(withoutSentencesMentioning('Nothing here.', NAMES), 'Nothing here.');
});

const withExcluded = () =>
  profile({
    summary: 'Builds mobile apps. Shipped an education app at AX Chat. Mentors juniors.',
    experience: [
      { company: 'Initech', title: 'Senior Engineer', location: '', start: '2020', end: '2024', bullets: ['Did stuff', 'Borrowed a pattern from Deltawork'], technologies: [] },
      { company: 'AX Chat', title: 'Engineer', location: '', start: '2019', end: '2020', bullets: ['Built things'], technologies: [] },
      { company: 'Deltawork.co', title: 'Developer', location: '', start: '2018', end: '2019', bullets: ['Built things'], technologies: [] },
    ],
    projects: [
      { name: 'Widget Tracker', description: 'A tracker', url: '' },
      { name: 'AX Chat App', description: 'Education app', url: '' },
      { name: 'TutorsHQ', description: 'Tutoring app (Beyond The Ridge Technologies)', url: '' },
    ],
    achievements: ['Spoke at a meetup', 'Deltawork app reached 10k users'],
  });

test('withoutExcluded removes the roles, projects and other mentions', () => {
  const out = withoutExcluded(withExcluded(), NAMES);
  assert.deepEqual(out.experience.map((e) => e.company), ['Initech']);
  assert.deepEqual(out.experience[0]!.bullets, ['Did stuff']);
  assert.deepEqual(out.projects.map((p) => p.name), ['Widget Tracker']);
  assert.deepEqual(out.achievements, ['Spoke at a meetup']);
  assert.equal(out.summary, 'Builds mobile apps. Mentors juniors.');
  assert.deepEqual(withoutExcluded(withExcluded(), []), withExcluded());
});

test('saving the list cleans the profile and sends affected applications back', async () => {
  store.setProfile(withExcluded());
  const affected = store.insertJob(rawJob({ externalId: 'n1' }), 'nk1', 'ready')!;
  const untouched = store.insertJob(rawJob({ externalId: 'n2' }), 'nk2', 'ready')!;
  const tailored = (ref: number) => ({ headline: 'h', summary: 's', experience: [{ ref, bullets: ['b'], technologies: [] }], skills: [], projects: [], achievements: [] });
  store.patchApplication(affected, { resume: tailored(1), coverLetter: 'Dear team, I am an engineer.' });
  store.patchApplication(untouched, { resume: tailored(0), coverLetter: 'Dear team, I am an engineer.' });

  const res = await api.request('/preferences', {
    method: 'PUT',
    headers: { host: 'localhost:4600', 'x-kazi': '1', 'content-type': 'application/json' },
    body: JSON.stringify({ ...store.DEFAULT_PREFERENCES, neverMention: NAMES }),
  });
  assert.equal(res.status, 200);
  assert.deepEqual(store.getProfile()!.experience.map((e) => e.company), ['Initech']);
  assert.equal(store.getJob(affected)!.stage, 'matched');
  assert.match(store.getJob(affected)!.lastError ?? '', /AX Chat/);
  assert.equal(store.getJob(untouched)!.stage, 'ready');
  assert.deepEqual(store.getPreferences().neverMention, NAMES);
});
