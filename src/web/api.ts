import type {
  Answer,
  CheckResponse,
  Company,
  DocumentFile,
  DocumentKind,
  Insights,
  JobDetail,
  JobEvent,
  JobListItem,
  Lesson,
  LessonScope,
  Outcome,
  Preferences,
  Profile,
  ProfileResponse,
  Settings,
  StatusResponse,
  TrackedEmail,
} from '../shared/types.ts';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type Ok = { ok: boolean };

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  if (method !== 'GET') headers['X-Kazi'] = '1';
  let payload: BodyInit | undefined;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res: Response;
  try {
    res = await fetch(`/api${path}`, { method, headers, body: payload });
  } catch {
    throw new ApiError('Cannot reach the Kazi server', 0);
  }

  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }

  if (!res.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof data.error === 'string'
        ? data.error
        : res.status >= 500
          ? `The Kazi server is not responding (HTTP ${res.status})`
          : `Request failed (HTTP ${res.status})`;
    throw new ApiError(message, res.status);
  }
  return data as T;
}

const get = <T>(path: string) => request<T>('GET', path);
const post = <T>(path: string, body?: unknown) => request<T>('POST', path, body);
const put = <T>(path: string, body: unknown) => request<T>('PUT', path, body);
const patch = <T>(path: string, body: unknown) => request<T>('PATCH', path, body);
const del = <T>(path: string) => request<T>('DELETE', path);

export type NewJob = { url: string; company: string; title: string; description: string; location: string };
export type FileName = 'resume' | 'cover-letter' | 'screenshot';

export const fileUrl = (id: number, name: FileName, download = false) =>
  `/api/jobs/${id}/files/${name}${download ? '?download=1' : ''}`;

export const api = {
  status: () => get<StatusResponse>('/status'),
  events: (limit = 50) => get<JobEvent[]>(`/events?limit=${limit}`),

  jobs: (stage?: string, q?: string) => {
    const p = new URLSearchParams();
    if (stage) p.set('stage', stage);
    if (q) p.set('q', q);
    const s = p.toString();
    return get<JobListItem[]>(`/jobs${s ? `?${s}` : ''}`);
  },
  job: (id: number) => get<JobDetail>(`/jobs/${id}`),
  addJob: (b: NewJob) => post<{ id: number }>('/jobs', b),
  prepare: (id: number, b: { note?: string; remember?: boolean } = {}) => post<Ok>(`/jobs/${id}/prepare`, b),
  approve: (id: number) => post<Ok>(`/jobs/${id}/approve`),
  retryApply: (id: number) => post<Ok>(`/jobs/${id}/retry-apply`),
  markApplied: (id: number) => post<Ok>(`/jobs/${id}/mark-applied`),
  dismiss: (id: number) => post<Ok>(`/jobs/${id}/dismiss`),
  restore: (id: number) => post<Ok>(`/jobs/${id}/restore`),
  setOutcome: (id: number, outcome: Outcome) => post<Ok>(`/jobs/${id}/outcome`, { outcome }),
  saveCoverLetter: (id: number, coverLetter: string) => put<Ok>(`/jobs/${id}/cover-letter`, { coverLetter }),

  profile: () => get<ProfileResponse>('/profile'),
  saveProfile: (p: Profile) => put<Ok>('/profile', p),
  savePreferences: (p: Preferences) => put<Ok>('/preferences', p),
  saveAnswers: (a: Answer[]) => put<Ok>('/answers', a),
  documents: () => get<DocumentFile[]>('/documents'),
  upload: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return post<DocumentFile>('/documents/upload', fd);
  },
  importProfile: (files: { path: string; kind: DocumentKind }[]) => post<Ok>('/profile/import', { files }),

  companies: () => get<Company[]>('/companies'),
  addCompany: (url: string) => post<Company>('/companies', { url }),
  setCompanyActive: (id: number, active: boolean) => patch<Ok>(`/companies/${id}`, { active }),
  deleteCompany: (id: number) => del<Ok>(`/companies/${id}`),
  suggestCompanies: () => post<Ok>('/companies/suggest'),

  insights: () => get<Insights>('/insights'),
  addLesson: (scope: LessonScope, rule: string) => post<Lesson>('/lessons', { scope, rule }),
  setLessonActive: (id: number, active: boolean) => patch<Ok>(`/lessons/${id}`, { active }),
  deleteLesson: (id: number) => del<Ok>(`/lessons/${id}`),

  emails: (unmatched = false) => get<TrackedEmail[]>(`/emails${unmatched ? '?unmatched=1' : ''}`),
  linkEmail: (id: number, jobId: number | null) => post<Ok>(`/emails/${id}/link`, { jobId }),

  settings: () => get<Settings>('/settings'),
  saveSettings: (s: Settings) => put<Ok>('/settings', s),
  checkLlm: () => post<CheckResponse>('/check/llm'),
  checkEmail: () => post<CheckResponse>('/check/email'),

  run: (kind: string) => post<Ok>(`/run/${kind}`),
};
