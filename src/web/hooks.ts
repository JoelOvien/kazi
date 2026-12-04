import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api.ts';
import { toast } from './toast.ts';
import { confirm } from './confirm.tsx';

export const useStatus = () =>
  useQuery({
    queryKey: ['status'],
    queryFn: api.status,
    refetchInterval: (q) => (q.state.data && q.state.data.running.length > 0 ? 3000 : 15000),
  });

export const useEvents = (limit = 50) => useQuery({ queryKey: ['events', limit], queryFn: () => api.events(limit) });

export const useJobs = (stage?: string, q?: string) =>
  useQuery({ queryKey: ['jobs', stage ?? '', q ?? ''], queryFn: () => api.jobs(stage, q) });

export const useJob = (id: number, enabled = true) =>
  useQuery({ queryKey: ['job', id], queryFn: () => api.job(id), enabled: enabled && Number.isFinite(id) });

export const useEmails = (unmatched: boolean) =>
  useQuery({ queryKey: ['emails', unmatched], queryFn: () => api.emails(unmatched) });

export function useAct<V = void, R = unknown>(
  fn: (v: V) => Promise<R>,
  opts: { success?: string; onSuccess?: (r: R, v: V) => void } = {},
) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (r, v) => {
      void qc.invalidateQueries();
      if (opts.success) toast(opts.success);
      opts.onSuccess?.(r, v);
    },
    onError: (e) => toast(e.message, 'error'),
  });
}

export function useJobActions() {
  return {
    prepare: useAct((v: { id: number; note?: string; remember?: boolean }) => api.prepare(v.id, v), {
      success: 'Preparing application',
    }),
    approve: useAct((id: number) => api.approve(id), { success: 'Approved. Submitting now.' }),
    retry: useAct((id: number) => api.retryApply(id), { success: 'Agent is trying again' }),
    markApplied: useAct((id: number) => api.markApplied(id), { success: 'Marked as applied' }),
    dismiss: useAct((id: number) => api.dismiss(id), { success: 'Dismissed' }),
    restore: useAct((id: number) => api.restore(id), { success: 'Restored' }),
  };
}

export const confirmApprove = (title: string, company: string) =>
  confirm({
    title: `Submit to ${company}?`,
    description: `This sends a real application for "${title}" with the resume and cover letter as shown.`,
    action: 'Submit application',
  });
