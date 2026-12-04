import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import {
  ActivityIcon,
  ArrowRightIcon,
  BarChart3Icon,
  CalendarCheckIcon,
  ClipboardCheckIcon,
  FileTextIcon,
  HandIcon,
  MailIcon,
  PartyPopperIcon,
  PlayIcon,
  SearchIcon,
  SendIcon,
  SparklesIcon,
  TargetIcon,
  XCircleIcon,
} from 'lucide-react';
import { api } from '../api.ts';
import { useAct, useEvents, useStatus } from '../hooks.ts';
import { RUN_LABEL } from '../labels.ts';
import { fmtDateTime, timeAgo } from '../format.ts';
import { Async, Button, EmptyState, ErrorState, Loading, Muted, PageHeader, Panel, StatusBadge } from '../components/common.tsx';
import type { RunKind } from '../../shared/types.ts';
import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button as UIButton } from '@/components/ui/button';
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';

const RUN_BUTTONS: { kind: RunKind; label: string; icon: LucideIcon }[] = [
  { kind: 'discover', label: 'Find jobs', icon: SearchIcon },
  { kind: 'prepare', label: 'Prepare applications', icon: FileTextIcon },
  { kind: 'apply', label: 'Submit approved', icon: SendIcon },
  { kind: 'email', label: 'Sync email', icon: MailIcon },
  { kind: 'analyze', label: 'Analyze outcomes', icon: BarChart3Icon },
];

function Stat({
  label,
  value,
  to,
  icon: Icon,
  highlight,
}: {
  label: string;
  value: number;
  to: string;
  icon: LucideIcon;
  highlight?: string;
}) {
  return (
    <Link to={to} className="group">
      <Card className="gap-0 py-0 transition-colors group-hover:border-foreground/20 group-hover:bg-accent/40">
        <div className="flex items-start justify-between p-4">
          <div className="space-y-1">
            <div className="text-sm text-muted-foreground">{label}</div>
            <div className={cn('text-3xl font-semibold tracking-tight tabular-nums', value > 0 && highlight)}>{value}</div>
          </div>
          <Icon className="hidden size-4 text-muted-foreground sm:block" />
        </div>
      </Card>
    </Link>
  );
}

const RUN_TONE = { running: 'progress', done: 'success', failed: 'danger' } as const;

export function Overview() {
  const status = useStatus();
  const events = useEvents(30);
  const run = useAct((kind: string) => api.run(kind), { success: 'Started' });

  if (status.isPending) return <Loading />;
  if (status.isError) return <ErrorState error={status.error} onRetry={() => void status.refetch()} />;
  const s = status.data;
  const runningKinds = new Set(s.running.map((r) => r.kind));
  const anyRunning = s.running.length > 0;

  return (
    <>
      <PageHeader
        title="Overview"
        subtitle={`Model calls: ${s.usage.callsToday} today · ${s.usage.callsThisWeek} this week`}
        actions={
          <Button loading={anyRunning} disabled={anyRunning || run.isPending} onClick={() => run.mutate('all')}>
            {!anyRunning && <PlayIcon />}
            Run everything
          </Button>
        }
      />

      {!s.profileReady && (
        <Alert className="mb-6 border-indigo-200 bg-indigo-50/60 dark:border-indigo-500/30 dark:bg-indigo-500/10">
          <SparklesIcon className="text-indigo-600 dark:text-indigo-400" />
          <AlertTitle>Get started: build your profile</AlertTitle>
          <AlertDescription>
            <p>
              Kazi needs a master profile before it can find or tailor anything. Upload your resume, import it, set your job
              preferences, then run Find jobs.
            </p>
            <UIButton asChild size="sm" className="mt-2">
              <Link to="/profile">
                Go to Profile <ArrowRightIcon />
              </Link>
            </UIButton>
          </AlertDescription>
        </Alert>
      )}

      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Matched" value={s.counts.matched} to="/jobs" icon={TargetIcon} />
        <Stat
          label="Awaiting approval"
          value={s.counts.ready}
          to="/approvals"
          icon={ClipboardCheckIcon}
          highlight="text-amber-600 dark:text-amber-400"
        />
        <Stat label="Needs you" value={s.counts.needs_manual} to="/manual" icon={HandIcon} highlight="text-red-600 dark:text-red-400" />
        <Stat label="Applied" value={s.counts.applied} to="/applied" icon={SendIcon} />
      </div>
      <div className="mb-6 grid grid-cols-3 gap-3">
        <Stat
          label="Interviews"
          value={s.counts.interviews}
          to="/applied"
          icon={CalendarCheckIcon}
          highlight="text-emerald-600 dark:text-emerald-400"
        />
        <Stat label="Offers" value={s.counts.offers} to="/applied" icon={PartyPopperIcon} highlight="text-emerald-600 dark:text-emerald-400" />
        <Stat label="Rejections" value={s.counts.rejections} to="/applied" icon={XCircleIcon} />
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="space-y-6 lg:col-span-3">
          <Panel title="Run agents" description="Start one stage of the pipeline on its own.">
            <div className="grid gap-2 sm:grid-cols-2">
              {RUN_BUTTONS.map((b) => {
                const busy = runningKinds.has(b.kind);
                return (
                  <Button
                    key={b.kind}
                    variant="outline"
                    className="justify-start"
                    disabled={busy || run.isPending}
                    loading={busy}
                    onClick={() => run.mutate(b.kind)}
                  >
                    {!busy && <b.icon className="text-muted-foreground" />}
                    {b.label}
                  </Button>
                );
              })}
            </div>
          </Panel>

          <Panel title="Recent runs" flush>
            {s.recentRuns.length === 0 ? (
              <EmptyState icon={PlayIcon} title="No runs yet" hint="Start with Find jobs once your profile is ready." />
            ) : (
              <Table>
                <TableBody>
                  {s.recentRuns.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="font-medium">{RUN_LABEL[r.kind]}</TableCell>
                      <TableCell>
                        <StatusBadge tone={RUN_TONE[r.status]} className="capitalize">
                          {r.status}
                        </StatusBadge>
                      </TableCell>
                      <TableCell className="hidden max-w-72 truncate text-muted-foreground sm:table-cell" title={r.summary || undefined}>
                        {r.summary || <Muted>–</Muted>}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap text-muted-foreground" title={fmtDateTime(r.startedAt)}>
                        {timeAgo(r.startedAt)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </Panel>
        </div>

        <Panel title="Activity" flush className="lg:col-span-2">
          <Async q={events}>
            {(list) =>
              list.length === 0 ? (
                <EmptyState icon={ActivityIcon} title="Nothing has happened yet" hint="Activity from the agents will show up here." />
              ) : (
                <ol className="max-h-[36rem] overflow-y-auto px-6 py-4">
                  {list.map((e, i) => (
                    <li key={e.id} className="relative flex gap-3 pb-4 last:pb-0">
                      {i < list.length - 1 && <span className="absolute top-3 bottom-0 left-[3px] w-px bg-border" />}
                      <span className="relative mt-1.5 size-[7px] shrink-0 rounded-full bg-muted-foreground/40 ring-4 ring-card" />
                      <div className="min-w-0 flex-1">
                        {e.jobId !== null ? (
                          <Link to={`/jobs/${e.jobId}`} className="hover:underline">
                            {e.message}
                          </Link>
                        ) : (
                          e.message
                        )}
                        <div className="text-xs text-muted-foreground" title={fmtDateTime(e.at)}>
                          {timeAgo(e.at)}
                        </div>
                      </div>
                    </li>
                  ))}
                </ol>
              )
            }
          </Async>
        </Panel>
      </div>
    </>
  );
}
