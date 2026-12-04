import { useState } from 'react';
import type { ReactNode } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeftIcon,
  CheckIcon,
  ChevronDownIcon,
  ExternalLinkIcon,
  FileTextIcon,
  ImageIcon,
  PenLineIcon,
  RotateCwIcon,
  SendIcon,
  UndoIcon,
} from 'lucide-react';
import { api, fileUrl } from '../api.ts';
import { confirmApprove, useAct, useJob, useJobActions } from '../hooks.ts';
import { confirm } from '../confirm.tsx';
import { EMAIL_CATEGORY_LABEL, MANUAL_REASON_TEXT, OUTCOME_LABEL } from '../labels.ts';
import { OUTCOMES } from '../../shared/types.ts';
import type { Application, Fit, JobDetail, Outcome } from '../../shared/types.ts';
import { fmtDate, fmtDateTime } from '../format.ts';
import {
  Async,
  Bullets,
  Button,
  Chips,
  ErrorNote,
  ExtButton,
  Labeled,
  Muted,
  OutcomeBadge,
  Panel,
  ScoreChip,
  StageBadge,
  Tag,
} from '../components/common.tsx';
import { ReviewBadge, ReviewIssues } from '../components/shared.tsx';
import { Card, CardContent } from '@/components/ui/card';
import { Button as UIButton } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';

const ELIGIBLE = { yes: ['success', 'Eligible'], no: ['danger', 'Not eligible'], unclear: ['warning', 'Unclear'] } as const;

function FitCard({ fit }: { fit: Fit }) {
  const [tone, text] = ELIGIBLE[fit.locationEligible];
  return (
    <Panel
      title="Fit assessment"
      description={[fit.roleFamily, fit.seniority].filter(Boolean).join(' · ') || undefined}
      actions={
        <>
          <Tag tone={tone}>Location: {text}</Tag>
          <ScoreChip score={fit.score} />
        </>
      }
    >
      <p>{fit.summary}</p>
      <div className="mt-5 grid gap-6 sm:grid-cols-3">
        <Labeled label="Strengths">
          <Bullets items={fit.strengths} />
        </Labeled>
        <Labeled label="Gaps">
          <Bullets items={fit.gaps} />
        </Labeled>
        <Labeled label="Dealbreakers">
          <Bullets items={fit.dealbreakers} />
        </Labeled>
      </div>
    </Panel>
  );
}

function CoverLetter({ jobId, text }: { jobId: number; text: string }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(text);
  const save = useAct((v: string) => api.saveCoverLetter(jobId, v), {
    success: 'Cover letter saved',
    onSuccess: () => setEditing(false),
  });

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <Label>Cover letter</Label>
        {!editing && (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setDraft(text);
              setEditing(true);
            }}
          >
            <PenLineIcon /> Edit
          </Button>
        )}
      </div>
      {editing ? (
        <>
          <Textarea rows={14} className="field-sizing-fixed" value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="mt-3 flex justify-end gap-2">
            <Button variant="outline" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button loading={save.isPending} onClick={() => save.mutate(draft)}>
              Save and re-render PDF
            </Button>
          </div>
        </>
      ) : (
        <p className="rounded-lg border bg-muted/40 p-4 leading-relaxed whitespace-pre-wrap">{text}</p>
      )}
    </div>
  );
}

function MaterialsCard({ jobId, app }: { jobId: number; app: Application }) {
  const review = app.review;
  return (
    <Panel
      title="Materials"
      description={review ? `${review.rounds} review round${review.rounds === 1 ? '' : 's'}` : undefined}
      actions={
        <>
          {app.files.resume && (
            <ExtButton size="sm" href={fileUrl(jobId, 'resume')}>
              <FileTextIcon /> Resume
            </ExtButton>
          )}
          {app.files.coverLetter && (
            <ExtButton size="sm" href={fileUrl(jobId, 'cover-letter')}>
              <FileTextIcon /> Cover letter
            </ExtButton>
          )}
        </>
      }
    >
      <div className="space-y-6">
        {review ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-2 text-muted-foreground">
                Review score <ScoreChip score={review.score} />
              </span>
              <ReviewBadge review={review} />
            </div>
            <ReviewIssues review={review} />
            <div className="grid gap-6 sm:grid-cols-2">
              <Labeled label="Keywords covered">
                <Chips items={review.keywordsCovered} tone="success" />
              </Labeled>
              <Labeled label="Keywords missing">
                <Chips items={review.keywordsMissing} tone="warning" />
              </Labeled>
            </div>
          </>
        ) : (
          <Muted>No review yet.</Muted>
        )}
        {app.coverLetter ? <CoverLetter key={app.coverLetter} jobId={jobId} text={app.coverLetter} /> : <Muted>No cover letter yet.</Muted>}
      </div>
    </Panel>
  );
}

function ReportCard({ jobId, app }: { jobId: number; app: Application }) {
  const r = app.report;
  if (!r) return null;
  return (
    <Panel
      title="Agent report"
      actions={
        app.files.screenshot ? (
          <ExtButton size="sm" href={fileUrl(jobId, 'screenshot')}>
            <ImageIcon /> Screenshot
          </ExtButton>
        ) : undefined
      }
    >
      <div className="space-y-5">
        <p>{r.summary}</p>
        {r.confirmationText && <p className="rounded-lg border bg-muted/40 p-3 whitespace-pre-wrap">{r.confirmationText}</p>}
        {r.answered.length > 0 && (
          <Labeled label="Questions answered">
            <dl className="divide-y rounded-lg border">
              {r.answered.map((a, i) => (
                <div key={i} className="px-3 py-2.5">
                  <dt className="font-medium">{a.question}</dt>
                  <dd className="text-muted-foreground">{a.answer}</dd>
                </div>
              ))}
            </dl>
          </Labeled>
        )}
        {r.unanswered.length > 0 && (
          <Labeled label="Questions not answered">
            <Bullets items={r.unanswered} />
          </Labeled>
        )}
      </div>
    </Panel>
  );
}

function Actions({ d }: { d: JobDetail }) {
  const a = useJobActions();
  const { job, application } = d;
  const outcome = useAct((o: Outcome) => api.setOutcome(job.id, o), { success: 'Outcome updated' });
  const id = job.id;
  const btns: ReactNode[] = [];

  const approve = async () => (await confirmApprove(job.title, job.company)) && a.approve.mutate(id);
  const retry = async () => (await confirmApprove(job.title, job.company)) && a.retry.mutate(id);
  const markApplied = async () =>
    (await confirm({ title: 'Mark as applied?', description: `"${job.title}" at ${job.company} moves to Applied.`, action: 'Mark applied' })) &&
    a.markApplied.mutate(id);

  if (job.stage === 'new' || job.stage === 'matched') {
    btns.push(
      <Button key="prepare" loading={a.prepare.isPending} onClick={() => a.prepare.mutate({ id })}>
        <FileTextIcon /> Prepare application
      </Button>,
    );
  }
  if (job.stage === 'ready') {
    btns.push(
      <Button key="approve" loading={a.approve.isPending} onClick={() => void approve()}>
        <SendIcon /> Approve &amp; submit
      </Button>,
      <Button key="rewrite" variant="outline" loading={a.prepare.isPending} onClick={() => a.prepare.mutate({ id })}>
        <PenLineIcon /> Rewrite
      </Button>,
    );
  }
  if (job.stage === 'needs_manual') {
    btns.push(
      <ExtButton key="open" variant="default" href={job.applyUrl || job.url}>
        <ExternalLinkIcon /> Open application page
      </ExtButton>,
      <Button key="done" variant="outline" onClick={() => void markApplied()}>
        <CheckIcon /> I applied
      </Button>,
      <Button key="retry" variant="outline" onClick={() => void retry()}>
        <RotateCwIcon /> Try the agent again
      </Button>,
    );
  }
  if (job.stage === 'low_fit' || job.stage === 'dismissed') {
    btns.push(
      <Button key="restore" variant="outline" onClick={() => a.restore.mutate(id)}>
        <UndoIcon /> Restore
      </Button>,
    );
  }
  if (['new', 'low_fit', 'matched', 'ready', 'needs_manual'].includes(job.stage)) {
    btns.push(
      <Button key="dismiss" variant="ghost" className="text-muted-foreground" onClick={() => a.dismiss.mutate(id)}>
        Dismiss
      </Button>,
    );
  }
  if (job.stage === 'applied' && application) {
    btns.push(
      <div key="outcome" className="flex items-center gap-2">
        <Label htmlFor="outcome" className="text-muted-foreground">
          Outcome
        </Label>
        <NativeSelect
          id="outcome"
          className="w-44"
          value={application.outcome}
          disabled={outcome.isPending}
          onChange={(e) => outcome.mutate(e.target.value as Outcome)}
        >
          {OUTCOMES.map((o) => (
            <option key={o} value={o}>
              {OUTCOME_LABEL[o]}
            </option>
          ))}
        </NativeSelect>
      </div>,
    );
  }
  if (btns.length === 0) return null;
  return <div className="mt-5 flex flex-wrap items-center gap-2">{btns}</div>;
}

const EMAIL_TONE = { rejection: 'danger', offer: 'success', interview: 'success', assessment: 'violet' } as const;

function Body({ d }: { d: JobDetail }) {
  const { job, application: app, events, emails } = d;
  const reason = app?.manualReason;
  const meta = [job.location, job.remote && 'Remote', job.salary].filter(Boolean).join(' · ');
  return (
    <div className="space-y-6">
      <Card className="py-0">
        <CardContent className="py-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="text-sm font-medium text-muted-foreground">{job.company}</div>
              <h1 className="text-2xl font-semibold tracking-tight">{job.title}</h1>
              {meta && <div className="text-muted-foreground">{meta}</div>}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-xs text-muted-foreground">
                <span>{job.source}</span>
                <span>Posted {fmtDate(job.postedAt)}</span>
                <a href={job.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-foreground hover:underline">
                  View posting <ExternalLinkIcon className="size-3" />
                </a>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {app && app.outcome !== 'none' && <OutcomeBadge outcome={app.outcome} />}
              <StageBadge stage={job.stage} />
            </div>
          </div>
          {job.lastError && (
            <div className="mt-4">
              <ErrorNote title="Last error">{job.lastError}</ErrorNote>
            </div>
          )}
          {job.stage === 'needs_manual' && (reason || app?.manualDetail) && (
            <p className="mt-4">
              {reason ? <span className="font-medium">{MANUAL_REASON_TEXT[reason]}. </span> : null}
              {app?.manualDetail}
            </p>
          )}
          {app?.appliedAt && (
            <p className="mt-3 text-muted-foreground">
              Applied {fmtDateTime(app.appliedAt)} by {app.appliedBy === 'agent' ? 'the agent' : 'me'}
            </p>
          )}
          <Actions d={d} />
        </CardContent>
      </Card>

      {job.fit ? <FitCard fit={job.fit} /> : null}
      {app && <MaterialsCard jobId={job.id} app={app} />}
      {app && <ReportCard jobId={job.id} app={app} />}

      {emails.length > 0 && (
        <Panel title="Emails" flush>
          <ul className="divide-y">
            {emails.map((e) => (
              <li key={e.id} className="space-y-1 px-6 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{e.subject}</span>
                  <Tag tone={EMAIL_TONE[e.category as keyof typeof EMAIL_TONE] ?? 'neutral'}>{EMAIL_CATEGORY_LABEL[e.category]}</Tag>
                  <span className="text-xs text-muted-foreground">{fmtDate(e.date)}</span>
                </div>
                {e.summary && <p className="text-muted-foreground">{e.summary}</p>}
                {e.statedReason && <p className="text-muted-foreground">Reason given: {e.statedReason}</p>}
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <Panel title="Timeline">
        {events.length === 0 ? (
          <Muted>No events yet.</Muted>
        ) : (
          <ol>
            {events.map((e, i) => (
              <li key={e.id} className="relative flex gap-3 pb-4 last:pb-0">
                {i < events.length - 1 && <span className="absolute top-3 bottom-0 left-[3px] w-px bg-border" />}
                <span className="relative mt-1.5 size-[7px] shrink-0 rounded-full bg-muted-foreground/40 ring-4 ring-card" />
                <div className="min-w-0 flex-1">
                  {e.message}
                  <div className="text-xs text-muted-foreground">{fmtDateTime(e.at)}</div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Panel>

      <Collapsible asChild>
        <Card className="gap-0 py-0">
          <CollapsibleTrigger className="group flex w-full items-center justify-between px-6 py-4 text-left font-semibold">
            Posting description
            <ChevronDownIcon className="size-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent>
            <p className="border-t px-6 py-4 leading-relaxed whitespace-pre-wrap">{job.description || 'No description.'}</p>
          </CollapsibleContent>
        </Card>
      </Collapsible>
    </div>
  );
}

export function JobDetailPage() {
  const id = Number(useParams().id);
  const q = useJob(id);
  return (
    <>
      <UIButton asChild variant="ghost" size="sm" className="mb-4 -ml-2 text-muted-foreground">
        <Link to="/jobs">
          <ArrowLeftIcon /> Jobs
        </Link>
      </UIButton>
      <Async q={q}>{(d) => <Body d={d} />}</Async>
    </>
  );
}
