import { z } from 'zod';

// ---------- Profile ----------

export const ExperienceSchema = z.object({
  company: z.string(),
  title: z.string(),
  location: z.string(),
  start: z.string(),
  end: z.string(),
  bullets: z.array(z.string()),
  technologies: z.array(z.string()),
});

export const EducationSchema = z.object({
  school: z.string(),
  degree: z.string(),
  location: z.string(),
  start: z.string(),
  end: z.string(),
});

export const SkillGroupSchema = z.object({
  category: z.string(),
  items: z.array(z.string()),
});

export const ProjectSchema = z.object({
  name: z.string(),
  description: z.string(),
  url: z.string(),
});

export const LinkSchema = z.object({ label: z.string(), url: z.string() });

export const ProfileSchema = z.object({
  name: z.string(),
  headline: z.string(),
  email: z.string(),
  phone: z.string(),
  location: z.string(),
  links: z.array(LinkSchema),
  summary: z.string(),
  experience: z.array(ExperienceSchema),
  education: z.array(EducationSchema),
  skills: z.array(SkillGroupSchema),
  projects: z.array(ProjectSchema),
  achievements: z.array(z.string()),
  voiceNotes: z.string(),
});
export type Profile = z.infer<typeof ProfileSchema>;
export type Experience = z.infer<typeof ExperienceSchema>;

export const PreferencesSchema = z.object({
  targetTitles: z.array(z.string()),
  keywords: z.array(z.string()),
  excludeKeywords: z.array(z.string()),
  excludeCompanies: z.array(z.string()),
  neverMention: z.array(z.string()),
  basedIn: z.string(),
  remoteOnly: z.boolean(),
  acceptableLocations: z.string(),
  workAuthorization: z.string(),
  salaryExpectation: z.string(),
  notes: z.string(),
});
export type Preferences = z.infer<typeof PreferencesSchema>;

export const AnswerSchema = z.object({ question: z.string(), answer: z.string() });
export type Answer = z.infer<typeof AnswerSchema>;

// ---------- Jobs ----------

export const STAGES = [
  'new',
  'low_fit',
  'matched',
  'preparing',
  'ready',
  'approved',
  'applying',
  'applied',
  'needs_manual',
  'dismissed',
] as const;
export type Stage = (typeof STAGES)[number];

export const OUTCOMES = ['none', 'acknowledged', 'assessment', 'interview', 'offer', 'rejected'] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const MANUAL_REASONS = [
  'captcha',
  'login_required',
  'account_required',
  'site_terms',
  'email_application',
  'unanswerable_question',
  'unsupported_form',
  'agent_error',
  'other',
] as const;
export type ManualReason = (typeof MANUAL_REASONS)[number];

export const FitSchema = z.object({
  score: z.number(),
  locationEligible: z.enum(['yes', 'no', 'unclear']),
  roleFamily: z.string(),
  seniority: z.string(),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  dealbreakers: z.array(z.string()),
  summary: z.string(),
});
export type Fit = z.infer<typeof FitSchema>;

export type Job = {
  id: number;
  source: string;
  company: string;
  title: string;
  location: string;
  remote: boolean | null;
  url: string;
  applyUrl: string;
  description: string;
  salary: string | null;
  postedAt: string | null;
  discoveredAt: string;
  stage: Stage;
  fit: Fit | null;
  lastError: string | null;
};

// ---------- Application materials ----------

export const TailoredResumeSchema = z.object({
  headline: z.string(),
  summary: z.string(),
  experience: z.array(
    z.object({
      ref: z.number(),
      bullets: z.array(z.string()),
      technologies: z.array(z.string()),
    }),
  ),
  skills: z.array(SkillGroupSchema),
  projects: z.array(ProjectSchema),
  achievements: z.array(z.string()),
});
export type TailoredResume = z.infer<typeof TailoredResumeSchema>;

export const ReviewSchema = z.object({
  score: z.number(),
  unsupportedClaims: z.array(z.string()),
  issues: z.array(
    z.object({
      severity: z.enum(['blocker', 'major', 'minor']),
      where: z.enum(['resume', 'cover_letter']),
      problem: z.string(),
      fix: z.string(),
    }),
  ),
  strengths: z.array(z.string()),
  keywordsCovered: z.array(z.string()),
  keywordsMissing: z.array(z.string()),
});
export type Review = z.infer<typeof ReviewSchema> & { passed: boolean; rounds: number };

export const ApplyReportSchema = z.object({
  outcome: z.enum(['submitted', 'blocked', 'job_closed']),
  blocker: z.enum(['none', ...MANUAL_REASONS]),
  summary: z.string(),
  confirmationText: z.string(),
  answered: z.array(AnswerSchema),
  unanswered: z.array(z.string()),
});
export type ApplyReport = z.infer<typeof ApplyReportSchema>;

export type Application = {
  jobId: number;
  resume: TailoredResume | null;
  coverLetter: string | null;
  review: Review | null;
  files: { resume: string | null; coverLetter: string | null; screenshot: string | null };
  appliedAt: string | null;
  appliedBy: 'agent' | 'manual' | null;
  manualReason: ManualReason | null;
  manualDetail: string | null;
  report: ApplyReport | null;
  outcome: Outcome;
  outcomeAt: string | null;
  furthestOutcome: Outcome;
};

export type JobListItem = Omit<Job, 'description'> & {
  reviewScore: number | null;
  reviewPassed: boolean | null;
  appliedAt: string | null;
  appliedBy: 'agent' | 'manual' | null;
  manualReason: ManualReason | null;
  outcome: Outcome;
  outcomeAt: string | null;
};

export type JobEvent = { id: number; jobId: number | null; at: string; kind: string; message: string };

export const EMAIL_CATEGORIES = ['confirmation', 'rejection', 'interview', 'assessment', 'offer', 'follow_up', 'unrelated'] as const;
export type EmailCategory = (typeof EMAIL_CATEGORIES)[number];

export type TrackedEmail = {
  id: number;
  jobId: number | null;
  from: string;
  subject: string;
  date: string;
  category: EmailCategory;
  company: string;
  summary: string;
  statedReason: string;
};

export type JobDetail = { job: Job; application: Application | null; events: JobEvent[]; emails: TrackedEmail[] };

// ---------- Learning ----------

export const LESSON_SCOPES = ['targeting', 'resume', 'cover_letter', 'review'] as const;
export type LessonScope = (typeof LESSON_SCOPES)[number];

export type Lesson = {
  id: number;
  scope: LessonScope;
  rule: string;
  evidence: string;
  confidence: 'low' | 'medium' | 'high';
  active: boolean;
  source: 'analyst' | 'user';
  createdAt: string;
};

export type Breakdown = { label: string; applied: number; responded: number; advanced: number; rejected: number };

export type Insights = {
  funnel: { discovered: number; matched: number; prepared: number; applied: number; responded: number; advanced: number; rejected: number; offers: number };
  bySource: Breakdown[];
  byFitBand: Breakdown[];
  byRoleFamily: Breakdown[];
  lessons: Lesson[];
  lastAnalysis: { at: string; summary: string; decidedOutcomes: number } | null;
  outcomesNeededForLearning: number;
};

// ---------- Settings, companies, runs ----------

export const SettingsSchema = z.object({
  model: z.string(),
  bulkModel: z.string(),
  autonomy: z.enum(['approve', 'auto', 'auto_high_bar']),
  minFitScore: z.number(),
  minReviewScore: z.number(),
  autoSubmitScore: z.number(),
  maxPreparePerRun: z.number(),
  maxJobAgeDays: z.number(),
  scheduleHours: z.number(),
  paper: z.enum(['A4', 'Letter']),
  sources: z.object({
    remotive: z.boolean(),
    remoteok: z.boolean(),
    himalayas: z.boolean(),
    jobicy: z.boolean(),
    hn: z.boolean(),
    companies: z.boolean(),
  }),
  autoTune: z.boolean(),
});
export type Settings = z.infer<typeof SettingsSchema>;

export const ATS_KINDS = ['greenhouse', 'lever', 'ashby'] as const;
export type AtsKind = (typeof ATS_KINDS)[number];
export type Company = { id: number; name: string; ats: AtsKind; slug: string; active: boolean };

export const RUN_KINDS = ['import', 'discover', 'prepare', 'apply', 'email', 'analyze', 'suggest'] as const;
export type RunKind = (typeof RUN_KINDS)[number];
export type Run = {
  id: number;
  kind: RunKind;
  startedAt: string;
  finishedAt: string | null;
  status: 'running' | 'done' | 'failed';
  summary: string;
};

export type DocumentKind = 'resume' | 'cover_letter' | 'other';
export type DocumentFile = { path: string; kind: DocumentKind; size: number; imported: boolean };

// ---------- API ----------
//
// All routes are under /api. Mutating requests must send the header `X-Kazi: 1`.
// Errors come back as { error: string } with a 4xx/5xx status.

export type StatusResponse = {
  profileReady: boolean;
  emailConfigured: boolean;
  counts: Record<Stage, number> & { interviews: number; rejections: number; offers: number; unmatchedEmails: number };
  running: Run[];
  recentRuns: Run[];
  usage: { callsToday: number; callsThisWeek: number };
};

export type ProfileResponse = {
  profile: Profile | null;
  preferences: Preferences;
  answers: Answer[];
};

export type CheckResponse = { ok: boolean; detail: string };

/*
GET    /status                         -> StatusResponse
GET    /events?limit=50                -> JobEvent[]            (newest first, whole system)

GET    /jobs?stage=a,b&q=text          -> JobListItem[]         (newest first; stage is a comma list)
GET    /jobs/:id                       -> JobDetail
POST   /jobs            { url, company, title, description, location }   -> { id }   add a posting by hand
POST   /jobs/:id/prepare       { note?: string, remember?: boolean }      -> { ok }  write/rewrite materials (async)
POST   /jobs/:id/approve                                                  -> { ok }  approve and submit (async)
POST   /jobs/:id/retry-apply                                              -> { ok }  send back to the Applier (async)
POST   /jobs/:id/mark-applied                                             -> { ok }  I applied myself
POST   /jobs/:id/dismiss                                                  -> { ok }
POST   /jobs/:id/restore                                                  -> { ok }  dismissed/low_fit -> matched
POST   /jobs/:id/outcome       { outcome: Outcome }                       -> { ok }  manual override
PUT    /jobs/:id/cover-letter  { coverLetter: string }                    -> { ok }  edit text, re-render PDF
GET    /jobs/:id/files/:name   name = resume | cover-letter | screenshot  -> file (PDF/PNG), ?download=1 to force download

GET    /profile                        -> ProfileResponse
PUT    /profile         Profile        -> { ok }
PUT    /preferences     Preferences    -> { ok }
PUT    /answers         Answer[]       -> { ok }
GET    /documents                      -> DocumentFile[]        files found in docs/
POST   /documents/upload               multipart "file"         -> DocumentFile
POST   /profile/import  { files: { path: string, kind: DocumentKind }[] } -> { ok }  build the master profile (async run "import")

GET    /companies                      -> Company[]
POST   /companies       { url: string } | { name, ats, slug }   -> Company   (url = any careers/job link on Greenhouse, Lever or Ashby)
PATCH  /companies/:id   { active: boolean }  -> { ok }
DELETE /companies/:id                  -> { ok }
POST   /companies/suggest              -> { ok }  agent searches the web for companies to watch (async run "suggest")

GET    /insights                       -> Insights
POST   /lessons         { scope, rule } -> Lesson
PATCH  /lessons/:id     { active: boolean } -> { ok }
DELETE /lessons/:id                    -> { ok }

GET    /emails?unmatched=1             -> TrackedEmail[]
POST   /emails/:id/link { jobId: number | null } -> { ok }

GET    /settings                       -> Settings
PUT    /settings        Settings       -> { ok }
POST   /check/llm                   -> CheckResponse
POST   /check/email                    -> CheckResponse

POST   /run/:kind       kind = discover | prepare | apply | email | analyze | all  -> { ok }  (async; poll /status)
*/
