import { useDeferredValue, useState } from 'react';
import type { FormEvent, MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { BriefcaseIcon, PlusIcon, SearchIcon } from 'lucide-react';
import { api } from '../api.ts';
import { useAct, useJobActions, useJobs } from '../hooks.ts';
import { fmtDate } from '../format.ts';
import { Async, Button, EmptyState, PageHeader, ScoreChip, StageBadge } from '../components/common.tsx';
import { TextAreaField, TextField } from '../components/fields.tsx';
import type { JobListItem } from '../../shared/types.ts';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';

const TABS = [
  { id: 'matched', label: 'Matched', stages: 'matched,preparing' },
  { id: 'new', label: 'Unscored', stages: 'new' },
  { id: 'low_fit', label: 'Low fit', stages: 'low_fit' },
  { id: 'dismissed', label: 'Dismissed', stages: 'dismissed' },
  { id: 'all', label: 'All', stages: '' },
] as const;
type TabId = (typeof TABS)[number]['id'];

const BLANK = { url: '', company: '', title: '', location: '', description: '' };

function AddJobDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const navigate = useNavigate();
  const [f, setF] = useState(BLANK);
  const set = (p: Partial<typeof f>) => setF({ ...f, ...p });
  const add = useAct((b: typeof f) => api.addJob(b), {
    success: 'Job added',
    onSuccess: (r) => {
      onOpenChange(false);
      setF(BLANK);
      navigate(`/jobs/${r.id}`);
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate(f);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Add a job</DialogTitle>
          <DialogDescription>Paste a posting you found yourself. It is scored like any other job.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-4">
          <TextField label="Posting URL" type="url" value={f.url} onChange={(v) => set({ url: v })} required />
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField label="Company" value={f.company} onChange={(v) => set({ company: v })} required />
            <TextField label="Title" value={f.title} onChange={(v) => set({ title: v })} required />
          </div>
          <TextField label="Location" value={f.location} onChange={(v) => set({ location: v })} />
          <TextAreaField label="Description" rows={8} value={f.description} onChange={(v) => set({ description: v })} required />
          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={add.isPending}>
              Add job
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RowActions({ job }: { job: JobListItem }) {
  const a = useJobActions();
  const stop = (fn: () => void) => (e: MouseEvent) => {
    e.stopPropagation();
    fn();
  };
  const canPrepare = job.stage === 'new' || job.stage === 'matched';
  const canRestore = job.stage === 'low_fit' || job.stage === 'dismissed';
  const canDismiss = ['new', 'low_fit', 'matched'].includes(job.stage);
  return (
    <div className="flex justify-end gap-1.5">
      {canPrepare && (
        <Button
          size="sm"
          loading={a.prepare.isPending && a.prepare.variables?.id === job.id}
          onClick={stop(() => a.prepare.mutate({ id: job.id }))}
        >
          Prepare
        </Button>
      )}
      {canRestore && (
        <Button size="sm" variant="outline" onClick={stop(() => a.restore.mutate(job.id))}>
          Restore
        </Button>
      )}
      {canDismiss && (
        <Button size="sm" variant="ghost" className="text-muted-foreground" onClick={stop(() => a.dismiss.mutate(job.id))}>
          Dismiss
        </Button>
      )}
    </div>
  );
}

export function Jobs() {
  const navigate = useNavigate();
  const [tab, setTab] = useState<TabId>('matched');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);
  const q = useDeferredValue(search.trim());
  const stages = TABS.find((t) => t.id === tab)?.stages ?? '';
  const jobs = useJobs(stages, q);

  return (
    <>
      <PageHeader
        title="Jobs"
        subtitle="Postings the Scout found and scored against your profile."
        actions={
          <Button onClick={() => setAdding(true)}>
            <PlusIcon /> Add job
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onValueChange={(v) => setTab(v as TabId)}>
          <TabsList>
            {TABS.map((t) => (
              <TabsTrigger key={t.id} value={t.id} className="px-3">
                {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="relative w-full sm:w-72">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="pl-9" placeholder="Search title or company" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      </div>
      <Card className="gap-0 py-0">
        <Async q={jobs} rows={6}>
          {(list) =>
            list.length === 0 ? (
              <EmptyState
                icon={q ? SearchIcon : BriefcaseIcon}
                title={q ? 'No jobs match your search' : 'No jobs here'}
                hint={q ? 'Try a different search.' : 'Run Find jobs from the Overview, or add a posting by hand.'}
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="w-16">Fit</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead className="hidden md:table-cell">Location</TableHead>
                    <TableHead className="hidden lg:table-cell">Source</TableHead>
                    <TableHead className="hidden lg:table-cell">Posted</TableHead>
                    <TableHead>Stage</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {list.map((j) => (
                    <TableRow key={j.id} className="cursor-pointer" onClick={() => navigate(`/jobs/${j.id}`)}>
                      <TableCell>
                        <ScoreChip score={j.fit?.score} />
                      </TableCell>
                      <TableCell className="max-w-80">
                        <div className="truncate font-medium">{j.title}</div>
                        <div className="truncate text-muted-foreground">{j.company}</div>
                      </TableCell>
                      <TableCell className="hidden max-w-48 truncate text-muted-foreground md:table-cell">{j.location || '–'}</TableCell>
                      <TableCell className="hidden text-muted-foreground lg:table-cell">{j.source}</TableCell>
                      <TableCell className="hidden whitespace-nowrap text-muted-foreground lg:table-cell">{fmtDate(j.postedAt)}</TableCell>
                      <TableCell>
                        <StageBadge stage={j.stage} />
                      </TableCell>
                      <TableCell>
                        <RowActions job={j} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )
          }
        </Async>
      </Card>
      <AddJobDialog open={adding} onOpenChange={setAdding} />
    </>
  );
}
