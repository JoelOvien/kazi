import { readdirSync } from 'node:fs';
import { db } from './db.ts';
import { appDir } from './paths.ts';
import type {
  Answer,
  Application,
  Company,
  Fit,
  Job,
  JobEvent,
  JobListItem,
  Lesson,
  LessonScope,
  Preferences,
  Profile,
  Run,
  RunKind,
  Settings,
  Stage,
  TrackedEmail,
} from '../shared/types.ts';

type Row = Record<string, any>;
type Param = string | number | bigint | null;

export const now = () => new Date().toISOString();

const all = (sql: string, ...params: Param[]) => db.prepare(sql).all(...params) as Row[];
const one = (sql: string, ...params: Param[]) => db.prepare(sql).get(...params) as Row | undefined;
const run = (sql: string, ...params: Param[]) => db.prepare(sql).run(...params);
const json = (v: string | null) => (v == null ? null : JSON.parse(v));

// ---------- key/value ----------

export function kvGet<T>(key: string, fallback: T): T {
  const row = one('SELECT value FROM kv WHERE key = ?', key);
  return row ? (JSON.parse(row.value) as T) : fallback;
}

export function kvSet(key: string, value: unknown): void {
  run('INSERT INTO kv (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
}

export const DEFAULT_SETTINGS: Settings = {
  model: 'opus',
  bulkModel: 'opus',
  autonomy: 'approve',
  minFitScore: 70,
  minReviewScore: 80,
  autoSubmitScore: 92,
  maxPreparePerRun: 5,
  maxJobAgeDays: 30,
  scheduleHours: 0,
  paper: 'A4',
  sources: { remotive: true, remoteok: true, himalayas: true, jobicy: true, hn: true, companies: true },
  autoTune: true,
};

export const DEFAULT_PREFERENCES: Preferences = {
  targetTitles: [],
  keywords: [],
  excludeKeywords: ['intern', 'internship', 'junior'],
  excludeCompanies: [],
  neverMention: [],
  basedIn: '',
  remoteOnly: true,
  acceptableLocations: '',
  workAuthorization: '',
  salaryExpectation: '',
  notes: '',
};

export const DEFAULT_ANSWERS: Answer[] = [
  { question: 'Are you legally authorized to work in the country where this role is based?', answer: '' },
  { question: 'Will you now or in the future require visa sponsorship?', answer: '' },
  { question: 'What is your notice period or earliest start date?', answer: '' },
  { question: 'What are your salary expectations?', answer: '' },
  { question: 'Are you willing to relocate?', answer: '' },
  { question: 'How did you hear about this role?', answer: '' },
  { question: 'Voluntary self-identification (gender, race or ethnicity, veteran status, disability)', answer: 'Decline to self-identify' },
];

export function getSettings(): Settings {
  const saved = kvGet<Partial<Settings>>('settings', {});
  return { ...DEFAULT_SETTINGS, ...saved, sources: { ...DEFAULT_SETTINGS.sources, ...saved.sources } };
}
export const setSettings = (s: Settings) => kvSet('settings', s);
export const getProfile = () => kvGet<Profile | null>('profile', null);
export const setProfile = (p: Profile) => kvSet('profile', p);
export const getPreferences = () => ({ ...DEFAULT_PREFERENCES, ...kvGet<Partial<Preferences>>('preferences', {}) });
export const setPreferences = (p: Preferences) => kvSet('preferences', p);
export const getAnswers = () => kvGet<Answer[]>('answers', DEFAULT_ANSWERS);
export const setAnswers = (a: Answer[]) => kvSet('answers', a);

// ---------- jobs ----------

export type RawJob = {
  source: string;
  externalId: string;
  company: string;
  title: string;
  location: string;
  remote: boolean | null;
  url: string;
  applyUrl: string;
  description: string;
  salary: string | null;
  postedAt: string | null;
};

function rowToJob(r: Row): Job {
  return {
    id: r.id,
    source: r.source,
    company: r.company,
    title: r.title,
    location: r.location,
    remote: r.remote == null ? null : Boolean(r.remote),
    url: r.url,
    applyUrl: r.apply_url,
    description: r.description,
    salary: r.salary,
    postedAt: r.posted_at,
    discoveredAt: r.discovered_at,
    stage: r.stage,
    fit: json(r.fit),
    lastError: r.last_error,
  };
}

export function getJob(id: number): Job | null {
  const row = one('SELECT * FROM jobs WHERE id = ?', id);
  return row ? rowToJob(row) : null;
}

export function jobsInStage(stage: Stage, limit = 1000): Job[] {
  return all('SELECT * FROM jobs WHERE stage = ? ORDER BY id LIMIT ?', stage, limit).map(rowToJob);
}

export function listJobs(filter: { stages?: Stage[]; q?: string }): JobListItem[] {
  const where: string[] = [];
  const params: Param[] = [];
  if (filter.stages?.length) {
    where.push(`j.stage IN (${filter.stages.map(() => '?').join(',')})`);
    params.push(...filter.stages);
  }
  if (filter.q) {
    where.push("(j.title LIKE ? ESCAPE '\\' OR j.company LIKE ? ESCAPE '\\' OR j.location LIKE ? ESCAPE '\\')");
    const like = `%${filter.q.replace(/[\\%_]/g, '\\$&')}%`;
    params.push(like, like, like);
  }
  const rows = all(
    `SELECT j.*, a.applied_at, a.applied_by, a.manual_reason, a.outcome, a.outcome_at,
            json_extract(a.review, '$.score') AS review_score,
            json_extract(a.review, '$.passed') AS review_passed
     FROM jobs j LEFT JOIN applications a ON a.job_id = j.id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY COALESCE(a.applied_at, j.discovered_at) DESC, j.id DESC
     LIMIT 1000`,
    ...params,
  );
  return rows.map((r) => {
    const { description: _omit, ...job } = rowToJob(r);
    return {
      ...job,
      reviewScore: r.review_score ?? null,
      reviewPassed: r.review_passed == null ? null : Boolean(r.review_passed),
      appliedAt: r.applied_at ?? null,
      appliedBy: r.applied_by ?? null,
      manualReason: r.manual_reason ?? null,
      outcome: r.outcome ?? 'none',
      outcomeAt: r.outcome_at ?? null,
    };
  });
}

export function hasDedupeKey(key: string): boolean {
  return Boolean(one('SELECT 1 FROM jobs WHERE dedupe_key = ? LIMIT 1', key));
}

export function insertJob(raw: RawJob, dedupeKey: string, stage: Stage = 'new'): number | null {
  const res = run(
    `INSERT OR IGNORE INTO jobs (source, external_id, dedupe_key, company, title, location, remote, url, apply_url, description, salary, posted_at, discovered_at, stage)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    raw.source,
    raw.externalId,
    dedupeKey,
    raw.company,
    raw.title,
    raw.location,
    raw.remote == null ? null : Number(raw.remote),
    raw.url,
    raw.applyUrl,
    raw.description,
    raw.salary,
    raw.postedAt,
    now(),
    stage,
  );
  return res.changes ? Number(res.lastInsertRowid) : null;
}

export function setStage(id: number, stage: Stage, lastError: string | null = null): void {
  run('UPDATE jobs SET stage = ?, last_error = ? WHERE id = ?', stage, lastError, id);
}

export function setFit(id: number, fit: Fit): void {
  run('UPDATE jobs SET fit = ? WHERE id = ?', JSON.stringify(fit), id);
}

export function stageCounts(): Record<string, number> {
  return Object.fromEntries(all('SELECT stage, COUNT(*) AS n FROM jobs GROUP BY stage').map((r) => [r.stage, r.n]));
}

// ---------- applications ----------

const RESUME_SUFFIX = '_Resume.pdf';
const COVER_LETTER_SUFFIX = '_Cover_Letter.pdf';
const SCREENSHOT = 'confirmation.png';

export function docNames(): { resume: string; coverLetter: string; screenshot: string } {
  const base = (getProfile()?.name || 'Applicant').trim().replace(/[^\p{L}\p{N}]+/gu, '_');
  return { resume: `${base}${RESUME_SUFFIX}`, coverLetter: `${base}${COVER_LETTER_SUFFIX}`, screenshot: SCREENSHOT };
}

// Looked up on disk rather than derived from the profile, so renaming the profile does not
// orphan documents that were already prepared.
export function applicationFiles(jobId: number): Application['files'] {
  const entries = readdirSync(appDir(jobId));
  const endingWith = (suffix: string) => entries.find((name) => name.endsWith(suffix)) ?? null;
  return { resume: endingWith(RESUME_SUFFIX), coverLetter: endingWith(COVER_LETTER_SUFFIX), screenshot: entries.includes(SCREENSHOT) ? SCREENSHOT : null };
}

export function getApplication(jobId: number): Application | null {
  const r = one('SELECT * FROM applications WHERE job_id = ?', jobId);
  if (!r) return null;
  return {
    jobId,
    resume: json(r.resume),
    coverLetter: r.cover_letter,
    review: json(r.review),
    files: applicationFiles(jobId),
    appliedAt: r.applied_at,
    appliedBy: r.applied_by,
    manualReason: r.manual_reason,
    manualDetail: r.manual_detail,
    report: json(r.report),
    outcome: r.outcome,
    outcomeAt: r.outcome_at,
    furthestOutcome: r.furthest_outcome,
  };
}

const APPLICATION_COLUMNS = {
  resume: 'resume',
  coverLetter: 'cover_letter',
  review: 'review',
  appliedAt: 'applied_at',
  appliedBy: 'applied_by',
  manualReason: 'manual_reason',
  manualDetail: 'manual_detail',
  report: 'report',
  outcome: 'outcome',
  outcomeAt: 'outcome_at',
  furthestOutcome: 'furthest_outcome',
} as const;
const JSON_COLUMNS = new Set(['resume', 'review', 'report']);

export function patchApplication(jobId: number, patch: Partial<Omit<Application, 'jobId' | 'files'>>): void {
  run('INSERT OR IGNORE INTO applications (job_id) VALUES (?)', jobId);
  for (const [key, value] of Object.entries(patch)) {
    const column = APPLICATION_COLUMNS[key as keyof typeof APPLICATION_COLUMNS];
    if (!column) continue;
    const stored = value != null && JSON_COLUMNS.has(column) ? JSON.stringify(value) : (value as Param);
    run(`UPDATE applications SET ${column} = ? WHERE job_id = ?`, stored ?? null, jobId);
  }
}

// ---------- events ----------

export function addEvent(jobId: number | null, kind: string, message: string): void {
  run('INSERT INTO events (job_id, at, kind, message) VALUES (?, ?, ?, ?)', jobId, now(), kind, message);
}

const rowToEvent = (r: Row): JobEvent => ({ id: r.id, jobId: r.job_id, at: r.at, kind: r.kind, message: r.message });

export const jobEvents = (jobId: number) => all('SELECT * FROM events WHERE job_id = ? ORDER BY id DESC', jobId).map(rowToEvent);
export const recentEvents = (limit: number) => all('SELECT * FROM events ORDER BY id DESC LIMIT ?', limit).map(rowToEvent);

// ---------- emails ----------

const rowToEmail = (r: Row): TrackedEmail => ({
  id: r.id,
  jobId: r.job_id,
  from: r.from_addr,
  subject: r.subject,
  date: r.date,
  category: r.category,
  company: r.company,
  summary: r.summary,
  statedReason: r.stated_reason,
});

export const knownMessageIds = () => new Set(all('SELECT message_id FROM emails').map((r) => r.message_id as string));

export function insertEmail(e: Omit<TrackedEmail, 'id'> & { messageId: string }): void {
  run(
    `INSERT OR IGNORE INTO emails (message_id, job_id, from_addr, subject, date, category, company, summary, stated_reason)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    e.messageId,
    e.jobId,
    e.from,
    e.subject,
    e.date,
    e.category,
    e.company,
    e.summary,
    e.statedReason,
  );
}

export const jobEmails = (jobId: number) => all('SELECT * FROM emails WHERE job_id = ? ORDER BY date DESC', jobId).map(rowToEmail);
export const unmatchedEmails = () =>
  all("SELECT * FROM emails WHERE job_id IS NULL AND category != 'unrelated' ORDER BY date DESC LIMIT 200").map(rowToEmail);
export const getEmail = (id: number) => {
  const r = one('SELECT * FROM emails WHERE id = ?', id);
  return r ? rowToEmail(r) : null;
};
export const linkEmail = (id: number, jobId: number | null) => run('UPDATE emails SET job_id = ? WHERE id = ?', jobId, id);

// ---------- lessons ----------

const rowToLesson = (r: Row): Lesson => ({
  id: r.id,
  scope: r.scope,
  rule: r.rule,
  evidence: r.evidence,
  confidence: r.confidence,
  active: Boolean(r.active),
  source: r.source,
  createdAt: r.created_at,
});

export const listLessons = () => all('SELECT * FROM lessons ORDER BY id DESC').map(rowToLesson);
export const activeLessons = (...scopes: LessonScope[]) => listLessons().filter((l) => l.active && scopes.includes(l.scope));

export function addLesson(l: Pick<Lesson, 'scope' | 'rule' | 'evidence' | 'confidence' | 'source'>): Lesson {
  const res = run(
    'INSERT INTO lessons (scope, rule, evidence, confidence, source, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    l.scope,
    l.rule,
    l.evidence,
    l.confidence,
    l.source,
    now(),
  );
  return rowToLesson(one('SELECT * FROM lessons WHERE id = ?', Number(res.lastInsertRowid))!);
}
export const setLessonActive = (id: number, active: boolean) => run('UPDATE lessons SET active = ? WHERE id = ?', Number(active), id);
export const deleteLesson = (id: number) => run('DELETE FROM lessons WHERE id = ?', id);

// ---------- companies ----------

const rowToCompany = (r: Row): Company => ({ id: r.id, name: r.name, ats: r.ats, slug: r.slug, active: Boolean(r.active) });

export const listCompanies = () => all('SELECT * FROM companies ORDER BY name COLLATE NOCASE').map(rowToCompany);

export function addCompany(c: Omit<Company, 'id' | 'active'>): Company {
  run('INSERT OR IGNORE INTO companies (name, ats, slug) VALUES (?, ?, ?)', c.name, c.ats, c.slug);
  return rowToCompany(one('SELECT * FROM companies WHERE ats = ? AND slug = ?', c.ats, c.slug)!);
}
export const setCompanyActive = (id: number, active: boolean) => run('UPDATE companies SET active = ? WHERE id = ?', Number(active), id);
export const deleteCompany = (id: number) => run('DELETE FROM companies WHERE id = ?', id);

// ---------- runs ----------

const rowToRun = (r: Row): Run => ({
  id: r.id,
  kind: r.kind,
  startedAt: r.started_at,
  finishedAt: r.finished_at,
  status: r.status,
  summary: r.summary,
});

export function startRun(kind: RunKind, summary: string): number {
  return Number(run("INSERT INTO runs (kind, started_at, status, summary) VALUES (?, ?, 'running', ?)", kind, now(), summary).lastInsertRowid);
}
export const updateRun = (id: number, summary: string) => run('UPDATE runs SET summary = ? WHERE id = ?', summary, id);
export const finishRun = (id: number, status: 'done' | 'failed', summary: string) =>
  run('UPDATE runs SET status = ?, finished_at = ?, summary = ? WHERE id = ?', status, now(), summary, id);
export const runningRuns = () => all("SELECT * FROM runs WHERE status = 'running' ORDER BY id").map(rowToRun);
export const recentRuns = (limit: number) => all("SELECT * FROM runs WHERE status != 'running' ORDER BY id DESC LIMIT ?", limit).map(rowToRun);

// A run or an application left mid-flight by a crash or restart cannot be resumed safely.
export function recoverInterrupted(): void {
  run("UPDATE runs SET status = 'failed', finished_at = ?, summary = 'Interrupted by a restart' WHERE status = 'running'", now());
  run("UPDATE jobs SET stage = 'matched', last_error = 'Preparation was interrupted by a restart' WHERE stage = 'preparing'");
  for (const job of jobsInStage('approved')) {
    setStage(job.id, 'ready');
    addEvent(job.id, 'apply', 'Kazi restarted before this was submitted; approve it again');
  }
  for (const job of jobsInStage('applying')) {
    setStage(job.id, 'needs_manual');
    patchApplication(job.id, {
      manualReason: 'agent_error',
      manualDetail: 'Kazi restarted while this application was being submitted. Check whether it went through before applying again.',
    });
    addEvent(job.id, 'apply', 'Interrupted while applying; moved to Needs you');
  }
}

// ---------- usage ----------

export function logCall(agent: string, model: string, durationMs: number, ok: boolean): void {
  run('INSERT INTO llm_calls (at, agent, model, duration_ms, ok) VALUES (?, ?, ?, ?, ?)', now(), agent, model, durationMs, Number(ok));
}

export function callsSince(iso: string): number {
  return one('SELECT COUNT(*) AS n FROM llm_calls WHERE at >= ?', iso)!.n;
}

export { all as queryAll, one as queryOne };
