import { useState } from 'react';
import type { FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api.ts';
import { useAct, useStatus } from '../hooks.ts';
import type { CheckResponse, Settings } from '../../shared/types.ts';
import { Building2Icon, PlusIcon, SparklesIcon, Trash2Icon } from 'lucide-react';
import { confirm } from '../confirm.tsx';
import { Async, Button, EmptyState, ErrorState, Loading, PageHeader, Panel, Tag } from '../components/common.tsx';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';
import { CheckField, NumberField, SelectField, TextField } from '../components/fields.tsx';

const AUTONOMY = [
  { value: 'approve', label: 'Approve each one', text: 'Every application waits for me.' },
  { value: 'auto', label: 'Auto-submit', text: 'Submit whatever passes review.' },
  { value: 'auto_high_bar', label: 'Auto-submit at a high bar', text: 'Submit only at or above the auto-submit score; the rest waits for me.' },
] as const;

const SOURCES: { key: keyof Settings['sources']; label: string }[] = [
  { key: 'remotive', label: 'Remotive' },
  { key: 'remoteok', label: 'RemoteOK' },
  { key: 'himalayas', label: 'Himalayas' },
  { key: 'jobicy', label: 'Jobicy' },
  { key: 'hn', label: 'Hacker News (Who is hiring)' },
  { key: 'companies', label: 'Company watchlist' },
];

function CheckRow({ label, run, note }: { label: string; run: () => Promise<CheckResponse>; note?: string }) {
  const [result, setResult] = useState<CheckResponse | null>(null);
  const check = useAct(run, { onSuccess: setResult });
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4">
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center gap-2">
          <span className="font-medium">{label}</span>
          {result && <Tag tone={result.ok ? 'success' : 'danger'}>{result.ok ? 'Connected' : 'Failed'}</Tag>}
        </div>
        {result ? <p className="text-muted-foreground">{result.detail}</p> : note && <p className="text-xs text-muted-foreground">{note}</p>}
      </div>
      <Button variant="outline" size="sm" loading={check.isPending} onClick={() => check.mutate()}>
        Run check
      </Button>
    </div>
  );
}

function SettingsForm({ initial }: { initial: Settings }) {
  const [s, setS] = useState(initial);
  const set = (p: Partial<Settings>) => setS({ ...s, ...p });
  const save = useAct((v: Settings) => api.saveSettings(v), { success: 'Settings saved' });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(s);
  };

  return (
    <form onSubmit={submit} className="space-y-6">
      <Panel
        title="Models"
        description="Which model each kind of work runs on, named the way your provider names it. With Claude: opus, sonnet, haiku or fable."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label="Model (writing, review, applying)" value={s.model} onChange={(v) => set({ model: v.trim() })} required />
          <TextField label="Bulk model (scoring, email)" value={s.bulkModel} onChange={(v) => set({ bulkModel: v.trim() })} required />
        </div>
      </Panel>

      <Panel title="Autonomy" description="How much the agents may submit without asking you.">
        <RadioGroup
          value={s.autonomy}
          onValueChange={(v) => set({ autonomy: v as Settings['autonomy'] })}
          className="grid gap-3 md:grid-cols-3"
        >
          {AUTONOMY.map((o) => (
            <Label
              key={o.value}
              htmlFor={`autonomy-${o.value}`}
              className={cn(
                'flex cursor-pointer items-start gap-3 rounded-lg border p-4 font-normal transition-colors hover:bg-accent/50',
                s.autonomy === o.value && 'border-primary bg-accent/40',
              )}
            >
              <RadioGroupItem id={`autonomy-${o.value}`} value={o.value} className="mt-0.5" />
              <span className="grid gap-1">
                <span className="font-medium">{o.label}</span>
                <span className="leading-snug text-muted-foreground">{o.text}</span>
              </span>
            </Label>
          ))}
        </RadioGroup>
      </Panel>

      <Panel title="Thresholds and limits">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <NumberField label="Minimum fit score" value={s.minFitScore} onChange={(v) => set({ minFitScore: v })} min={0} max={100} />
          <NumberField label="Minimum review score" value={s.minReviewScore} onChange={(v) => set({ minReviewScore: v })} min={0} max={100} />
          <NumberField label="Auto-submit score" value={s.autoSubmitScore} onChange={(v) => set({ autoSubmitScore: v })} min={0} max={100} />
          <NumberField label="Applications prepared per run" value={s.maxPreparePerRun} onChange={(v) => set({ maxPreparePerRun: v })} min={0} />
          <NumberField label="Max job age (days)" value={s.maxJobAgeDays} onChange={(v) => set({ maxJobAgeDays: v })} min={0} />
          <NumberField label="Run every N hours" value={s.scheduleHours} onChange={(v) => set({ scheduleHours: v })} min={0} hint="0 turns the schedule off." />
          <SelectField
            label="Paper size"
            value={s.paper}
            onChange={(v) => set({ paper: v === 'Letter' ? 'Letter' : 'A4' })}
            options={[
              { value: 'A4', label: 'A4' },
              { value: 'Letter', label: 'Letter' },
            ]}
          />
        </div>
        <div className="mt-6">
          <CheckField
            label="Auto-tune"
            checked={s.autoTune}
            onChange={(v) => set({ autoTune: v })}
            hint="Let the analyst adjust targeting from outcomes."
          />
        </div>
      </Panel>

      <Panel title="Job sources" description="Where the Scout looks for postings.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SOURCES.map((src) => (
            <CheckField
              key={src.key}
              label={src.label}
              checked={s.sources[src.key]}
              onChange={(v) => set({ sources: { ...s.sources, [src.key]: v } })}
            />
          ))}
        </div>
      </Panel>

      <div className="flex justify-end">
        <Button type="submit" loading={save.isPending}>
          Save settings
        </Button>
      </div>
    </form>
  );
}

function Companies() {
  const q = useQuery({ queryKey: ['companies'], queryFn: api.companies });
  const status = useStatus();
  const [url, setUrl] = useState('');
  const add = useAct((u: string) => api.addCompany(u), { success: 'Company added', onSuccess: () => setUrl('') });
  const toggle = useAct((v: { id: number; active: boolean }) => api.setCompanyActive(v.id, v.active));
  const remove = useAct((id: number) => api.deleteCompany(id), { success: 'Company removed' });
  const suggest = useAct(() => api.suggestCompanies(), { success: 'Looking for companies' });
  const suggesting = status.data?.running.some((r) => r.kind === 'suggest') ?? false;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (url.trim()) add.mutate(url.trim());
  };

  return (
    <Panel
      title="Company watchlist"
      description="Job boards the Scout checks directly."
      flush
      actions={
        <Button size="sm" variant="outline" loading={suggesting || suggest.isPending} onClick={() => suggest.mutate()}>
          {!(suggesting || suggest.isPending) && <SparklesIcon />} Suggest companies
        </Button>
      }
    >
      <form onSubmit={submit} className="flex flex-wrap gap-2 border-b px-6 py-4">
        <Input
          className="min-w-60 flex-1"
          placeholder="Careers URL (Greenhouse, Lever or Ashby)"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <Button type="submit" loading={add.isPending} disabled={!url.trim()}>
          {!add.isPending && <PlusIcon />} Add
        </Button>
      </form>
      {q.isPending ? (
        <Loading />
      ) : q.isError ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.data.length === 0 ? (
        <EmptyState icon={Building2Icon} title="No companies yet" hint="Paste a careers link above, or let the agent suggest companies to watch." />
      ) : (
        <Table>
          <TableBody>
            {q.data.map((c) => (
              <TableRow key={c.id} className={c.active ? '' : 'text-muted-foreground'}>
                <TableCell className="font-medium">{c.name}</TableCell>
                <TableCell className="text-muted-foreground">
                  <Tag>{c.ats}</Tag> <span className="ml-1">{c.slug}</span>
                </TableCell>
                <TableCell className="w-24">
                  <Switch
                    aria-label={`Watch ${c.name}`}
                    checked={c.active}
                    onCheckedChange={(v) => toggle.mutate({ id: c.id, active: v })}
                  />
                </TableCell>
                <TableCell className="w-16 text-right">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    className="text-muted-foreground hover:text-destructive"
                    aria-label={`Remove ${c.name}`}
                    onClick={async () =>
                      (await confirm({ title: `Remove ${c.name}?`, description: 'The Scout stops checking its job board.', action: 'Remove', destructive: true })) &&
                      remove.mutate(c.id)
                    }
                  >
                    <Trash2Icon />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </Panel>
  );
}

export function SettingsPage() {
  const q = useQuery({ queryKey: ['settings'], queryFn: api.settings });
  return (
    <>
      <PageHeader title="Settings" subtitle="Models, autonomy, limits and where jobs come from." />
      <div className="space-y-6">
        <Panel title="Connection checks">
          <div className="grid gap-3 md:grid-cols-2">
            <CheckRow
              label="Check AI provider"
              run={api.checkLlm}
              note="The provider and its key are set in the project's .env file (KAZI_PROVIDER)."
            />
            <CheckRow
              label="Check email"
              run={api.checkEmail}
              note="Credentials live in the project's .env file as GMAIL_USER and GMAIL_APP_PASSWORD."
            />
          </div>
        </Panel>
        <Async q={q}>{(s) => <SettingsForm key={JSON.stringify(s)} initial={s} />}</Async>
        <Companies />
      </div>
    </>
  );
}
