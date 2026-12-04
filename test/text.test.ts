import './setup.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { clip, dedupeKey, htmlToText, matchesKeyword, withoutPhone } from '../src/server/text.ts';

test('htmlToText strips tags and formats lists and paragraphs', () => {
  assert.equal(htmlToText('<p>Hello</p><ul><li>One</li><li>Two</li></ul>'), 'Hello\n\n- One\n- Two');
});

test('htmlToText decodes entity-escaped (Greenhouse) html', () => {
  const out = htmlToText('&lt;p&gt;We &amp;amp; you&lt;/p&gt;&lt;ul&gt;&lt;li&gt;Go&lt;/li&gt;&lt;/ul&gt;');
  assert.equal(out, 'We & you\n\n- Go');
  assert.ok(!out.includes('<'));
});

test('htmlToText removes script and style content', () => {
  const out = htmlToText('<style>.a{color:red}</style><p>Keep</p><script>alert(1)</script>');
  assert.equal(out, 'Keep');
});

test('htmlToText decodes numeric and named entities', () => {
  assert.equal(htmlToText('<p>&#65;&#x42; &amp; &nbsp;C &mdash; D &#0; &unknown;</p>'), 'AB & C — D &#0; &unknown;');
});

test('htmlToText converts br and collapses blank lines', () => {
  assert.equal(htmlToText('a<br>b<br/><br/><br/><br/>c'), 'a\nb\n\nc');
});

test('dedupeKey ignores case and punctuation', () => {
  assert.equal(dedupeKey('ACME!', 'Senior  Engineer.'), dedupeKey('acme', 'senior engineer'));
});

test('dedupeKey drops company suffixes', () => {
  const k = dedupeKey('Acme', 'Dev');
  for (const name of ['Acme Inc', 'Acme, Inc.', 'Acme LLC', 'Acme Ltd', 'Acme GmbH', 'Acme Corp', 'Acme Co.']) {
    assert.equal(dedupeKey(name, 'Dev'), k, name);
  }
});

test('dedupeKey drops parenthetical title suffixes', () => {
  assert.equal(dedupeKey('Acme', 'Backend Engineer (Remote, EU)'), dedupeKey('Acme', 'Backend Engineer'));
});

test('dedupeKey keeps different titles and companies apart', () => {
  assert.notEqual(dedupeKey('Acme', 'Backend Engineer'), dedupeKey('Acme', 'Frontend Engineer'));
  assert.notEqual(dedupeKey('Acme', 'Dev'), dedupeKey('Acmee', 'Dev'));
});

test('dedupeKey does not strip suffix-like words inside names', () => {
  assert.equal(dedupeKey('Incredible', 'Dev'), 'incredible|dev');
});

test('clip leaves short text alone', () => {
  assert.equal(clip('short', 10), 'short');
  assert.equal(clip('abcdefghij', 10), 'abcdefghij');
});

test('clip keeps head and tail', () => {
  const text = 'H'.repeat(100) + 'M'.repeat(800) + 'T'.repeat(100);
  const out = clip(text, 100);
  assert.ok(out.startsWith('H'.repeat(70)));
  assert.ok(out.endsWith('T'.repeat(30)));
  assert.ok(out.includes('[…]'));
  assert.ok(out.length < 120);
});

test('matchesKeyword respects word boundaries', () => {
  assert.equal(matchesKeyword('We use Go daily', 'go'), true);
  assert.equal(matchesKeyword('Works at Google', 'go'), false);
  assert.equal(matchesKeyword('mongo', 'go'), false);
  assert.equal(matchesKeyword('node.js developer', 'node'), true);
});

test('matchesKeyword handles symbols', () => {
  assert.equal(matchesKeyword('Experience with C++ required', 'c++'), true);
  assert.equal(matchesKeyword('Experience with C required', 'c++'), false);
  assert.equal(matchesKeyword('Own our CI/CD pipelines', 'ci/cd'), true);
  assert.equal(matchesKeyword('ci-cd', 'ci/cd'), false);
  assert.equal(matchesKeyword('Learn .NET', '.net'), true);
});

test('matchesKeyword is case-insensitive and ignores empty keywords', () => {
  assert.equal(matchesKeyword('PYTHON', 'python'), true);
  assert.equal(matchesKeyword('python', 'PyThOn'), true);
  assert.equal(matchesKeyword('anything', '  '), false);
  assert.equal(matchesKeyword('a (b) c', '(b)'), true);
});

test('withoutPhone removes the number in any common format', () => {
  const phone = '+234 800 555 0199';
  for (const written of ['+234 800 555 0199', '+2348005550199', '08005550199', '0800-555-0199', '(0800) 555 0199', '+234 (0) 800 555 0199', '800.555.0199']) {
    assert.equal(withoutPhone(`Call ${written} today`, phone), 'Call today', written);
  }
});

test('withoutPhone leaves other numbers and short phone values alone', () => {
  const phone = '+234 800 555 0199';
  assert.equal(withoutPhone('Served 100,000+ users in 20+ countries', phone), 'Served 100,000+ users in 20+ countries');
  assert.equal(withoutPhone('Ref 8005550198', phone), 'Ref 8005550198');
  assert.equal(withoutPhone('Order 123', '123'), 'Order 123');
});
