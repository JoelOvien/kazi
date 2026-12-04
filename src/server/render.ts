import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { getDocumentProxy } from 'unpdf';
import type { Experience, Profile, TailoredResume } from '../shared/types.ts';
import { withoutPhone } from './text.ts';

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export function composeExperience(profile: Profile, resume: TailoredResume): Experience[] {
  return resume.experience.flatMap((entry) => {
    const master = profile.experience[entry.ref];
    return master ? [{ ...master, bullets: entry.bullets, technologies: entry.technologies }] : [];
  });
}

// Generated resumes never carry the phone number; cover letters still do.
function contactParts(profile: Profile, withPhone: boolean): { text: string; href?: string }[] {
  const parts: { text: string; href?: string }[] = [];
  if (profile.email) parts.push({ text: profile.email, href: `mailto:${profile.email}` });
  if (withPhone && profile.phone) parts.push({ text: profile.phone });
  for (const link of profile.links) {
    if (!link.url) continue;
    const href = /^https?:\/\//i.test(link.url) ? link.url : `https://${link.url}`;
    parts.push({ text: link.url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, ''), href });
  }
  if (profile.location) parts.push({ text: profile.location });
  return parts;
}

const contactHtml = (profile: Profile, withPhone: boolean) =>
  contactParts(profile, withPhone)
    .map((p) => (p.href ? `<a href="${esc(p.href)}">${esc(p.text)}</a>` : esc(p.text)))
    .join(' &nbsp;|&nbsp; ');

const BASE_CSS = `
  * { box-sizing: border-box; }
  body { font-family: "Helvetica Neue", Helvetica, Arial, sans-serif; font-size: 10pt; line-height: 1.4; color: #111; margin: 0; }
  a { color: inherit; text-decoration: none; }
  h1 { font-size: 20pt; line-height: 1.15; margin: 0; letter-spacing: -0.01em; }
  .headline { font-size: 11pt; font-weight: 600; color: #333; margin-top: 3px; }
  .contact { font-size: 9pt; color: #444; margin-top: 5px; }
`;

export function scrubPhone(resume: TailoredResume, phone: string): TailoredResume {
  const s = (text: string) => withoutPhone(text, phone);
  return {
    headline: s(resume.headline),
    summary: s(resume.summary),
    experience: resume.experience.map((e) => ({ ...e, bullets: e.bullets.map(s), technologies: e.technologies.map(s) })),
    skills: resume.skills.map((g) => ({ category: s(g.category), items: g.items.map(s) })),
    projects: resume.projects.map((p) => ({ name: s(p.name), description: s(p.description), url: s(p.url) })),
    achievements: resume.achievements.map(s),
  };
}

export function resumeHtml(profile: Profile, tailored: TailoredResume, paper: string): string {
  const resume = scrubPhone(tailored, profile.phone);
  const section = (title: string, body: string) => (body ? `<h2>${title}</h2>${body}` : '');
  const experience = composeExperience(profile, resume)
    .map(
      (e) => `
      <div class="entry">
        <div class="row"><span class="org">${esc(e.company)}</span><span class="meta">${esc(e.location)}</span></div>
        <div class="row"><span class="title">${esc(e.title)}</span><span class="meta">${esc(e.start)}${e.end ? ` – ${esc(e.end)}` : ''}</span></div>
        <ul>${e.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
        ${e.technologies.length ? `<div class="tech"><b>Technologies:</b> ${esc(e.technologies.join(', '))}</div>` : ''}
      </div>`,
    )
    .join('');
  const skills = resume.skills
    .filter((g) => g.items.length)
    .map((g) => `<div class="skill"><b>${esc(g.category)}:</b> ${esc(g.items.join(', '))}</div>`)
    .join('');
  const projects = resume.projects
    .map((p) => `<div class="skill"><b>${esc(p.name)}</b>${p.description ? `: ${esc(p.description)}` : ''}${p.url ? ` <span class="meta">(${esc(p.url.replace(/^https?:\/\//i, ''))})</span>` : ''}</div>`)
    .join('');
  const achievements = resume.achievements.length ? `<ul>${resume.achievements.map((a) => `<li>${esc(a)}</li>`).join('')}</ul>` : '';
  const education = profile.education
    .map(
      (e) =>
        `<div class="row"><span><b>${esc(e.degree)}</b>${e.school ? `, ${esc(e.school)}` : ''}${e.location ? `, ${esc(e.location)}` : ''}</span><span class="meta">${esc([e.start, e.end].filter(Boolean).join(' – '))}</span></div>`,
    )
    .join('');

  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(profile.name)} - Resume</title><style>
  @page { size: ${paper}; margin: 13mm 15mm; }
  ${BASE_CSS}
  h2 { font-size: 9.5pt; text-transform: uppercase; letter-spacing: 0.09em; border-bottom: 1px solid #222; padding-bottom: 2px; margin: 13px 0 6px; break-after: avoid; }
  p { margin: 0; }
  .entry { margin-bottom: 9px; }
  .row { display: flex; justify-content: space-between; gap: 12px; break-after: avoid; }
  .org { font-weight: 700; }
  .title { font-weight: 600; font-style: italic; }
  .meta { color: #444; white-space: nowrap; font-size: 9.5pt; }
  ul { margin: 3px 0 0; padding-left: 15px; }
  li { margin-bottom: 1.5px; }
  .tech { font-size: 9pt; color: #333; margin-top: 3px; }
  .skill { margin-bottom: 2px; }
  </style></head><body>
  <h1>${esc(profile.name)}</h1>
  <div class="headline">${esc(resume.headline)}</div>
  <div class="contact">${contactHtml(profile, false)}</div>
  ${section('Summary', resume.summary ? `<p>${esc(resume.summary)}</p>` : '')}
  ${section('Experience', experience)}
  ${section('Skills', skills)}
  ${section('Projects', projects)}
  ${section('Recognition', achievements)}
  ${section('Education', education)}
  </body></html>`;
}

export function coverLetterHtml(profile: Profile, letter: string, paper: string, date = new Date()): string {
  const paragraphs = letter
    .trim()
    .split(/\n\s*\n/)
    .map((p) => `<p>${esc(p.trim()).replace(/\n/g, '<br>')}</p>`)
    .join('');
  const dated = date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(profile.name)} - Cover Letter</title><style>
  @page { size: ${paper}; margin: 22mm 22mm; }
  ${BASE_CSS}
  body { font-size: 11pt; line-height: 1.5; }
  .date { margin: 22px 0 18px; color: #333; }
  p { margin: 0 0 12px; }
  </style></head><body>
  <h1>${esc(profile.name)}</h1>
  <div class="contact">${contactHtml(profile, true)}</div>
  <div class="date">${dated}</div>
  ${paragraphs}
  </body></html>`;
}

export function resumeText(profile: Profile, tailored: TailoredResume): string {
  const resume = scrubPhone(tailored, profile.phone);
  const lines = [profile.name, resume.headline, contactParts(profile, false).map((p) => p.text).join(' | '), '', 'SUMMARY', resume.summary, '', 'EXPERIENCE'];
  for (const e of composeExperience(profile, resume)) {
    lines.push(`${e.company} | ${e.title} | ${e.location} | ${e.start} – ${e.end}`);
    lines.push(...e.bullets.map((b) => `- ${b}`));
    if (e.technologies.length) lines.push(`Technologies: ${e.technologies.join(', ')}`);
    lines.push('');
  }
  lines.push('SKILLS', ...resume.skills.map((g) => `${g.category}: ${g.items.join(', ')}`), '');
  if (resume.projects.length) lines.push('PROJECTS', ...resume.projects.map((p) => `${p.name}: ${p.description} ${p.url}`.trim()), '');
  if (resume.achievements.length) lines.push('RECOGNITION', ...resume.achievements.map((a) => `- ${a}`), '');
  lines.push('EDUCATION', ...profile.education.map((e) => `${e.degree}, ${e.school}, ${e.location} (${e.start} – ${e.end})`));
  return lines.join('\n');
}

export async function renderPdfs(docs: { html: string; path: string }[]): Promise<void> {
  const browser = await chromium.launch({ channel: process.env.KAZI_BROWSER_CHANNEL || 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    for (const doc of docs) {
      await page.setContent(doc.html, { waitUntil: 'load' });
      await page.pdf({ path: doc.path, preferCSSPageSize: true, printBackground: true });
    }
  } finally {
    await browser.close();
  }
}

export async function pdfPageCount(path: string): Promise<number> {
  const pdf = await getDocumentProxy(new Uint8Array(readFileSync(path)));
  return pdf.numPages;
}
