import type { AtsKind, Company, Preferences, Settings } from '../shared/types.ts';
import type { RawJob } from './store.ts';
import { htmlToText, matchesKeyword } from './text.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, {
    headers: { accept: 'application/json', 'user-agent': 'Mozilla/5.0 (compatible; personal-job-search/0.1)' },
    signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`);
  return res.json();
}

const iso = (value: unknown): string | null => {
  if (value == null || value === '') return null;
  const n = Number(value);
  const date = Number.isFinite(n) ? new Date(n < 1e12 ? n * 1000 : n) : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

const salaryRange = (min: unknown, max: unknown, currency = ''): string | null => {
  const lo = Number(min) || 0;
  const hi = Number(max) || 0;
  if (!lo && !hi) return null;
  const fmt = (n: number) => `${currency ? `${currency} ` : ''}${n.toLocaleString('en-US')}`;
  return lo && hi ? `${fmt(lo)} – ${fmt(hi)}` : fmt(lo || hi);
};

// ---------- company boards ----------

async function greenhouse(c: Company): Promise<RawJob[]> {
  const data = await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(c.slug)}/jobs?content=true`);
  return (data.jobs ?? []).map((j: any) => ({
    source: 'greenhouse',
    externalId: `${c.slug}:${j.id}`,
    company: c.name,
    title: j.title,
    location: j.location?.name ?? '',
    remote: /remote|anywhere/i.test(j.location?.name ?? '') ? true : null,
    url: j.absolute_url,
    applyUrl: `https://job-boards.greenhouse.io/${encodeURIComponent(c.slug)}/jobs/${j.id}`,
    description: htmlToText(j.content ?? ''),
    salary: null,
    postedAt: iso(j.first_published ?? j.updated_at),
  }));
}

async function lever(c: Company): Promise<RawJob[]> {
  const data = await getJson(`https://api.lever.co/v0/postings/${encodeURIComponent(c.slug)}?mode=json`);
  return (data ?? []).map((j: any) => ({
    source: 'lever',
    externalId: `${c.slug}:${j.id}`,
    company: c.name,
    title: j.text,
    location: (j.categories?.allLocations ?? [j.categories?.location]).filter(Boolean).join('; '),
    remote: j.workplaceType === 'remote' ? true : j.workplaceType === 'onsite' || j.workplaceType === 'hybrid' ? false : null,
    url: j.hostedUrl,
    applyUrl: j.applyUrl ?? j.hostedUrl,
    description: [
      j.descriptionPlain,
      ...(j.lists ?? []).map((l: any) => `${l.text}\n${htmlToText(l.content ?? '')}`),
      j.additionalPlain,
    ]
      .filter(Boolean)
      .join('\n\n'),
    salary: j.salaryRange ? salaryRange(j.salaryRange.min, j.salaryRange.max, j.salaryRange.currency) : null,
    postedAt: iso(j.createdAt),
  }));
}

async function ashby(c: Company): Promise<RawJob[]> {
  const data = await getJson(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(c.slug)}?includeCompensation=true`);
  return (data.jobs ?? [])
    .filter((j: any) => j.isListed !== false)
    .map((j: any) => ({
      source: 'ashby',
      externalId: `${c.slug}:${j.id}`,
      company: c.name,
      title: j.title,
      location: [j.location, ...(j.secondaryLocations ?? []).map((s: any) => s.location)].filter(Boolean).join('; '),
      remote: j.isRemote === true ? true : j.workplaceType === 'OnSite' || j.workplaceType === 'Hybrid' ? false : null,
      url: j.jobUrl,
      applyUrl: j.applyUrl ?? j.jobUrl,
      description: j.descriptionPlain ?? htmlToText(j.descriptionHtml ?? ''),
      salary: j.compensation?.compensationTierSummary ?? j.compensation?.scrapeableCompensationSalarySummary ?? null,
      postedAt: iso(j.publishedAt),
    }));
}

const BOARD_FETCHERS: Record<AtsKind, (c: Company) => Promise<RawJob[]>> = { greenhouse, lever, ashby };

export const fetchCompanyBoard = (c: Company) => BOARD_FETCHERS[c.ats](c);

export function detectAts(input: string): { ats: AtsKind; slug: string } | null {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    return null;
  }
  const host = url.hostname.toLowerCase();
  let first = url.pathname.split('/').filter(Boolean)[0] ?? '';
  try {
    first = decodeURIComponent(first);
  } catch {
    return null;
  }
  const slugOk = (s: string | undefined | null): s is string => Boolean(s && /^[\p{L}\p{N}][\p{L}\p{N} ._-]*$/u.test(s));

  if (host === 'greenhouse.io' || host.endsWith('.greenhouse.io')) {
    const embedded = url.searchParams.get('for');
    if (slugOk(embedded)) return { ats: 'greenhouse', slug: embedded };
    const apiMatch = url.pathname.match(/\/boards\/([^/]+)/);
    const slug = apiMatch?.[1] ?? first;
    if (slugOk(slug) && slug !== 'embed') return { ats: 'greenhouse', slug };
  }
  if (host === 'jobs.lever.co' || host === 'jobs.eu.lever.co') {
    if (slugOk(first)) return { ats: 'lever', slug: first };
  }
  if (host === 'jobs.ashbyhq.com') {
    if (slugOk(first)) return { ats: 'ashby', slug: first };
  }
  return null;
}

export async function boardName(ats: AtsKind, slug: string): Promise<string> {
  const fallback = slug.replace(/[-_.]+/g, ' ').replace(/\b\p{L}/gu, (c) => c.toUpperCase());
  if (ats !== 'greenhouse') return fallback;
  try {
    return (await getJson(`https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}`)).name || fallback;
  } catch {
    return fallback;
  }
}

// ---------- aggregators ----------

type Aggregator = { id: keyof Settings['sources']; label: string; search: (query: string) => Promise<RawJob[]> };

const remotive: Aggregator = {
  id: 'remotive',
  label: 'Remotive',
  async search(query) {
    const data = await getJson(`https://remotive.com/api/remote-jobs?search=${encodeURIComponent(query)}`);
    return (data.jobs ?? []).map((j: any) => ({
      source: 'remotive',
      externalId: String(j.id),
      company: j.company_name,
      title: j.title,
      location: j.candidate_required_location ?? '',
      remote: true,
      url: j.url,
      applyUrl: j.url,
      description: htmlToText(j.description ?? ''),
      salary: j.salary || null,
      postedAt: iso(j.publication_date),
    }));
  },
};

const remoteok: Aggregator = {
  id: 'remoteok',
  label: 'Remote OK',
  async search(query) {
    const data = await getJson(`https://remoteok.com/api?tag=${encodeURIComponent(query)}`);
    return (data ?? [])
      .filter((j: any) => j.position)
      .map((j: any) => ({
        source: 'remoteok',
        externalId: String(j.id),
        company: j.company,
        title: j.position,
        location: j.location ?? '',
        remote: true,
        url: j.url,
        applyUrl: j.apply_url || j.url,
        description: htmlToText(j.description ?? ''),
        salary: salaryRange(j.salary_min, j.salary_max, 'USD'),
        postedAt: iso(j.date),
      }));
  },
};

const himalayas: Aggregator = {
  id: 'himalayas',
  label: 'Himalayas',
  async search(query) {
    const data = await getJson(`https://himalayas.app/jobs/api/search?q=${encodeURIComponent(query)}`);
    return (data.jobs ?? []).map((j: any) => ({
      source: 'himalayas',
      externalId: String(j.guid),
      company: j.companyName,
      title: j.title,
      location: (j.locationRestrictions ?? []).join(', ') || 'Worldwide',
      remote: true,
      url: j.applicationLink ?? j.guid,
      applyUrl: j.applicationLink ?? j.guid,
      description: htmlToText(j.description ?? ''),
      salary: salaryRange(j.minSalary, j.maxSalary, j.currency),
      postedAt: iso(j.pubDate),
    }));
  },
};

const jobicy: Aggregator = {
  id: 'jobicy',
  label: 'Jobicy',
  async search(query) {
    const data = await getJson(`https://jobicy.com/api/v2/remote-jobs?count=50&tag=${encodeURIComponent(query)}`);
    return (data.jobs ?? []).map((j: any) => ({
      source: 'jobicy',
      externalId: String(j.id),
      company: decodeHtml(j.companyName),
      title: decodeHtml(j.jobTitle),
      location: j.jobGeo ?? '',
      remote: true,
      url: j.url,
      applyUrl: j.url,
      description: htmlToText(j.jobDescription ?? ''),
      salary: salaryRange(j.salaryMin, j.salaryMax, j.salaryCurrency),
      postedAt: iso(j.pubDate),
    }));
  },
};

const decodeHtml = (s: unknown) => htmlToText(String(s ?? ''));

let hnStory: { id: string; fetchedAt: number } | null = null;

async function latestHiringStory(): Promise<string> {
  if (hnStory && Date.now() - hnStory.fetchedAt < 6 * 3600_000) return hnStory.id;
  const data = await getJson('https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=10');
  const story = (data.hits ?? []).find((h: any) => /who is hiring/i.test(h.title ?? ''));
  if (!story) throw new Error('Could not find the current Who is hiring thread');
  hnStory = { id: String(story.objectID), fetchedAt: Date.now() };
  return hnStory.id;
}

export function parseHnPosting(text: string, keywords: string[]): { company: string; title: string; location: string } {
  const firstLine = text.split('\n').find((l) => l.trim()) ?? '';
  const parts = firstLine.split('|').map((p) => p.trim()).filter(Boolean);
  const company = (parts[0] ?? 'Unknown company').slice(0, 80);
  const rest = parts.slice(1);
  const role =
    rest.find((p) => keywords.some((k) => matchesKeyword(p, k))) ??
    rest.find((p) => /engineer|developer|designer|manager|scientist|lead|architect/i.test(p)) ??
    rest[0] ??
    'See posting';
  const location = rest.find((p) => /remote|onsite|on-site|hybrid/i.test(p)) ?? '';
  return { company, title: role.slice(0, 140), location: location.slice(0, 120) };
}

const hn: Aggregator = {
  id: 'hn',
  label: 'HN Who is hiring',
  async search(query) {
    const story = await latestHiringStory();
    const data = await getJson(
      `https://hn.algolia.com/api/v1/search_by_date?tags=comment,story_${story}&query=${encodeURIComponent(query)}&hitsPerPage=60`,
    );
    return (data.hits ?? [])
      .filter((h: any) => String(h.parent_id) === story && h.comment_text)
      .map((h: any) => {
        const description = htmlToText(String(h.comment_text).replace(/<p>/gi, '\n\n'));
        const parsed = parseHnPosting(description, [query]);
        const url = `https://news.ycombinator.com/item?id=${h.objectID}`;
        return {
          source: 'hn',
          externalId: String(h.objectID),
          ...parsed,
          remote: /\bremote\b/i.test(description) ? true : null,
          url,
          applyUrl: url,
          description,
          salary: null,
          postedAt: iso(h.created_at),
        };
      });
  },
};

export const AGGREGATORS: Aggregator[] = [remotive, remoteok, himalayas, jobicy, hn];

export async function searchAggregator(source: Aggregator, queries: string[]): Promise<RawJob[]> {
  const seen = new Map<string, RawJob>();
  for (const [i, query] of queries.entries()) {
    if (i > 0) await sleep(1500);
    for (const job of await source.search(query)) seen.set(job.externalId, job);
  }
  return [...seen.values()];
}

// ---------- prefilter ----------

export type FilterVerdict = { ok: true } | { ok: false; reason: string };

export function prefilter(job: RawJob, prefs: Preferences, maxAgeDays: number, nowMs = Date.now()): FilterVerdict {
  if (!job.title?.trim() || !job.company?.trim() || !job.url) return { ok: false, reason: 'incomplete posting' };

  const excluded = prefs.excludeKeywords.find((k) => matchesKeyword(job.title, k));
  if (excluded) return { ok: false, reason: `title contains "${excluded}"` };

  const company = job.company.trim().toLowerCase();
  if (prefs.excludeCompanies.some((c) => c.trim().toLowerCase() === company)) return { ok: false, reason: 'excluded company' };

  if (prefs.remoteOnly && job.remote === false) return { ok: false, reason: 'not remote' };

  if (job.postedAt && maxAgeDays > 0) {
    const ageDays = (nowMs - new Date(job.postedAt).getTime()) / 86_400_000;
    if (ageDays > maxAgeDays) return { ok: false, reason: 'too old' };
  }

  const keywords = prefs.keywords.filter((k) => k.trim());
  if (keywords.length) {
    const inTitle = keywords.some((k) => matchesKeyword(job.title, k));
    // Keywords are ordered most distinctive first. Without a title match the body must name the
    // first one plus another: generic terms alone appear in every posting at a mobile company.
    const inBody = keywords.filter((k) => matchesKeyword(job.description, k));
    const bodyMatch = inBody.includes(keywords[0]!) && inBody.length >= Math.min(2, keywords.length);
    if (!inTitle && !bodyMatch) return { ok: false, reason: 'no keyword match' };
  }
  return { ok: true };
}
