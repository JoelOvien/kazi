import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

process.env.KAZI_DATA_DIR = mkdtempSync(join(tmpdir(), 'kazi-test-data-'));
process.env.KAZI_DOCS_DIR = mkdtempSync(join(tmpdir(), 'kazi-test-docs-'));
