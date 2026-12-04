import type { Preferences, Profile, TailoredResume } from '../src/shared/types.ts';
import type { RawJob } from '../src/server/store.ts';

export const prefs = (over: Partial<Preferences> = {}): Preferences => ({
  targetTitles: [],
  keywords: [],
  excludeKeywords: [],
  excludeCompanies: [],
  neverMention: [],
  basedIn: '',
  remoteOnly: false,
  acceptableLocations: '',
  workAuthorization: '',
  salaryExpectation: '',
  notes: '',
  ...over,
});

export const rawJob = (over: Partial<RawJob> = {}): RawJob => ({
  source: 'test',
  externalId: 'x1',
  company: 'Acme',
  title: 'Backend Engineer',
  location: 'Remote',
  remote: true,
  url: 'https://example.com/job/1',
  applyUrl: 'https://example.com/job/1/apply',
  description: 'Build things.',
  salary: null,
  postedAt: null,
  ...over,
});

export const profile = (over: Partial<Profile> = {}): Profile => ({
  name: 'Jane Doe',
  headline: 'Engineer',
  email: 'jane@example.com',
  phone: '123',
  location: 'Berlin',
  links: [],
  summary: 'Builds backend systems.',
  experience: [
    { company: 'Initech', title: 'Senior Engineer', location: 'Berlin', start: '2020', end: '2024', bullets: ['Did stuff'], technologies: ['TypeScript', 'PostgreSQL'] },
    { company: 'Hooli', title: 'Engineer', location: 'Remote', start: '2017', end: '2020', bullets: ['Did more'], technologies: ['Python'] },
  ],
  education: [{ school: 'MIT', degree: 'BSc', location: 'Boston', start: '2013', end: '2017' }],
  skills: [{ category: 'Languages', items: ['TypeScript', 'Python'] }],
  projects: [{ name: 'Widget Tracker', description: 'A tracker', url: '' }],
  achievements: [],
  voiceNotes: '',
  ...over,
});

export const resume = (over: Partial<TailoredResume> = {}): TailoredResume => ({
  headline: 'Backend Engineer',
  summary: 'Summary',
  experience: [],
  skills: [],
  projects: [],
  achievements: [],
  ...over,
});
