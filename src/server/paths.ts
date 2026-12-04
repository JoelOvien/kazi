import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const ROOT = resolve(import.meta.dirname, '../..');
export const DATA_DIR = process.env.KAZI_DATA_DIR ? resolve(process.env.KAZI_DATA_DIR) : join(ROOT, 'data');
export const DOCS_DIR = process.env.KAZI_DOCS_DIR ? resolve(process.env.KAZI_DOCS_DIR) : join(ROOT, 'docs');
export const BROWSER_PROFILE_DIR = join(DATA_DIR, 'browser-profile');

export function appDir(jobId: number): string {
  const dir = join(DATA_DIR, 'applications', String(jobId));
  mkdirSync(dir, { recursive: true });
  return dir;
}
