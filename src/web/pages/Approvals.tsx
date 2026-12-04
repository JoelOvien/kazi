import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ClipboardCheckIcon, ExternalLinkIcon, PenLineIcon, SendIcon } from 'lucide-react';
import { confirmApprove, useJob, useJobActions, useJobs } from '../hooks.ts';
import { fileUrl } from '../api.ts';
import { Async, Button, EmptyState, ExtButton, Muted, PageHeader, Panel, ScoreChip, StageBadge } from '../components/common.tsx';
import { ReviewBadge, ReviewIssues } from '../components/shared.tsx';
import type { JobListItem } from '../../shared/types.ts';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';

function ReadyCard({ job }: { job: JobListItem }) {
  const a = useJobActions();
  const detail = useJob(job.id);
  const [rewriting, setRewriting] = useState(false);
  const [note, setNote] = useState('');
  const [remember, setRemember] = useState(false);
  const review = detail.data?.application?.review ?? null;

  return (
    <Card className="gap-0 py-0">
      <CardHeader className="flex flex-wrap items-start justify-between gap-3 border-b py-4 [.border-b]:pb-4">
        <div className="min-w-0">
          <Link to={`/jobs/${job.id}`} className="text-base font-semibold hover:underline">
            {job.title}
          </Link>
          <div className="text-muted-foreground">
            {job.company}
            {job.location && ` · ${job.location}`}
          </div>
        </div>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            Fit <ScoreChip score={job.fit?.score} />
          </span>
          <span className="flex items-center gap-1.5">
            Review <ScoreChip score={job.reviewScore} />
          </span>
          {job.reviewPassed !== null && <ReviewBadge review={{ passed: job.reviewPassed }} />}
        </div>
      </CardHeader>

      <CardContent className="py-4">
        {detail.isPending ? (
          <div className="space-y-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </div>
        ) : detail.isError ? (
          <Muted>Could not load review details: {detail.error.message}</Muted>
        ) : review ? (
          <ReviewIssues review={review} />
        ) : (
          <Muted>No review details.</Muted>
        )}

        {rewriting && (
          <div className="mt-4 space-y-3 rounded-lg border bg-muted/40 p-4">
            <Textarea
              rows={3}
              className="field-sizing-fixed bg-background"
              placeholder="What should change? e.g. lead with the platform work, shorter cover letter"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Checkbox id={`remember-${job.id}`} checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
                <Label htmlFor={`remember-${job.id}`} className="font-normal">
                  Remember this for future applications
                </Label>
              </div>
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => setRewriting(false)}>
                  Cancel
                </Button>
                <Button
                  loading={a.prepare.isPending}
                  onClick={() =>
                    a.prepare.mutate(
                      { id: job.id, note: note.trim() || undefined, remember },
                      {
                        onSuccess: () => {
                          setRewriting(false);
                          setNote('');
                          setRemember(false);
                        },
                      },
                    )
                  }
                >
                  Rewrite application
                </Button>
              </div>
            </div>
          </div>
        )}
      </CardContent>

      <Separator />
      <CardFooter className="flex flex-wrap justify-between gap-2 py-3">
        <div className="flex flex-wrap gap-2">
          <ExtButton size="sm" href={fileUrl(job.id, 'resume')}>
            <ExternalLinkIcon /> Resume
          </ExtButton>
          <ExtButton size="sm" href={fileUrl(job.id, 'cover-letter')}>
            <ExternalLinkIcon /> Cover letter
          </ExtButton>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={() => a.dismiss.mutate(job.id)}>
            Dismiss
          </Button>
          <Button size="sm" variant="outline" onClick={() => setRewriting(!rewriting)}>
            <PenLineIcon /> Rewrite
          </Button>
          <Button
            size="sm"
            loading={a.approve.isPending && a.approve.variables === job.id}
            onClick={async () => (await confirmApprove(job.title, job.company)) && a.approve.mutate(job.id)}
          >
            <SendIcon /> Approve &amp; submit
          </Button>
        </div>
      </CardFooter>
    </Card>
  );
}

export function Approvals() {
  const jobs = useJobs('ready,preparing,approved,applying');

  return (
    <>
      <PageHeader title="Approvals" subtitle="Review what the agent wrote before anything is sent." />
      <Async q={jobs}>
        {(list) => {
          const ready = list.filter((j) => j.stage === 'ready');
          const progress = list.filter((j) => j.stage !== 'ready');
          return (
            <div className="space-y-6">
              {ready.length === 0 ? (
                <Card className="py-0">
                  <EmptyState
                    icon={ClipboardCheckIcon}
                    title="Nothing is waiting for approval"
                    hint="Prepare applications for matched jobs and they will show up here for review."
                  />
                </Card>
              ) : (
                ready.map((j) => <ReadyCard key={j.id} job={j} />)
              )}
              {progress.length > 0 && (
                <Panel title="In progress" flush>
                  <Table>
                    <TableBody>
                      {progress.map((j) => (
                        <TableRow key={j.id}>
                          <TableCell className="font-medium">
                            <Link to={`/jobs/${j.id}`} className="hover:underline">
                              {j.title}
                            </Link>
                          </TableCell>
                          <TableCell className="text-muted-foreground">{j.company}</TableCell>
                          <TableCell className="text-right">
                            <StageBadge stage={j.stage} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </Panel>
              )}
            </div>
          );
        }}
      </Async>
    </>
  );
}
