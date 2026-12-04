import type { AnchorHTMLAttributes, ComponentProps, ReactNode } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';
import type { LucideIcon } from 'lucide-react';
import { AlertCircleIcon, AlertTriangleIcon, InboxIcon, Loader2Icon, RotateCwIcon } from 'lucide-react';
import type { Outcome, Stage } from '../../shared/types.ts';
import { OUTCOME_LABEL, STAGE_LABEL } from '../labels.ts';
import { cn } from '@/lib/utils';
import { Button as UIButton } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Skeleton } from '@/components/ui/skeleton';

export type Tone = 'neutral' | 'info' | 'progress' | 'success' | 'warning' | 'danger' | 'violet' | 'offer';

const DOT: Record<Tone, string> = {
  neutral: 'bg-zinc-400',
  info: 'bg-sky-500',
  progress: 'bg-indigo-500',
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-red-500',
  violet: 'bg-violet-500',
  offer: 'bg-emerald-500',
};

const SOFT: Record<Tone, string> = {
  neutral: 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300',
  info: 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300',
  progress: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
  success: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  warning: 'bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300',
  danger: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300',
  violet: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  offer: 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-emerald-950',
};

export function StatusBadge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <Badge variant="outline" className={cn('gap-1.5 font-medium text-foreground', className)}>
      <span className={cn('size-1.5 rounded-full', DOT[tone])} />
      {children}
    </Badge>
  );
}

export function Tag({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <Badge className={cn('border-transparent font-medium', SOFT[tone], className)}>{children}</Badge>;
}

const STAGE_TONE: Record<Stage, Tone> = {
  new: 'neutral',
  low_fit: 'neutral',
  matched: 'info',
  preparing: 'progress',
  ready: 'warning',
  approved: 'progress',
  applying: 'progress',
  applied: 'success',
  needs_manual: 'danger',
  dismissed: 'neutral',
};

const OUTCOME_TONE: Record<Outcome, Tone> = {
  none: 'neutral',
  acknowledged: 'info',
  assessment: 'violet',
  interview: 'success',
  offer: 'offer',
  rejected: 'danger',
};

export const StageBadge = ({ stage }: { stage: Stage }) => <StatusBadge tone={STAGE_TONE[stage]}>{STAGE_LABEL[stage]}</StatusBadge>;

export const OutcomeBadge = ({ outcome }: { outcome: Outcome }) =>
  outcome === 'offer' ? (
    <Tag tone="offer">{OUTCOME_LABEL[outcome]}</Tag>
  ) : (
    <StatusBadge tone={OUTCOME_TONE[outcome]}>{OUTCOME_LABEL[outcome]}</StatusBadge>
  );

export function ScoreChip({ score, title }: { score: number | null | undefined; title?: string }) {
  if (score === null || score === undefined) {
    return <span className="inline-block min-w-10 text-center text-muted-foreground">–</span>;
  }
  const tone: Tone = score >= 75 ? 'success' : score >= 50 ? 'warning' : 'danger';
  return (
    <span
      title={title}
      className={cn('inline-flex h-6 min-w-10 items-center justify-center rounded-md px-1.5 text-xs font-semibold tabular-nums', SOFT[tone])}
    >
      {Math.round(score)}
    </span>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2Icon className={cn('size-4 animate-spin', className)} />;
}

type ButtonProps = ComponentProps<typeof UIButton> & { loading?: boolean };

export function Button({ loading, disabled, children, type = 'button', ...rest }: ButtonProps) {
  return (
    <UIButton type={type} disabled={disabled || loading} {...rest}>
      {loading && <Spinner />}
      {children}
    </UIButton>
  );
}

type LinkButtonProps = AnchorHTMLAttributes<HTMLAnchorElement> &
  Pick<ComponentProps<typeof UIButton>, 'variant' | 'size'>;

export function ExtButton({ variant = 'outline', size, children, ...rest }: LinkButtonProps) {
  return (
    <UIButton asChild variant={variant} size={size}>
      <a target="_blank" rel="noreferrer" {...rest}>
        {children}
      </a>
    </UIButton>
  );
}

export function ExtLink({ className, children, ...rest }: AnchorHTMLAttributes<HTMLAnchorElement>) {
  return (
    <a target="_blank" rel="noreferrer" {...rest} className={cn('font-medium underline-offset-4 hover:underline', className)}>
      {children}
    </a>
  );
}

export function Panel({
  title,
  description,
  actions,
  children,
  className,
  flush = false,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  flush?: boolean;
}) {
  const hasHeader = title || description || actions;
  return (
    <Card className={cn('gap-0 py-0', className)}>
      {hasHeader && (
        <CardHeader className={cn('py-4 [.border-b]:pb-4', flush && 'border-b')}>
          {title && <CardTitle>{title}</CardTitle>}
          {description && <CardDescription>{description}</CardDescription>}
          {actions && <CardAction className="flex flex-wrap items-center gap-2">{actions}</CardAction>}
        </CardHeader>
      )}
      <CardContent className={cn(flush ? 'px-0' : 'pb-6', flush || hasHeader ? '' : 'pt-6')}>{children}</CardContent>
    </Card>
  );
}

export function EmptyState({
  title,
  hint,
  action,
  icon: Icon = InboxIcon,
}: {
  title: string;
  hint?: ReactNode;
  action?: ReactNode;
  icon?: LucideIcon;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-12 text-center">
      <div className="mb-1 grid size-10 place-items-center rounded-full bg-muted">
        <Icon className="size-5 text-muted-foreground" />
      </div>
      <p className="font-medium">{title}</p>
      {hint && <p className="max-w-md text-muted-foreground">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Loading({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-6" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-5" style={{ width: `${90 - i * 12}%` }} />
      ))}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div className="p-4">
      <Alert variant="destructive">
        <AlertCircleIcon />
        <AlertTitle>Something went wrong</AlertTitle>
        <AlertDescription>
          <p>{error.message}</p>
          {onRetry && (
            <Button size="sm" variant="outline" className="mt-2 text-foreground" onClick={onRetry}>
              <RotateCwIcon /> Try again
            </Button>
          )}
        </AlertDescription>
      </Alert>
    </div>
  );
}

export function Async<T>({ q, children, rows }: { q: UseQueryResult<T>; children: (data: T) => ReactNode; rows?: number }) {
  if (q.isPending) return <Loading rows={rows} />;
  if (q.isError) return <ErrorState error={q.error} onRetry={() => void q.refetch()} />;
  return <>{children(q.data)}</>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Warning({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Alert variant="warning">
      <AlertTriangleIcon />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

export function ErrorNote({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <Alert variant="destructive">
      <AlertCircleIcon />
      {title && <AlertTitle>{title}</AlertTitle>}
      <AlertDescription>{children}</AlertDescription>
    </Alert>
  );
}

export function Muted({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('text-muted-foreground', className)}>{children}</span>;
}

export function Bullets({ items }: { items: string[] }) {
  if (items.length === 0) return <Muted>None</Muted>;
  return (
    <ul className="list-disc space-y-1 pl-4 marker:text-muted-foreground">
      {items.map((x, i) => (
        <li key={i}>{x}</li>
      ))}
    </ul>
  );
}

export function Chips({ items, tone = 'neutral' }: { items: string[]; tone?: Tone }) {
  if (items.length === 0) return <Muted>None</Muted>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((x, i) => (
        <Tag key={i} tone={tone}>
          {x}
        </Tag>
      ))}
    </div>
  );
}

export function Labeled({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <div className="mb-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase">{label}</div>
      {children}
    </div>
  );
}
