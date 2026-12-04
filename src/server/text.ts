const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  rsquo: '’',
  lsquo: '‘',
  rdquo: '”',
  ldquo: '“',
  hellip: '…',
  bull: '•',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code: string) => {
    if (code[0] !== '#') return NAMED[code.toLowerCase()] ?? match;
    const point = code[1]?.toLowerCase() === 'x' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return Number.isFinite(point) && point > 0 && point <= 0x10ffff ? String.fromCodePoint(point) : match;
  });
}

export function htmlToText(html: string): string {
  // Greenhouse returns HTML that is itself entity-escaped, so decode before stripping tags.
  const source = /&lt;\/?[a-z]/i.test(html) ? decodeEntities(html) : html;
  const text = source
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<li[^>]*>/gi, '\n- ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|ul|ol|tr|section)>/gi, '\n')
    .replace(/<[^>]+>/g, '');
  return decodeEntities(text)
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const normalize = (s: string) =>
  s
    .toLowerCase()
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export function dedupeKey(company: string, title: string): string {
  const co = normalize(company).replace(/\b(inc|llc|ltd|gmbh|corp|co)\b/g, '').replace(/\s+/g, ' ').trim();
  return `${co}|${normalize(title).replace(/\s+/g, ' ')}`;
}

// Location and eligibility rules tend to sit at the very end of a posting, so keep both ends.
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  const head = Math.floor(max * 0.7);
  return `${text.slice(0, head)}\n[…]\n${text.slice(text.length - (max - head))}`;
}

export function matchesKeyword(text: string, keyword: string): boolean {
  const escaped = keyword.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!escaped) return false;
  return new RegExp(`(?<![\\p{L}\\p{N}])${escaped}(?![\\p{L}\\p{N}])`, 'iu').test(text);
}

// Which of the names appear in the text as whole words, however they are spaced or punctuated:
// "AX Chat" also finds "AXChat" and "ax-chat", but not the middle of "relax chatbots".
export function mentions(text: string, names: string[]): string[] {
  return names.filter((name) => {
    const chars = [...name.toLowerCase()].filter((ch) => /[\p{L}\p{N}]/u.test(ch));
    if (!chars.length) return false;
    return new RegExp(`(?<![\\p{L}\\p{N}])${chars.join('[^\\p{L}\\p{N}]*')}(?![\\p{L}\\p{N}])`, 'iu').test(text);
  });
}

export function withoutSentencesMentioning(text: string, names: string[]): string {
  if (!names.length || !mentions(text, names).length) return text;
  return text
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !mentions(sentence, names).length)
    .join(' ');
}

// Matches the number however it is written: with or without the country code or a trunk 0, and
// with any spacing, dots, dashes or brackets between the digits.
function phonePattern(phone: string): RegExp | null {
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 7) return null;
  const sep = '[\\s.()\\-]*';
  const core = digits.slice(-10).split('').join(sep);
  return new RegExp(`(?<!\\d)(?:\\+?\\d{1,3}${sep})?(?:\\(?0\\)?${sep})?${core}(?!\\d)`, 'g');
}

export function withoutPhone(text: string, phone: string): string {
  const pattern = phonePattern(phone);
  const stripped = pattern ? text.replace(pattern, '') : text;
  return stripped === text ? text : stripped.replace(/[ \t]{2,}/g, ' ').trim();
}

export const errorMessage = (err: unknown) => (err instanceof Error ? err.message : String(err));

// Third-party text goes to the model inside a tag whose closing form cannot appear in the content.
export function fenced(tag: string, text: string): string {
  return `<${tag}>\n${text.replace(new RegExp(`</\\s*${tag}`, 'gi'), `< /${tag}`)}\n</${tag}>`;
}
