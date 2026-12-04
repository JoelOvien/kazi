import './setup.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { composeExperience, coverLetterHtml, resumeHtml, resumeText } from '../src/server/render.ts';
import { profile, resume } from './fixtures.ts';

test('composeExperience takes facts from the profile and bullets from the resume', () => {
  const r = resume({
    experience: [
      { ref: 1, bullets: ['Tailored bullet'], technologies: ['Rust'] },
      { ref: 9, bullets: ['bad'], technologies: [] },
      { ref: -1, bullets: ['bad'], technologies: [] },
    ],
  });
  const out = composeExperience(profile(), r);
  assert.equal(out.length, 1);
  assert.equal(out[0]!.company, 'Hooli');
  assert.equal(out[0]!.title, 'Engineer');
  assert.equal(out[0]!.start, '2017');
  assert.equal(out[0]!.end, '2020');
  assert.deepEqual(out[0]!.bullets, ['Tailored bullet']);
  assert.deepEqual(out[0]!.technologies, ['Rust']);
});

test('composeExperience ignores employer fields the resume tries to inject', () => {
  const r = resume({ experience: [{ ref: 0, bullets: [], technologies: [], company: 'Google', title: 'CEO' } as any] });
  const out = composeExperience(profile(), r);
  assert.equal(out[0]!.company, 'Initech');
  assert.equal(out[0]!.title, 'Senior Engineer');
});

const evil = '<script>alert("x")</script> & co';
const escaped = '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; co';

test('resumeHtml escapes user text', () => {
  const p = profile({ name: evil, summary: evil, links: [{ label: 'l', url: 'x.com/"><i>' }] });
  const r = resume({
    headline: evil,
    summary: evil,
    experience: [{ ref: 0, bullets: [evil], technologies: [evil] }],
    skills: [{ category: evil, items: [evil] }],
    projects: [{ name: evil, description: evil, url: evil }],
    achievements: [evil],
  });
  const html = resumeHtml(p, r, 'A4');
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('"><i>'));
  assert.ok(html.includes(escaped));
  assert.ok(html.includes('size: A4'));
});

test('resumeHtml escapes profile-sourced fields', () => {
  const p = profile({ experience: [{ ...profile().experience[0]!, company: evil, title: evil, location: evil }], education: [{ school: evil, degree: evil, location: evil, start: '', end: '' }] });
  const html = resumeHtml(p, resume({ experience: [{ ref: 0, bullets: [], technologies: [] }] }), 'Letter');
  assert.ok(!html.includes('<script>'));
});

test('coverLetterHtml escapes text and splits paragraphs', () => {
  const html = coverLetterHtml(profile({ name: evil }), `Dear <b>X</b>,\nline two\n\nSecond ${evil}`, 'A4', new Date('2026-03-05T12:00:00Z'));
  assert.ok(!html.includes('<script>'));
  assert.ok(!html.includes('<b>X'));
  assert.ok(html.includes('Dear &lt;b&gt;X&lt;/b&gt;,<br>line two'));
  assert.equal(html.match(/<p>/g)!.length, 2);
  assert.ok(html.includes('5 March 2026'));
});

const phone = '+234 800 555 0199';
const digitsOnly = (text: string) => text.replace(/\D/g, '');

test('generated resumes never contain the phone number', () => {
  const p = profile({ phone });
  const r = resume({
    summary: 'Reach me on 0800 555 0199.',
    experience: [{ ref: 0, bullets: ['Phone: +2348005550199'], technologies: [] }],
    achievements: ['Call (0800) 555-0199'],
  });
  for (const out of [resumeHtml(p, r, 'A4'), resumeText(p, r)]) {
    assert.ok(!digitsOnly(out).includes('8005550199'));
    assert.ok(out.includes('jane@example.com'));
  }
});

test('cover letters keep the phone number in the header', () => {
  assert.ok(coverLetterHtml(profile({ phone }), 'Dear team', 'A4').includes(phone));
});
