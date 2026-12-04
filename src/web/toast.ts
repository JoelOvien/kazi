import { toast as sonner } from 'sonner';

export function toast(text: string, tone: 'ok' | 'error' = 'ok') {
  if (tone === 'error') sonner.error(text, { duration: 8000 });
  else sonner.success(text);
}
