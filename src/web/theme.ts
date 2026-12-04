import { useSyncExternalStore } from 'react';

export type ThemeChoice = 'light' | 'dark' | 'system';

const KEY = 'kazi-theme';
const media = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set<() => void>();

let choice: ThemeChoice = (localStorage.getItem(KEY) as ThemeChoice | null) ?? 'system';

const resolve = (): 'light' | 'dark' => (choice === 'system' ? (media.matches ? 'dark' : 'light') : choice);

let snapshot = { choice, resolved: resolve() };

function apply() {
  snapshot = { choice, resolved: resolve() };
  document.documentElement.classList.toggle('dark', snapshot.resolved === 'dark');
  for (const l of listeners) l();
}

media.addEventListener('change', apply);
apply();

export function setTheme(next: ThemeChoice) {
  choice = next;
  localStorage.setItem(KEY, next);
  apply();
}

export function useTheme() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => snapshot,
  );
}
