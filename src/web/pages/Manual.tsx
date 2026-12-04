import { Link } from 'react-router-dom';
import { CheckIcon, CopyIcon, DownloadIcon, ExternalLinkIcon, HandIcon, InfoIcon, RotateCwIcon } from 'lucide-react';
import { confirmApprove, useJob, useJobActions, useJobs } from '../hooks.ts';
import { fileUrl } from '../api.ts';
import { toast } from '../toast.ts';
import { confirm } from '../confirm.tsx';
import { MANUAL_REASON_TEXT } from '../labels.ts';
import type { JobListItem } from '../../shared/types.ts';
import { Async, Button, EmptyState, ExtButton, Labeled, PageHeader, Tag } from '../components/common.tsx';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Separator } from '@/components/ui/separator';

function ManualCard({ job }: { job: JobListItem }) {
  const a = useJobActions();
  const detail = useJob(job.id);
  const app = detail.data?.application ?? null;
  const reason = app?.manualReason ?? job.manualReason;
  const unanswered = app?.report?.unanswered ?? [];
  const coverLetter = app?.coverLetter ?? null;
  const hasResume = !app || app.files.resume !== null;
  const hasLetter = !app || app.files.coverLetter !== null;

  const copy = async () => {
    if (!coverLetter) return;
    try {
      await navigator.clipboard.writeText(coverLetter);
      toast('Cover letter copied');
    } catch {
      toast('Could not copy to the clipboard', 'error');
    }
  };

  const markApplied = async () => {
    const ok = await confirm({ title: 'Mark as applied?', description: `"${job.title}" at ${job.company} moves to Applied.`, action: 'Mark applied' });
    if (ok) a.markApplied.mutate(job.id);
  };

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="flex flex-wrap items-start justify-between gap-2 border-b py-4 [.border-b]:pb-4">
        <div className="min-w-0">
          <Link to={`/jobs/${job.id}`} className="text-base font-semibold hover:underline">
            {job.title}
          </Link>
          <div className="text-muted-foreground">{job.company}</div>
        </div>
        {reason && <Tag tone="danger">{MANUAL_REASON_TEXT[reason]}</Tag>}
      </CardHeader>

      <CardContent className="space-y-4 py-4">
        {app?.manualDetail && <p>{app.manualDetail}</p>}

        {unanswered.length > 0 && (
          <Labeled label="Questions the agent could not answer">
            <ul className="list-disc space-y-0.5 pl-4 marker:text-muted-foreground">
              {unanswered.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ul>
          </Labeled>
        )}

        {reason === 'unanswerable_question' && (
          <Alert className="border-indigo-200 bg-indigo-50/60 dark:border-indigo-500/30 dark:bg-indigo-500/10">
            <InfoIcon className="text-indigo-600 dark:text-indigo-400" />
            <AlertDescription className="text-foreground">
              <p>
                Add answers under{' '}
                <Link to="/profile" className="font-medium underline underline-offset-4">
                  Profile, Screening answers
                </Link>
                , then choose Try the agent again.
              </p>
            </AlertDescription>
          </Alert>
        )}

        <div className="flex flex-wrap gap-2">
          <ExtButton variant="default" href={job.applyUrl || job.url}>
            <ExternalLinkIcon /> Open application page
          </ExtButton>
          {hasResume && (
            <ExtButton href={fileUrl(job.id, 'resume', true)} target="_self">
              <DownloadIcon /> Resume
            </ExtButton>
          )}
          {hasLetter && (
            <ExtButton href={fileUrl(job.id, 'cover-letter', true)} target="_self">
              <DownloadIcon /> Cover letter
            </ExtButton>
          )}
          {coverLetter && (
            <Button variant="outline" onClick={() => void copy()}>
              <CopyIcon /> Copy letter text
            </Button>
          )}
        </div>
      </CardContent>

      <Separator />
      <CardFooter className="flex flex-wrap justify-end gap-2 py-3">
        <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => a.dismiss.mutate(job.id)}>
          Dismiss
        </Button>
        <Button
          size="sm"
          variant="outline"
          loading={a.retry.isPending && a.retry.variables === job.id}
          onClick={async () => (await confirmApprove(job.title, job.company)) && a.retry.mutate(job.id)}
        >
          <RotateCwIcon /> Try the agent again
        </Button>
        <Button size="sm" loading={a.markApplied.isPending && a.markApplied.variables === job.id} onClick={() => void markApplied()}>
          <CheckIcon /> I applied
        </Button>
      </CardFooter>
    </Card>
  );
}

export function Manual() {
  const jobs = useJobs('needs_manual');
  return (
    <>
      <PageHeader title="Needs you" subtitle="Applications the agent could not or should not submit. Finish them by hand." />
      <Async q={jobs}>
        {(list) =>
          list.length === 0 ? (
            <Card className="py-0">
              <EmptyState icon={HandIcon} title="Nothing needs you right now" hint="Applications the agent gets stuck on will land here." />
            </Card>
          ) : (
            <div className="space-y-4">
              {list.map((j) => (
                <ManualCard key={j.id} job={j} />
              ))}
            </div>
          )
        }
      </Async>
    </>
  );
}
