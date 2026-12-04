import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Hono } from 'hono';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { z } from 'zod';
import {
  ATS_KINDS,
  AnswerSchema,
  LESSON_SCOPES,
  OUTCOMES,
  PreferencesSchema,
  ProfileSchema,
  STAGES,
  SettingsSchema,
} from '../shared/types.ts';
import type { Job, JobDetail, ProfileResponse, Stage, StatusResponse } from '../shared/types.ts';
import { getInsights } from './agents/analyst.ts';
import { AGENT_COOKIE } from './agents/applier.ts';
import { applyEmailToJob, checkEmail, emailConfig, setOutcomeByHand } from './agents/tracker.ts';
import { PREPARABLE, updateCoverLetter } from './agents/writer.ts';
import { checkLlm } from './llm.ts';
import { appDir } from './paths.ts';
import { enqueueApply, enqueuePrepare, run, runImport, runSuggest } from './pipeline.ts';
import { applyNeverMention, listDocuments, saveUpload } from './profile.ts';
import { boardName, detectAts, fetchCompanyBoard } from './sources.ts';
import * as store from './store.ts';
import { dedupeKey, errorMessage } from './text.ts';

class HttpError extends Error {
  status: ContentfulStatusCode;
  constructor(status: ContentfulStatusCode, message: string) {
    super(message);
    this.status = status;
  }
}

export const api = new Hono();

api.onError((err, c) => c.json({ error: errorMessage(err) }, err instanceof HttpError ? err.status : 500));

// The API can submit job applications, so it only answers the local dashboard: the Host check
// stops DNS rebinding, the custom header forces a CORS preflight that other sites fail, and the
// browser the Applier drives is refused outright.
api.use('*', async (c, next) => {
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(c.req.header('host') ?? '')) throw new HttpError(403, 'Forbidden');
  if ((c.req.header('cookie') ?? '').includes(AGENT_COOKIE)) throw new HttpError(403, 'Forbidden');
  if (c.req.method !== 'GET' && c.req.header('x-kazi') !== '1') throw new HttpError(403, 'Missing X-Kazi header');
  await next();
});

async function body<S extends z.ZodType>(c: Context, schema: S): Promise<z.infer<S>> {
  const parsed = schema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) throw new HttpError(400, z.prettifyError(parsed.error));
  return parsed.data;
}

function idParam(c: Context): number {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id)) throw new HttpError(400, 'Invalid id');
  return id;
}

function jobIn(c: Context, allowed: Stage[] | null, action: string): Job {
  const job = store.getJob(idParam(c));
  if (!job) throw new HttpError(404, 'Job not found');
  if (allowed && !allowed.includes(job.stage)) throw new HttpError(409, `Cannot ${action} a job that is ${job.stage.replace('_', ' ')}`);
  return job;
}

const ok = (c: Context) => c.json({ ok: true });

// ---------- status ----------

api.get('/status', (c) => {
  const stageCounts = store.stageCounts();
  const outcomes = Object.fromEntries(
    store.queryAll("SELECT a.outcome, COUNT(*) AS n FROM applications a JOIN jobs j ON j.id = a.job_id WHERE j.stage = 'applied' GROUP BY a.outcome").map((r) => [r.outcome, r.n]),
  );
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  const status: StatusResponse = {
    profileReady: store.getProfile() != null,
    emailConfigured: emailConfig() != null,
    counts: {
      ...(Object.fromEntries(STAGES.map((s) => [s, stageCounts[s] ?? 0])) as Record<Stage, number>),
      interviews: outcomes.interview ?? 0,
      rejections: outcomes.rejected ?? 0,
      offers: outcomes.offer ?? 0,
      unmatchedEmails: store.unmatchedEmails().length,
    },
    running: store.runningRuns(),
    recentRuns: store.recentRuns(12),
    usage: {
      callsToday: store.callsSince(midnight.toISOString()),
      callsThisWeek: store.callsSince(new Date(Date.now() - 7 * 86_400_000).toISOString()),
    },
  };
  return c.json(status);
});

api.get('/events', (c) => c.json(store.recentEvents(Math.min(Number(c.req.query('limit')) || 50, 500))));

// ---------- jobs ----------

api.get('/jobs', (c) => {
  const stages = (c.req.query('stage') ?? '').split(',').filter((s): s is Stage => (STAGES as readonly string[]).includes(s));
  return c.json(store.listJobs({ stages, q: c.req.query('q')?.trim() || undefined }));
});

api.get('/jobs/:id', (c) => {
  const job = jobIn(c, null, 'view');
  const detail: JobDetail = { job, application: store.getApplication(job.id), events: store.jobEvents(job.id), emails: store.jobEmails(job.id) };
  return c.json(detail);
});

api.post('/jobs', async (c) => {
  const input = await body(
    c,
    z.object({
      url: z.url(),
      company: z.string().trim().min(1),
      title: z.string().trim().min(1),
      description: z.string().default(''),
      location: z.string().default(''),
    }),
  );
  const raw = { source: 'manual', externalId: input.url, company: input.company, title: input.title, location: input.location, remote: null, url: input.url, applyUrl: input.url, description: input.description, salary: null, postedAt: null };
  const id = store.insertJob(raw, dedupeKey(input.company, input.title), 'matched') ?? (store.queryOne("SELECT id FROM jobs WHERE source = 'manual' AND external_id = ?", input.url)!.id as number);
  store.addEvent(id, 'manual', 'Added by hand');
  return c.json({ id });
});

api.post('/jobs/:id/prepare', async (c) => {
  const job = jobIn(c, PREPARABLE, 'prepare');
  const input = await body(c, z.object({ note: z.string().optional(), remember: z.boolean().optional() }));
  const note = input.note?.trim();
  if (note && input.remember) {
    store.addLesson({ scope: 'review', rule: note, evidence: 'You asked for this while reviewing an application.', confidence: 'high', source: 'user' });
  }
  void enqueuePrepare(job, note);
  return ok(c);
});

api.post('/jobs/:id/approve', (c) => {
  const job = jobIn(c, ['ready'], 'approve');
  store.setStage(job.id, 'approved');
  store.addEvent(job.id, 'apply', 'Approved by you');
  void enqueueApply(job.id);
  return ok(c);
});

api.post('/jobs/:id/retry-apply', (c) => {
  const job = jobIn(c, ['needs_manual'], 'retry');
  const application = store.getApplication(job.id);
  if (!application?.files.resume) throw new HttpError(409, 'Prepare the application before sending it to the agent');
  if (application.manualReason === 'site_terms') throw new HttpError(409, 'This site or posting does not allow automated applications, so this one has to be submitted by you');
  store.setStage(job.id, 'approved');
  store.addEvent(job.id, 'apply', 'Sent back to the agent');
  void enqueueApply(job.id);
  return ok(c);
});

api.post('/jobs/:id/mark-applied', (c) => {
  const job = jobIn(c, ['new', 'low_fit', 'matched', 'ready', 'approved', 'needs_manual', 'dismissed'], 'mark as applied');
  store.setStage(job.id, 'applied');
  store.patchApplication(job.id, { appliedAt: store.now(), appliedBy: 'manual', manualReason: null, manualDetail: null });
  store.addEvent(job.id, 'apply', 'Marked as applied by you');
  return ok(c);
});

api.post('/jobs/:id/dismiss', (c) => {
  const job = jobIn(c, ['new', 'low_fit', 'matched', 'ready', 'approved', 'needs_manual'], 'dismiss');
  store.setStage(job.id, 'dismissed');
  store.addEvent(job.id, 'manual', 'Dismissed');
  return ok(c);
});

api.post('/jobs/:id/restore', (c) => {
  const job = jobIn(c, ['dismissed', 'low_fit'], 'restore');
  store.setStage(job.id, 'matched');
  store.addEvent(job.id, 'manual', 'Restored to matched');
  return ok(c);
});

api.post('/jobs/:id/outcome', async (c) => {
  const job = jobIn(c, ['applied'], 'set an outcome on');
  const { outcome } = await body(c, z.object({ outcome: z.enum(OUTCOMES) }));
  setOutcomeByHand(job.id, outcome);
  return ok(c);
});

api.put('/jobs/:id/cover-letter', async (c) => {
  const job = jobIn(c, ['ready', 'needs_manual', 'matched'], 'edit the cover letter of');
  const { coverLetter } = await body(c, z.object({ coverLetter: z.string().trim().min(1) }));
  await updateCoverLetter(job.id, coverLetter);
  return ok(c);
});

api.get('/jobs/:id/files/:name', (c) => {
  const job = jobIn(c, null, 'view');
  const files = store.applicationFiles(job.id);
  const file = new Map([['resume', files.resume], ['cover-letter', files.coverLetter], ['screenshot', files.screenshot]]).get(c.req.param('name'));
  if (!file) throw new HttpError(404, 'File not found');
  return new Response(readFileSync(join(appDir(job.id), file)), {
    headers: {
      'content-type': file.endsWith('.pdf') ? 'application/pdf' : 'image/png',
      'content-disposition': `${c.req.query('download') ? 'attachment' : 'inline'}; filename="${file}"`,
    },
  });
});

// ---------- profile ----------

api.get('/profile', (c) => {
  const res: ProfileResponse = { profile: store.getProfile(), preferences: store.getPreferences(), answers: store.getAnswers() };
  return c.json(res);
});

api.put('/profile', async (c) => {
  store.setProfile(await body(c, ProfileSchema));
  return ok(c);
});

api.put('/preferences', async (c) => {
  const preferences = await body(c, PreferencesSchema);
  store.setPreferences(preferences);
  applyNeverMention(preferences.neverMention);
  return ok(c);
});

api.put('/answers', async (c) => {
  store.setAnswers(await body(c, z.array(AnswerSchema)));
  return ok(c);
});

api.get('/documents', (c) => c.json(listDocuments()));

api.post('/documents/upload', async (c) => {
  const file = (await c.req.parseBody()).file;
  if (!(file instanceof File)) throw new HttpError(400, 'No file uploaded');
  if (file.size > 10 * 1024 * 1024) throw new HttpError(400, 'File is larger than 10 MB');
  try {
    return c.json(saveUpload(file.name, new Uint8Array(await file.arrayBuffer())));
  } catch (err) {
    throw new HttpError(400, errorMessage(err));
  }
});

api.post('/profile/import', async (c) => {
  const { files } = await body(c, z.object({ files: z.array(z.object({ path: z.string(), kind: z.enum(['resume', 'cover_letter', 'other']) })) }));
  if (!files.some((f) => f.kind === 'resume')) throw new HttpError(400, 'Select at least one resume to build the profile from');
  void runImport(files);
  return ok(c);
});

// ---------- companies ----------

api.get('/companies', (c) => c.json(store.listCompanies()));

api.post('/companies', async (c) => {
  const input = await body(
    c,
    z.union([z.object({ url: z.string().trim().min(1) }), z.object({ name: z.string().trim().min(1), ats: z.enum(ATS_KINDS), slug: z.string().trim().min(1) })]),
  );
  const board = 'url' in input ? detectAts(input.url) : { ats: input.ats, slug: input.slug };
  if (!board) throw new HttpError(400, 'Paste a link to a job board or posting on Greenhouse, Lever or Ashby');
  const name = 'name' in input ? input.name : await boardName(board.ats, board.slug);
  try {
    await fetchCompanyBoard({ id: 0, active: true, name, ...board });
  } catch {
    throw new HttpError(400, `Could not find a ${board.ats} job board named "${board.slug}"`);
  }
  return c.json(store.addCompany({ name, ...board }));
});

api.patch('/companies/:id', async (c) => {
  store.setCompanyActive(idParam(c), (await body(c, z.object({ active: z.boolean() }))).active);
  return ok(c);
});

api.delete('/companies/:id', (c) => {
  store.deleteCompany(idParam(c));
  return ok(c);
});

api.post('/companies/suggest', (c) => {
  if (!store.getProfile()) throw new HttpError(409, 'Build your profile first');
  void runSuggest();
  return ok(c);
});

// ---------- learning ----------

api.get('/insights', (c) => c.json(getInsights()));

api.post('/lessons', async (c) => {
  const input = await body(c, z.object({ scope: z.enum(LESSON_SCOPES), rule: z.string().trim().min(1) }));
  return c.json(store.addLesson({ ...input, evidence: 'Added by you.', confidence: 'high', source: 'user' }));
});

api.patch('/lessons/:id', async (c) => {
  store.setLessonActive(idParam(c), (await body(c, z.object({ active: z.boolean() }))).active);
  return ok(c);
});

api.delete('/lessons/:id', (c) => {
  store.deleteLesson(idParam(c));
  return ok(c);
});

// ---------- email ----------

api.get('/emails', (c) => c.json(store.unmatchedEmails()));

api.post('/emails/:id/link', async (c) => {
  const email = store.getEmail(idParam(c));
  if (!email) throw new HttpError(404, 'Email not found');
  const { jobId } = await body(c, z.object({ jobId: z.number().int().nullable() }));
  if (jobId != null && !store.getJob(jobId)) throw new HttpError(404, 'Job not found');
  store.linkEmail(email.id, jobId);
  if (jobId != null) applyEmailToJob(jobId, email.category, email.date, email.summary);
  return ok(c);
});

// ---------- settings ----------

api.get('/settings', (c) => c.json(store.getSettings()));

api.put('/settings', async (c) => {
  const next = await body(c, SettingsSchema);
  const previous = store.getSettings();
  store.setSettings(next);
  // Anything still queued may have been approved by the system rather than by the user.
  if (next.autonomy === 'approve' && previous.autonomy !== 'approve') {
    for (const job of store.jobsInStage('approved')) {
      store.setStage(job.id, 'ready');
      store.addEvent(job.id, 'apply', 'Automatic submission was turned off; this now waits for your approval');
    }
  }
  return ok(c);
});

api.post('/check/llm', async (c) => c.json(await checkLlm(store.getSettings().model)));
api.post('/check/email', async (c) => c.json(await checkEmail()));

api.post('/run/:kind', (c) => {
  if (!store.getProfile()) throw new HttpError(409, 'Build your profile first (Profile → Documents)');
  if (!run(c.req.param('kind'))) throw new HttpError(404, 'Unknown run kind');
  return ok(c);
});
