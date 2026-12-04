import { useRef, useState } from 'react';
import type { ChangeEvent, FormEvent, ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../api.ts';
import { useAct, useStatus } from '../hooks.ts';
import { fmtSize } from '../format.ts';
import type { Answer, DocumentFile, DocumentKind, Preferences, Profile } from '../../shared/types.ts';
import { FileUpIcon, PlusIcon, SparklesIcon, Trash2Icon, UploadIcon } from 'lucide-react';
import { Async, Button, EmptyState, PageHeader, Panel, Spinner, Tag } from '../components/common.tsx';
import { CheckField, ListField, TextAreaField, TextField } from '../components/fields.tsx';
import { NativeSelect } from '@/components/ui/native-select';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

const KIND_LABEL: Record<DocumentKind, string> = { resume: 'Resume', cover_letter: 'Cover letter', other: 'Ignore' };

function Documents() {
  const q = useQuery({ queryKey: ['documents'], queryFn: api.documents });
  const status = useStatus();
  const fileInput = useRef<HTMLInputElement>(null);
  const [kinds, setKinds] = useState<Record<string, DocumentKind>>({});
  const upload = useAct((f: File) => api.upload(f), { success: 'File uploaded' });
  const importRun = useAct((files: { path: string; kind: DocumentKind }[]) => api.importProfile(files), {
    success: 'Building profile',
  });
  const running = status.data?.running.find((r) => r.kind === 'import');

  const kindOf = (d: DocumentFile) => kinds[d.path] ?? d.kind;
  const onPick = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (f) upload.mutate(f);
    e.target.value = '';
  };

  return (
    <Panel
      title="Documents"
      description="Resumes and cover letters the master profile is built from."
      flush
      actions={
        <>
          <input ref={fileInput} type="file" className="hidden" onChange={onPick} />
          <Button size="sm" variant="outline" loading={upload.isPending} onClick={() => fileInput.current?.click()}>
            {!upload.isPending && <UploadIcon />} Upload
          </Button>
          <Button
            size="sm"
            loading={!!running || importRun.isPending}
            disabled={!q.data?.some((d) => kindOf(d) !== 'other')}
            onClick={() =>
              q.data &&
              importRun.mutate(q.data.filter((d) => kindOf(d) !== 'other').map((d) => ({ path: d.path, kind: kindOf(d) })))
            }
          >
            {!running && !importRun.isPending && <SparklesIcon />} Build profile from selected
          </Button>
        </>
      }
    >
      {running && (
        <p className="flex items-center gap-2 border-b bg-indigo-50/60 px-6 py-2.5 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
          <Spinner className="size-3.5" />
          {running.summary || 'Reading your documents...'}
        </p>
      )}
      <Async q={q}>
        {(docs) =>
          docs.length === 0 ? (
            <EmptyState icon={FileUpIcon} title="No documents yet" hint="Upload your resume (PDF or Word), set its kind, then build your profile." />
          ) : (
              <Table>
                <TableBody>
                  {docs.map((d) => (
                    <TableRow key={d.path}>
                      <TableCell className="font-medium break-all whitespace-normal">{d.path}</TableCell>
                      <TableCell className="whitespace-nowrap text-muted-foreground">{fmtSize(d.size)}</TableCell>
                      <TableCell className="w-40">
                        <NativeSelect
                          aria-label="Document kind"
                          value={kindOf(d)}
                          onChange={(e) => setKinds({ ...kinds, [d.path]: e.target.value as DocumentKind })}
                        >
                          {(Object.keys(KIND_LABEL) as DocumentKind[]).map((k) => (
                            <option key={k} value={k}>
                              {KIND_LABEL[k]}
                            </option>
                          ))}
                        </NativeSelect>
                      </TableCell>
                      <TableCell className="w-28 text-right">{d.imported && <Tag tone="success">Imported</Tag>}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
          )
        }
      </Async>
    </Panel>
  );
}

function EntryList<T>({
  title,
  items,
  onChange,
  blank,
  addLabel,
  children,
}: {
  title: string;
  items: T[];
  onChange: (items: T[]) => void;
  blank: T;
  addLabel: string;
  children: (item: T, set: (p: Partial<T>) => void) => ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold">{title}</h3>
        <span className="text-xs text-muted-foreground tabular-nums">{items.length}</span>
      </div>
      {items.map((item, i) => (
        <div key={i} className="relative rounded-lg border bg-muted/20 p-4 pr-12">
          {children(item, (p) => onChange(items.map((x, j) => (j === i ? { ...x, ...p } : x))))}
          <Button
            size="icon-sm"
            variant="ghost"
            className="absolute top-2 right-2 text-muted-foreground hover:text-destructive"
            aria-label="Remove"
            onClick={() => onChange(items.filter((_, j) => j !== i))}
          >
            <Trash2Icon />
          </Button>
        </div>
      ))}
      <Button size="sm" variant="outline" onClick={() => onChange([...items, structuredClone(blank)])}>
        <PlusIcon /> {addLabel}
      </Button>
    </section>
  );
}

const grid = 'grid gap-4 sm:grid-cols-2';

function ProfileForm({ initial }: { initial: Profile }) {
  const [p, setP] = useState(initial);
  const set = (x: Partial<Profile>) => setP({ ...p, ...x });
  const save = useAct((v: Profile) => api.saveProfile(v), { success: 'Profile saved' });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(p);
  };

  return (
    <Panel title="Master profile" description="Agents may only use facts found here, so keep it complete and accurate.">
      <form onSubmit={submit} className="space-y-8">
        <div className={grid}>
          <TextField label="Name" value={p.name} onChange={(v) => set({ name: v })} />
          <TextField label="Headline" value={p.headline} onChange={(v) => set({ headline: v })} />
          <TextField label="Email" value={p.email} onChange={(v) => set({ email: v })} />
          <TextField label="Phone" value={p.phone} onChange={(v) => set({ phone: v })} />
          <TextField label="Location" value={p.location} onChange={(v) => set({ location: v })} />
        </div>
        <TextAreaField label="Summary" rows={4} value={p.summary} onChange={(v) => set({ summary: v })} />

        <EntryList
          title="Experience"
          items={p.experience}
          onChange={(experience) => set({ experience })}
          addLabel="Add experience"
          blank={{ company: '', title: '', location: '', start: '', end: '', bullets: [], technologies: [] }}
        >
          {(x, s) => (
            <div className="space-y-3">
              <div className={grid}>
                <TextField label="Company" value={x.company} onChange={(v) => s({ company: v })} />
                <TextField label="Title" value={x.title} onChange={(v) => s({ title: v })} />
                <TextField label="Location" value={x.location} onChange={(v) => s({ location: v })} />
                <div className="grid grid-cols-2 gap-3">
                  <TextField label="Start" value={x.start} onChange={(v) => s({ start: v })} />
                  <TextField label="End" value={x.end} onChange={(v) => s({ end: v })} />
                </div>
              </div>
              <ListField label="Bullets (one per line)" mode="lines" rows={5} value={x.bullets} onChange={(v) => s({ bullets: v })} />
              <ListField label="Technologies (comma-separated)" value={x.technologies} onChange={(v) => s({ technologies: v })} />
            </div>
          )}
        </EntryList>

        <EntryList
          title="Education"
          items={p.education}
          onChange={(education) => set({ education })}
          addLabel="Add education"
          blank={{ school: '', degree: '', location: '', start: '', end: '' }}
        >
          {(x, s) => (
            <div className={grid}>
              <TextField label="School" value={x.school} onChange={(v) => s({ school: v })} />
              <TextField label="Degree" value={x.degree} onChange={(v) => s({ degree: v })} />
              <TextField label="Location" value={x.location} onChange={(v) => s({ location: v })} />
              <div className="grid grid-cols-2 gap-3">
                <TextField label="Start" value={x.start} onChange={(v) => s({ start: v })} />
                <TextField label="End" value={x.end} onChange={(v) => s({ end: v })} />
              </div>
            </div>
          )}
        </EntryList>

        <EntryList
          title="Skill groups"
          items={p.skills}
          onChange={(skills) => set({ skills })}
          addLabel="Add skill group"
          blank={{ category: '', items: [] }}
        >
          {(x, s) => (
            <div className={grid}>
              <TextField label="Category" value={x.category} onChange={(v) => s({ category: v })} />
              <ListField label="Items (comma-separated)" value={x.items} onChange={(v) => s({ items: v })} />
            </div>
          )}
        </EntryList>

        <EntryList
          title="Projects"
          items={p.projects}
          onChange={(projects) => set({ projects })}
          addLabel="Add project"
          blank={{ name: '', description: '', url: '' }}
        >
          {(x, s) => (
            <div className="space-y-3">
              <div className={grid}>
                <TextField label="Name" value={x.name} onChange={(v) => s({ name: v })} />
                <TextField label="URL" value={x.url} onChange={(v) => s({ url: v })} />
              </div>
              <TextAreaField label="Description" value={x.description} onChange={(v) => s({ description: v })} />
            </div>
          )}
        </EntryList>

        <EntryList title="Links" items={p.links} onChange={(links) => set({ links })} addLabel="Add link" blank={{ label: '', url: '' }}>
          {(x, s) => (
            <div className={grid}>
              <TextField label="Label" value={x.label} onChange={(v) => s({ label: v })} />
              <TextField label="URL" value={x.url} onChange={(v) => s({ url: v })} />
            </div>
          )}
        </EntryList>

        <ListField label="Achievements (one per line)" mode="lines" rows={4} value={p.achievements} onChange={(v) => set({ achievements: v })} />
        <TextAreaField
          label="Voice notes"
          rows={3}
          hint="How your writing should sound in cover letters."
          value={p.voiceNotes}
          onChange={(v) => set({ voiceNotes: v })}
        />

        <Separator />
        <div className="flex justify-end">
          <Button type="submit" loading={save.isPending}>
            Save profile
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function PreferencesForm({ initial }: { initial: Preferences }) {
  const [p, setP] = useState(initial);
  const set = (x: Partial<Preferences>) => setP({ ...p, ...x });
  const save = useAct((v: Preferences) => api.savePreferences(v), { success: 'Preferences saved' });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate(p);
  };
  return (
    <Panel title="Preferences" description="Drive what the Scout looks for and how it scores fit.">
      <form onSubmit={submit} className="space-y-4">
        <ListField label="Target titles (comma-separated)" value={p.targetTitles} onChange={(v) => set({ targetTitles: v })} />
        <ListField label="Keywords (comma-separated)" value={p.keywords} onChange={(v) => set({ keywords: v })} />
        <ListField label="Exclude keywords (comma-separated)" value={p.excludeKeywords} onChange={(v) => set({ excludeKeywords: v })} />
        <ListField label="Exclude companies (comma-separated)" value={p.excludeCompanies} onChange={(v) => set({ excludeCompanies: v })} />
        <ListField
          label="Never mention (comma-separated)"
          value={p.neverMention ?? []}
          onChange={(v) => set({ neverMention: v })}
          hint="Past employers or projects to leave out of every resume and cover letter. Saving removes them from the master profile; rebuild the profile to bring one back."
        />
        <div className={grid}>
          <TextField label="Based in" value={p.basedIn} onChange={(v) => set({ basedIn: v })} />
          <TextField label="Acceptable locations" value={p.acceptableLocations} onChange={(v) => set({ acceptableLocations: v })} />
          <TextField label="Work authorization" value={p.workAuthorization} onChange={(v) => set({ workAuthorization: v })} />
          <TextField label="Salary expectation" value={p.salaryExpectation} onChange={(v) => set({ salaryExpectation: v })} />
        </div>
        <CheckField label="Remote only" checked={p.remoteOnly} onChange={(v) => set({ remoteOnly: v })} />
        <TextAreaField label="Notes" value={p.notes} onChange={(v) => set({ notes: v })} />
        <Separator />
        <div className="flex justify-end">
          <Button type="submit" loading={save.isPending}>
            Save preferences
          </Button>
        </div>
      </form>
    </Panel>
  );
}

function AnswersForm({ initial }: { initial: Answer[] }) {
  const [rows, setRows] = useState(initial);
  const save = useAct((v: Answer[]) => api.saveAnswers(v), { success: 'Answers saved' });
  const edit = (i: number, p: Partial<Answer>) => setRows(rows.map((r, j) => (j === i ? { ...r, ...p } : r)));
  return (
    <Panel
      title="Screening answers"
      description="The agent only answers application questions it can answer from here or from the profile; anything else is sent to Needs you."
    >
      <div className="space-y-3">
        {rows.map((r, i) => (
          <div key={i} className="grid gap-4 rounded-lg border bg-muted/20 p-4 sm:grid-cols-[1fr_1fr_auto]">
            <TextField label="Question" value={r.question} onChange={(v) => edit(i, { question: v })} />
            <TextField label="Answer" value={r.answer} onChange={(v) => edit(i, { answer: v })} />
            <div className="flex items-end">
              <Button
                size="icon"
                variant="ghost"
                className="text-muted-foreground hover:text-destructive"
                aria-label="Remove answer"
                onClick={() => setRows(rows.filter((_, j) => j !== i))}
              >
                <Trash2Icon />
              </Button>
            </div>
          </div>
        ))}
        {rows.length === 0 && <p className="text-muted-foreground">No saved answers yet.</p>}
      </div>
      <Separator className="my-6" />
      <div className="flex justify-between gap-2">
        <Button variant="outline" onClick={() => setRows([...rows, { question: '', answer: '' }])}>
          <PlusIcon /> Add answer
        </Button>
        <Button loading={save.isPending} onClick={() => save.mutate(rows.filter((r) => r.question.trim()))}>
          Save answers
        </Button>
      </div>
    </Panel>
  );
}

const TAB_CONTENT = 'mt-4 data-[state=inactive]:hidden';

export function ProfilePage() {
  const q = useQuery({ queryKey: ['profile'], queryFn: api.profile });
  return (
    <>
      <PageHeader title="Profile" subtitle="Everything the agents know about you." />
      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile" className="px-3">Master profile</TabsTrigger>
          <TabsTrigger value="documents" className="px-3">Documents</TabsTrigger>
          <TabsTrigger value="preferences" className="px-3">Preferences</TabsTrigger>
          <TabsTrigger value="answers" className="px-3">Screening answers</TabsTrigger>
        </TabsList>
        <TabsContent value="documents" forceMount className={TAB_CONTENT}>
          <Documents />
        </TabsContent>
        <Async q={q}>
          {(d) => (
            <>
              <TabsContent value="profile" forceMount className={TAB_CONTENT}>
                {d.profile ? (
                  <ProfileForm key={JSON.stringify(d.profile)} initial={d.profile} />
                ) : (
                  <Panel title="Master profile">
                    <EmptyState title="No profile yet" hint="Upload your resume under Documents and choose Build profile from selected." />
                  </Panel>
                )}
              </TabsContent>
              <TabsContent value="preferences" forceMount className={TAB_CONTENT}>
                <PreferencesForm key={JSON.stringify(d.preferences)} initial={d.preferences} />
              </TabsContent>
              <TabsContent value="answers" forceMount className={TAB_CONTENT}>
                <AnswersForm key={JSON.stringify(d.answers)} initial={d.answers} />
              </TabsContent>
            </>
          )}
        </Async>
      </Tabs>
    </>
  );
}
