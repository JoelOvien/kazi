import type { RunKind, Stage } from '../shared/types.ts';
import { analyze } from './agents/analyst.ts';
import { applyJob } from './agents/applier.ts';
import { discover, suggestCompanies } from './agents/scout.ts';
import { emailConfig, syncEmail } from './agents/tracker.ts';
import { prepareJob } from './agents/writer.ts';
import { LlmLimitError } from './llm.ts';
import { importProfile } from './profile.ts';
import { addEvent, finishRun, getJob, getProfile, getSettings, jobsInStage, kvGet, kvSet, now, startRun, updateRun } from './store.ts';
import { errorMessage } from './text.ts';
import type { DocumentKind } from '../shared/types.ts';

type Progress = (message: string) => void;

const active = new Map<RunKind, Promise<void>>();

function launch(kind: RunKind, label: string, task: (progress: Progress) => Promise<string>): Promise<void> {
  const running = active.get(kind);
  if (running) return running;
  const runId = startRun(kind, label);
  const promise = task((m) => updateRun(runId, m))
    .then(
      (summary) => void finishRun(runId, 'done', summary),
      (err) => {
        finishRun(runId, 'failed', errorMessage(err));
        addEvent(null, 'error', `${label} failed: ${errorMessage(err)}`);
      },
    )
    .finally(() => active.delete(kind));
  active.set(kind, promise);
  return promise;
}

type Item = { id: number; expected: Stage; note?: string };
type Queue = { enqueue: (items: Item[]) => Promise<void> };

function makeQueue(
  kind: 'prepare' | 'apply',
  label: string,
  concurrency: number,
  work: (item: Item, progress: Progress) => Promise<Stage>,
  onDone: (jobId: number, stage: Stage) => void,
): Queue {
  const pending: Item[] = [];
  let drain: Promise<void> | null = null;

  async function run(): Promise<void> {
    const runId = startRun(kind, label);
    const tally = new Map<string, number>();
    let failed = 0;
    let stopped = '';
    const worker = async () => {
      while (pending.length && !stopped) {
        const item = pending.shift()!;
        // The job may have been dismissed, applied by hand or otherwise moved on while it waited.
        if (getJob(item.id)?.stage !== item.expected) {
          tally.set('skipped', (tally.get('skipped') ?? 0) + 1);
          continue;
        }
        try {
          const stage = await work(item, (m) => updateRun(runId, m));
          tally.set(stage, (tally.get(stage) ?? 0) + 1);
          onDone(item.id, stage);
        } catch (err) {
          failed++;
          addEvent(item.id, 'error', errorMessage(err));
          if (err instanceof LlmLimitError) {
            stopped = errorMessage(err);
            pending.length = 0;
          }
        }
      }
    };
    await Promise.all(Array.from({ length: concurrency }, worker));
    const parts = [...tally].map(([stage, n]) => `${n} ${stage.replace('_', ' ')}`);
    if (failed) parts.push(`${failed} failed`);
    finishRun(runId, stopped || (failed && !tally.size) ? 'failed' : 'done', stopped || parts.join(', ') || 'Nothing to do');
  }

  const kick = () => {
    if (drain || !pending.length) return;
    drain = run().finally(() => {
      drain = null;
      kick();
    });
  };

  return {
    enqueue(items) {
      for (const item of items) {
        const queued = pending.find((p) => p.id === item.id);
        if (queued) Object.assign(queued, item);
        else pending.push(item);
      }
      kick();
      return drain ?? Promise.resolve();
    },
  };
}

const applyQueue = makeQueue('apply', 'Submitting approved applications', 1, (item, progress) => applyJob(item.id, progress), () => {});

const prepareQueue = makeQueue(
  'prepare',
  'Preparing applications',
  2,
  (item, progress) => prepareJob(item.id, item.note, progress),
  (id, stage) => {
    if (stage === 'approved') void applyQueue.enqueue([{ id, expected: 'approved' }]);
  },
);

export function enqueuePrepare(job: { id: number; stage: Stage }, note?: string): Promise<void> {
  return prepareQueue.enqueue([{ id: job.id, expected: job.stage, note: note?.trim() || undefined }]);
}

export const enqueueApply = (jobId: number) => applyQueue.enqueue([{ id: jobId, expected: 'approved' }]);

function prepareBatch(): Promise<void> {
  const top = jobsInStage('matched')
    .sort((a, b) => (b.fit?.score ?? 0) - (a.fit?.score ?? 0))
    .slice(0, getSettings().maxPreparePerRun);
  if (!top.length) {
    finishRun(startRun('prepare', 'Preparing applications'), 'done', 'No matched jobs waiting to be prepared');
    return Promise.resolve();
  }
  return prepareQueue.enqueue(top.map((j) => ({ id: j.id, expected: 'matched' as const })));
}

function applyApproved(): Promise<void> {
  const approved = jobsInStage('approved');
  if (!approved.length) {
    finishRun(startRun('apply', 'Submitting approved applications'), 'done', 'No approved applications waiting');
    return Promise.resolve();
  }
  return applyQueue.enqueue(approved.map((j) => ({ id: j.id, expected: 'approved' as const })));
}

export const runImport = (files: { path: string; kind: DocumentKind }[]) => launch('import', 'Building the master profile', (p) => importProfile(files, p));
export const runSuggest = () => launch('suggest', 'Finding companies to watch', suggestCompanies);

let everything: Promise<void> | null = null;

function runAll(): Promise<void> {
  everything ??= (async () => {
    await launch('discover', 'Finding jobs', discover);
    await prepareBatch();
    await applyApproved();
    if (emailConfig()) await launch('email', 'Syncing email', syncEmail);
    await launch('analyze', 'Analyzing outcomes', analyze);
  })().finally(() => {
    everything = null;
  });
  return everything;
}

export function run(kind: string): boolean {
  switch (kind) {
    case 'discover':
      void launch('discover', 'Finding jobs', discover);
      return true;
    case 'prepare':
      void prepareBatch();
      return true;
    case 'apply':
      void applyApproved();
      return true;
    case 'email':
      void launch('email', 'Syncing email', syncEmail);
      return true;
    case 'analyze':
      void launch('analyze', 'Analyzing outcomes', analyze);
      return true;
    case 'all':
      void runAll();
      return true;
    default:
      return false;
  }
}

export function startScheduler(): void {
  setInterval(() => {
    const hours = getSettings().scheduleHours;
    if (!hours || !getProfile()) return;
    const last = kvGet<string | null>('lastScheduledRun', null);
    if (last && Date.now() - new Date(last).getTime() < hours * 3600_000) return;
    kvSet('lastScheduledRun', now());
    void runAll();
  }, 60_000);
}
