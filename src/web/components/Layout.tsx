import { useEffect, useRef } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import type { LucideIcon } from 'lucide-react';
import {
  BriefcaseIcon,
  CheckCheckIcon,
  ClipboardCheckIcon,
  HandIcon,
  LayoutDashboardIcon,
  LightbulbIcon,
  MonitorIcon,
  MoonIcon,
  SettingsIcon,
  SunIcon,
  UserIcon,
} from 'lucide-react';
import { useStatus } from '../hooks.ts';
import { RUN_LABEL } from '../labels.ts';
import { setTheme, useTheme } from '../theme.ts';
import type { ThemeChoice } from '../theme.ts';
import { ConfirmHost } from '../confirm.tsx';
import { Spinner } from './common.tsx';
import { cn } from '@/lib/utils';
import { Toaster } from '@/components/ui/sonner';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';

type Item = { to: string; label: string; icon: LucideIcon; badge?: number; end?: boolean; urgent?: boolean };

function NavItem({ to, label, icon: Icon, badge, end, urgent }: Item) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'flex h-8 items-center gap-2.5 rounded-md px-2.5 font-medium whitespace-nowrap transition-colors',
          isActive
            ? 'bg-sidebar-accent text-sidebar-accent-foreground'
            : 'text-muted-foreground hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
        )
      }
    >
      <Icon className="size-4 shrink-0" />
      <span className="flex-1">{label}</span>
      {badge ? (
        <span
          className={cn(
            'ml-2 grid h-5 min-w-5 place-items-center rounded-full px-1.5 text-xs font-semibold tabular-nums',
            urgent ? 'bg-red-500 text-white' : 'bg-primary text-primary-foreground',
          )}
        >
          {badge}
        </span>
      ) : null}
    </NavLink>
  );
}

function NavGroup({ label, items }: { label: string; items: Item[] }) {
  return (
    <div className="flex gap-1 md:flex-col">
      <div className="hidden px-2.5 pt-4 pb-1 text-xs font-medium text-muted-foreground/80 md:block">{label}</div>
      {items.map((i) => (
        <NavItem key={i.to} {...i} />
      ))}
    </div>
  );
}

const THEMES: { id: ThemeChoice; icon: LucideIcon; label: string }[] = [
  { id: 'light', icon: SunIcon, label: 'Light' },
  { id: 'dark', icon: MoonIcon, label: 'Dark' },
  { id: 'system', icon: MonitorIcon, label: 'System' },
];

function ThemeSwitch() {
  const { choice } = useTheme();
  return (
    <div className="flex items-center gap-0.5 rounded-lg border bg-background p-0.5">
      {THEMES.map((t) => (
        <Tooltip key={t.id}>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-sm"
              className={cn('size-7', choice === t.id && 'bg-accent text-accent-foreground')}
              aria-pressed={choice === t.id}
              aria-label={`${t.label} theme`}
              onClick={() => setTheme(t.id)}
            >
              <t.icon className="size-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t.label}</TooltipContent>
        </Tooltip>
      ))}
    </div>
  );
}

function AgentStatus() {
  const status = useStatus();
  const data = status.data;
  if (status.isError && !data) {
    return (
      <span className="flex items-center gap-2 text-destructive">
        <span className="size-2 rounded-full bg-red-500" />
        Cannot reach the Kazi server. Retrying...
      </span>
    );
  }
  if (!data) return <span className="text-muted-foreground">Connecting...</span>;
  if (data.running.length === 0) {
    return (
      <span className="flex items-center gap-2 text-muted-foreground">
        <span className="size-2 rounded-full bg-emerald-500" />
        Idle · no agents running
      </span>
    );
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      {data.running.map((r) => (
        <span
          key={r.id}
          className="flex min-w-0 items-center gap-1.5 rounded-full border bg-background py-0.5 pr-2.5 pl-2 text-xs"
        >
          <Spinner className="size-3.5 text-indigo-500" />
          <span className="font-medium">{RUN_LABEL[r.kind]}</span>
          {r.summary && <span className="truncate text-muted-foreground">{r.summary}</span>}
        </span>
      ))}
    </div>
  );
}

export function Layout() {
  const qc = useQueryClient();
  const status = useStatus();
  const data = status.data;
  const seen = useRef<Set<number>>(new Set());

  useEffect(() => {
    if (!data) return;
    const now = new Set(data.running.map((r) => r.id));
    const finished = [...seen.current].some((id) => !now.has(id));
    seen.current = now;
    if (finished) void qc.invalidateQueries({ predicate: (q) => q.queryKey[0] !== 'status' });
  }, [data, qc]);

  return (
    <TooltipProvider>
      <div className="flex min-h-screen flex-col md:flex-row">
        <aside className="border-b bg-sidebar text-sidebar-foreground md:sticky md:top-0 md:flex md:h-screen md:w-60 md:shrink-0 md:flex-col md:border-r md:border-b-0">
          <div className="flex h-14 items-center gap-2.5 px-4">
            <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
              <BriefcaseIcon className="size-4" />
            </span>
            <div className="leading-tight">
              <div className="font-semibold">Kazi</div>
              <div className="text-xs text-muted-foreground">Application agents</div>
            </div>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:gap-0 md:overflow-y-auto">
            <NavGroup label="Pipeline" items={[
              { to: '/', label: 'Overview', icon: LayoutDashboardIcon, end: true },
              { to: '/jobs', label: 'Jobs', icon: BriefcaseIcon },
              { to: '/approvals', label: 'Approvals', icon: ClipboardCheckIcon, badge: data?.counts.ready },
              { to: '/manual', label: 'Needs you', icon: HandIcon, badge: data?.counts.needs_manual, urgent: true },
              { to: '/applied', label: 'Applied', icon: CheckCheckIcon },
            ]} />
            <NavGroup label="Learn" items={[{ to: '/insights', label: 'Insights', icon: LightbulbIcon }]} />
            <NavGroup label="Configure" items={[
              { to: '/profile', label: 'Profile', icon: UserIcon },
              { to: '/settings', label: 'Settings', icon: SettingsIcon },
            ]} />
          </nav>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex min-h-14 items-center justify-between gap-4 border-b bg-background/80 px-4 py-2 backdrop-blur md:px-8">
            <AgentStatus />
            <ThemeSwitch />
          </header>
          <main className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-8">
            <Outlet />
          </main>
        </div>
      </div>
      <Toaster position="bottom-right" richColors closeButton />
      <ConfirmHost />
    </TooltipProvider>
  );
}
