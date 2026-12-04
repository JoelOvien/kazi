import { useState } from 'react';
import type { FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { InfoIcon, LightbulbIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { api } from '../api.ts';
import { useAct } from '../hooks.ts';
import { confirm } from '../confirm.tsx';
import { SCOPE_LABEL } from '../labels.ts';
import { LESSON_SCOPES } from '../../shared/types.ts';
import type { Breakdown, Insights as InsightsData, Lesson, LessonScope } from '../../shared/types.ts';
import { fmtDateTime, pct } from '../format.ts';
import { Async, Button, EmptyState, PageHeader, Panel, Tag } from '../components/common.tsx';
import { Card } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const FUNNEL: { key: keyof InsightsData['funnel']; label: string }[] = [
  { key: 'discovered', label: 'Discovered' },
  { key: 'matched', label: 'Matched' },
  { key: 'prepared', label: 'Prepared' },
  { key: 'applied', label: 'Applied' },
  { key: 'responded', label: 'Responded' },
  { key: 'advanced', label: 'Advanced' },
  { key: 'rejected', label: 'Rejected' },
  { key: 'offers', label: 'Offers' },
];

function Funnel({ funnel }: { funnel: InsightsData['funnel'] }) {
  const top = Math.max(funnel.discovered, 1);
  return (
    <Card className="gap-0 overflow-hidden py-0">
      <div className="grid grid-cols-2 gap-px bg-border sm:grid-cols-4 lg:grid-cols-8">
        {FUNNEL.map((f) => {
          const value = funnel[f.key];
          return (
            <div key={f.key} className="space-y-2 bg-card p-4">
              <div className="text-xs text-muted-foreground">{f.label}</div>
              <div className="text-2xl font-semibold tracking-tight tabular-nums">{value}</div>
              <Progress value={(value / top) * 100} className="h-1 bg-muted [&>[data-slot=progress-indicator]]:bg-chart-1" />
            </div>
          );
        })}
      </div>
    </Card>
  );
}

function BreakdownTable({ title, rows }: { title: string; rows: Breakdown[] }) {
  return (
    <Panel title={title} flush>
      {rows.length === 0 ? (
        <EmptyState title="No data yet" hint="Fills in once applications are submitted." />
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>{title.replace('By ', '')}</TableHead>
              <TableHead className="text-right">Applied</TableHead>
              <TableHead className="text-right">Responded</TableHead>
              <TableHead className="text-right">Advanced</TableHead>
              <TableHead className="text-right">Rejected</TableHead>
              <TableHead className="w-48">Response rate</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const rate = pct(r.responded, r.applied);
              return (
                <TableRow key={r.label}>
                  <TableCell className="font-medium capitalize">{r.label || 'Unknown'}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.applied}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.responded}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.advanced}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.rejected}</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <Progress value={rate} className="h-1.5 bg-muted [&>[data-slot=progress-indicator]]:bg-chart-1" />
                      <span className="w-9 text-right text-xs text-muted-foreground tabular-nums">{rate}%</span>
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}

const CONF_TONE = { low: 'neutral', medium: 'warning', high: 'success' } as const;

function LessonRow({ lesson }: { lesson: Lesson }) {
  const toggle = useAct((active: boolean) => api.setLessonActive(lesson.id, active));
  const remove = useAct(() => api.deleteLesson(lesson.id), { success: 'Lesson deleted' });
  const onDelete = async () => {
    const ok = await confirm({ title: 'Delete this lesson?', description: lesson.rule, action: 'Delete', destructive: true });
    if (ok) remove.mutate();
  };
  return (
    <li className="flex items-start gap-4 px-6 py-4">
      <Switch
        className="mt-0.5"
        aria-label="Active"
        checked={lesson.active}
        disabled={toggle.isPending}
        onCheckedChange={(v) => toggle.mutate(v)}
      />
      <div className={`min-w-0 flex-1 ${lesson.active ? '' : 'opacity-60'}`}>
        <p className="font-medium">{lesson.rule}</p>
        {lesson.evidence && <p className="mt-0.5 text-muted-foreground">{lesson.evidence}</p>}
        <div className="mt-2 flex gap-1.5">
          <Tag tone={CONF_TONE[lesson.confidence]} className="capitalize">
            {lesson.confidence} confidence
          </Tag>
          <Tag tone={lesson.source === 'user' ? 'progress' : 'neutral'}>{lesson.source === 'user' ? 'You' : 'Analyst'}</Tag>
        </div>
      </div>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            size="icon-sm"
            variant="ghost"
            className="text-muted-foreground hover:text-destructive"
            aria-label="Delete lesson"
            loading={remove.isPending}
            onClick={() => void onDelete()}
          >
            {!remove.isPending && <Trash2Icon />}
          </Button>
        </TooltipTrigger>
        <TooltipContent>Delete</TooltipContent>
      </Tooltip>
    </li>
  );
}

function AddLesson() {
  const [scope, setScope] = useState<LessonScope>('targeting');
  const [rule, setRule] = useState('');
  const add = useAct((v: { scope: LessonScope; rule: string }) => api.addLesson(v.scope, v.rule), {
    success: 'Lesson added',
    onSuccess: () => setRule(''),
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (rule.trim()) add.mutate({ scope, rule: rule.trim() });
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap gap-2 border-t bg-muted/30 px-6 py-4">
      <NativeSelect className="w-40" value={scope} onChange={(e) => setScope(e.target.value as LessonScope)} aria-label="Scope">
        {LESSON_SCOPES.map((s) => (
          <option key={s} value={s}>
            {SCOPE_LABEL[s]}
          </option>
        ))}
      </NativeSelect>
      <Input className="min-w-60 flex-1 bg-background" placeholder="A rule agents should follow" value={rule} onChange={(e) => setRule(e.target.value)} />
      <Button type="submit" loading={add.isPending} disabled={!rule.trim()}>
        {!add.isPending && <PlusIcon />} Add lesson
      </Button>
    </form>
  );
}

function Body({ data }: { data: InsightsData }) {
  const needed = data.outcomesNeededForLearning;
  const decided = data.lastAnalysis?.decidedOutcomes ?? data.funnel.advanced + data.funnel.rejected;
  const tooFew = data.lastAnalysis === null || decided < needed;

  return (
    <div className="space-y-6">
      <Funnel funnel={data.funnel} />

      {tooFew && (
        <Alert>
          <InfoIcon />
          <AlertDescription>
            <p>
              Learning starts after {needed} decided outcomes (interviews, offers or rejections). Until then agents work from your
              profile and any lessons you add yourself.
            </p>
          </AlertDescription>
        </Alert>
      )}

      <BreakdownTable title="By source" rows={data.bySource} />
      <div className="grid gap-6 xl:grid-cols-2">
        <BreakdownTable title="By fit band" rows={data.byFitBand} />
        <BreakdownTable title="By role family" rows={data.byRoleFamily} />
      </div>

      <Panel title="Lessons" description="Rules the Scout, Writer and Reviewer follow. Switch one off to pause it." flush>
        {data.lessons.length === 0 && (
          <EmptyState icon={LightbulbIcon} title="No lessons yet" hint="The analyst adds them as outcomes come in, or add your own below." />
        )}
        {LESSON_SCOPES.map((scope) => {
          const items = data.lessons.filter((l) => l.scope === scope);
          if (items.length === 0) return null;
          return (
            <div key={scope}>
              <h3 className="border-b bg-muted/40 px-6 py-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
                {SCOPE_LABEL[scope]}
              </h3>
              <ul className="divide-y">
                {items.map((l) => (
                  <LessonRow key={l.id} lesson={l} />
                ))}
              </ul>
            </div>
          );
        })}
        <AddLesson />
      </Panel>

      {data.lastAnalysis && (
        <Panel
          title="Last analysis"
          description={`${fmtDateTime(data.lastAnalysis.at)} · based on ${data.lastAnalysis.decidedOutcomes} decided outcomes`}
        >
          <p className="whitespace-pre-wrap">{data.lastAnalysis.summary}</p>
        </Panel>
      )}
    </div>
  );
}

export function Insights() {
  const q = useQuery({ queryKey: ['insights'], queryFn: api.insights });
  return (
    <>
      <PageHeader title="Insights" subtitle="What is getting responses, and what the agents have learned from it." />
      <Async q={q}>{(d) => <Body data={d} />}</Async>
    </>
  );
}
