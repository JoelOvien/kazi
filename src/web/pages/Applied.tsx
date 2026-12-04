import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MailIcon, SendIcon } from 'lucide-react';
import { api } from '../api.ts';
import { useAct, useEmails, useJobs } from '../hooks.ts';
import { EMAIL_CATEGORY_LABEL, OUTCOME_LABEL } from '../labels.ts';
import { OUTCOMES } from '../../shared/types.ts';
import type { JobListItem, Outcome, TrackedEmail } from '../../shared/types.ts';
import { fmtDate, timeAgo } from '../format.ts';
import { Async, Button, EmptyState, Muted, OutcomeBadge, PageHeader, Panel, Tag } from '../components/common.tsx';
import { NativeSelect } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

function EmailRow({ email, jobs }: { email: TrackedEmail; jobs: JobListItem[] }) {
  const [jobId, setJobId] = useState('');
  const link = useAct((id: number) => api.linkEmail(email.id, id), { success: 'Email linked' });
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{email.subject}</span>
          <Tag>{EMAIL_CATEGORY_LABEL[email.category]}</Tag>
        </div>
        <div className="text-xs text-muted-foreground">
          {email.from} · {fmtDate(email.date)}
          {email.company && ` · ${email.company}`}
        </div>
        {email.summary && <p className="mt-1 text-muted-foreground">{email.summary}</p>}
      </div>
      <div className="flex items-center gap-2">
        <NativeSelect className="w-60" value={jobId} onChange={(e) => setJobId(e.target.value)} aria-label="Job to link">
          <option value="">Link to a job...</option>
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.company} - {j.title}
            </option>
          ))}
        </NativeSelect>
        <Button variant="outline" disabled={!jobId} loading={link.isPending} onClick={() => link.mutate(Number(jobId))}>
          Link
        </Button>
      </div>
    </li>
  );
}

export function Applied() {
  const navigate = useNavigate();
  const jobs = useJobs('applied');
  const emails = useEmails(true);
  const [filter, setFilter] = useState<Outcome | 'all'>('all');

  return (
    <>
      <PageHeader
        title="Applied"
        subtitle="Every application sent, with what has come back from the employer."
        actions={
          <NativeSelect className="w-44" value={filter} onChange={(e) => setFilter(e.target.value as Outcome | 'all')} aria-label="Outcome filter">
            <option value="all">All outcomes</option>
            {OUTCOMES.map((o) => (
              <option key={o} value={o}>
                {OUTCOME_LABEL[o]}
              </option>
            ))}
          </NativeSelect>
        }
      />
      <div className="space-y-6">
        <Panel flush>
          <Async q={jobs} rows={5}>
            {(list) => {
              const rows = filter === 'all' ? list : list.filter((j) => j.outcome === filter);
              return rows.length === 0 ? (
                <EmptyState
                  icon={SendIcon}
                  title={list.length === 0 ? 'No applications yet' : 'No applications with this outcome'}
                  hint={list.length === 0 ? 'Approve prepared applications and they will be tracked here.' : 'Pick a different outcome filter.'}
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead>Role</TableHead>
                      <TableHead>Applied</TableHead>
                      <TableHead className="hidden sm:table-cell">By</TableHead>
                      <TableHead>Outcome</TableHead>
                      <TableHead className="hidden md:table-cell">Last update</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((j) => (
                      <TableRow key={j.id} className="cursor-pointer" onClick={() => navigate(`/jobs/${j.id}`)}>
                        <TableCell className="max-w-80">
                          <div className="truncate font-medium">{j.company}</div>
                          <div className="truncate text-muted-foreground">{j.title}</div>
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-muted-foreground">{fmtDate(j.appliedAt)}</TableCell>
                        <TableCell className="hidden text-muted-foreground sm:table-cell">
                          {j.appliedBy === 'agent' ? 'Agent' : j.appliedBy === 'manual' ? 'Me' : '–'}
                        </TableCell>
                        <TableCell>
                          <OutcomeBadge outcome={j.outcome} />
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap text-muted-foreground md:table-cell">{timeAgo(j.outcomeAt)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              );
            }}
          </Async>
        </Panel>

        <Panel title="Unmatched emails" description="Employer emails that could not be tied to an application." flush>
          <Async q={emails}>
            {(list) =>
              list.length === 0 ? (
                <EmptyState icon={MailIcon} title="No unmatched emails" hint="Emails that cannot be tied to an application appear here so you can link them." />
              ) : (
                <Async q={jobs}>
                  {(applied) => (
                    <ul className="divide-y">
                      {applied.length === 0 && (
                        <li className="px-6 py-3">
                          <Muted>
                            There are no applied jobs to link to yet.{' '}
                            <Link to="/jobs" className="underline underline-offset-4">
                              Browse jobs
                            </Link>
                          </Muted>
                        </li>
                      )}
                      {list.map((e) => (
                        <EmailRow key={e.id} email={e} jobs={applied} />
                      ))}
                    </ul>
                  )}
                </Async>
              )
            }
          </Async>
        </Panel>
      </div>
    </>
  );
}
