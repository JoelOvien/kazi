import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { basename, extname, join, relative, resolve, sep } from 'node:path';
import mammoth from 'mammoth';
import { extractText } from 'unpdf';
import { z } from 'zod';
import { ProfileSchema } from '../shared/types.ts';
import type { DocumentFile, DocumentKind, Profile } from '../shared/types.ts';
import { runLlm } from './llm.ts';
import { DOCS_DIR } from './paths.ts';
import { resumeText } from './render.ts';
import { addEvent, getApplication, getPreferences, getProfile, getSettings, jobsInStage, kvGet, kvSet, setPreferences, setProfile, setStage } from './store.ts';
import { clip, mentions, withoutSentencesMentioning } from './text.ts';

const EXTENSIONS = new Set(['.pdf', '.docx', '.txt', '.md']);

function guessKind(path: string): DocumentKind {
  if (/cover/i.test(path)) return 'cover_letter';
  if (/resume|résumé|\bcv\b|curriculum/i.test(path)) return 'resume';
  return 'other';
}

export function listDocuments(): DocumentFile[] {
  const imported = new Set(kvGet<string[]>('importedDocs', []));
  const found: DocumentFile[] = [];
  const walk = (dir: string) => {
    let entries: string[];
    try {
      entries = readdirSync(dir);
    } catch {
      return;
    }
    for (const name of entries.sort()) {
      if (name.startsWith('.')) continue;
      const abs = join(dir, name);
      const stat = statSync(abs);
      if (stat.isDirectory()) walk(abs);
      else if (EXTENSIONS.has(extname(name).toLowerCase())) {
        const path = relative(DOCS_DIR, abs);
        found.push({ path, kind: guessKind(path), size: stat.size, imported: imported.has(path) });
      }
    }
  };
  walk(DOCS_DIR);
  return found;
}

function resolveDoc(relPath: string): string {
  const abs = resolve(DOCS_DIR, relPath);
  if (!abs.startsWith(DOCS_DIR + sep) || !EXTENSIONS.has(extname(abs).toLowerCase())) throw new Error(`Not a document in docs/: ${relPath}`);
  return abs;
}

async function readDocument(abs: string): Promise<string> {
  const ext = extname(abs).toLowerCase();
  if (ext === '.pdf') {
    const { text } = await extractText(new Uint8Array(readFileSync(abs)), { mergePages: true });
    return text;
  }
  if (ext === '.docx') return (await mammoth.extractRawText({ path: abs })).value;
  return readFileSync(abs, 'utf8');
}

export function saveUpload(filename: string, data: Uint8Array): DocumentFile {
  const ext = extname(filename).toLowerCase();
  if (!EXTENSIONS.has(ext)) throw new Error('Upload a PDF, DOCX, TXT or MD file.');
  const safe = basename(filename).replace(/[^\p{L}\p{N}._ -]+/gu, '_');
  mkdirSync(DOCS_DIR, { recursive: true });
  writeFileSync(join(DOCS_DIR, safe), data);
  return { path: safe, kind: guessKind(safe), size: data.byteLength, imported: false };
}

const IMPORT_SYSTEM = `You build a master career profile for one person from their own documents: several versions of their resume and their past cover letters. Other agents will tailor job applications from this profile and are forbidden from using any fact that is not in it, so it must be complete and exact.

- Merge every version into the union of the facts. Keep every distinct accomplishment, metric, technology, employer and project that appears in any document; do not drop detail for brevity. Where versions phrase the same accomplishment differently, keep the most specific wording. Where they conflict (two different user counts, say), prefer the more recently modified document.
- Cover letters often mention work the resumes leave out, such as contract roles, recent projects or articles. Capture those facts as well: as experience entries when enough is known, otherwise as achievements.
- Never invent or infer. Use an empty string or empty list where the documents are silent. Keep dates as the documents write them ("Dec 2021", "Present").
- experience: most recent first; one accomplishment per bullet; technologies are the tools named for that role.
- achievements: recognition, awards, publications, talks, press.
- voiceNotes: a short paragraph on how this person writes in their cover letters (tone, sentence length, how they open and close, what they emphasize, phrases they favour), so another writer can match their voice.
- suggestedPreferences: the target titles the documents imply, where the person is based, whether they work only remotely, and keywords. Keywords are four to six single terms that identify the kind of role (for a mobile engineer: flutter, mobile, ios, android), most distinctive first. They are used to search job boards and to discard postings whose title contains none of them, so leave out industries, generic words and secondary skills.`;

export function withoutExcluded(profile: Profile, names: string[]): Profile {
  if (!names.length) return profile;
  const clean = (text: string) => mentions(text, names).length === 0;
  return {
    ...profile,
    summary: withoutSentencesMentioning(profile.summary, names),
    voiceNotes: withoutSentencesMentioning(profile.voiceNotes, names),
    experience: profile.experience.filter((e) => clean(e.company)).map((e) => ({ ...e, bullets: e.bullets.filter(clean) })),
    projects: profile.projects.filter((p) => clean(`${p.name} ${p.description}`)),
    achievements: profile.achievements.filter(clean),
  };
}

// The never-mention list is the single control: saving it removes matching entries from the
// profile, and anything already prepared that mentions them is sent back to be written again.
export function applyNeverMention(names: string[]): void {
  const profile = getProfile();
  if (!profile || !names.length) return;
  for (const job of [...jobsInStage('ready'), ...jobsInStage('approved'), ...jobsInStage('needs_manual')]) {
    const application = getApplication(job.id);
    if (!application?.resume) continue;
    const found = mentions(`${resumeText(profile, application.resume)}\n${application.coverLetter ?? ''}`, names);
    if (!found.length) continue;
    const note = `The prepared documents mention ${found.join(', ')}, which you asked to leave out. Prepare this application again.`;
    setStage(job.id, job.stage === 'needs_manual' ? 'needs_manual' : 'matched', note);
    addEvent(job.id, 'profile', note);
  }
  setProfile(withoutExcluded(profile, names));
}

const ImportSchema = z.object({
  profile: ProfileSchema,
  suggestedPreferences: z.object({
    targetTitles: z.array(z.string()),
    keywords: z.array(z.string()),
    basedIn: z.string(),
    remoteOnly: z.boolean(),
  }),
});

export async function importProfile(files: { path: string; kind: DocumentKind }[], progress: (m: string) => void): Promise<string> {
  const selected = files.filter((f) => f.kind !== 'other');
  if (!selected.some((f) => f.kind === 'resume')) throw new Error('Select at least one resume to build the profile from.');

  progress(`Reading ${selected.length} documents`);
  const docs = [];
  for (const file of selected) {
    const abs = resolveDoc(file.path);
    const text = (await readDocument(abs)).trim();
    if (text) docs.push({ ...file, text, modified: statSync(abs).mtime });
  }
  if (!docs.length) throw new Error('No readable text found in the selected documents.');

  const neverMention = getPreferences().neverMention;
  progress('Building the master profile');
  const out = await runLlm({
    agent: 'import',
    system: IMPORT_SYSTEM,
    prompt: [
      ...docs.map((d) => `<document path="${d.path}" kind="${d.kind}" modified="${d.modified.toISOString().slice(0, 10)}">\n${d.text}\n</document>`),
      neverMention.length ? `Leave these out of the profile entirely, as employers, projects, achievements and in the summary: ${neverMention.join('; ')}.` : '',
    ]
      .filter(Boolean)
      .join('\n\n'),
    schema: ImportSchema,
    model: getSettings().model,
    timeoutMs: 10 * 60_000,
  });

  setProfile(withoutExcluded(out.profile, neverMention));
  kvSet('importedDocs', selected.map((f) => f.path));
  kvSet(
    'sampleLetters',
    docs
      .filter((d) => d.kind === 'cover_letter')
      .sort((a, b) => b.modified.getTime() - a.modified.getTime())
      .slice(0, 3)
      .map((d) => clip(d.text, 3500)),
  );

  const prefs = getPreferences();
  if (!prefs.targetTitles.length && !prefs.keywords.length) {
    const s = out.suggestedPreferences;
    setPreferences({ ...prefs, targetTitles: s.targetTitles, keywords: s.keywords, basedIn: prefs.basedIn || s.basedIn, remoteOnly: s.remoteOnly });
  }
  addEvent(null, 'profile', `Built the master profile from ${docs.length} documents`);
  return `Profile built from ${docs.length} documents: ${out.profile.experience.length} roles, ${out.profile.skills.reduce((n, g) => n + g.items.length, 0)} skills`;
}

export const sampleLetters = () => kvGet<string[]>('sampleLetters', []).map((letter) => withoutSentencesMentioning(letter, getPreferences().neverMention));
