// Persistence — favorites + recent-search history live in localStorage.
// Quota / private-mode failures are silently swallowed; the app still works,
// it just won't remember across reloads.

import type { AttemptRow, NameResult } from './names';

export const FAVORITES_KEY = 'domain-finder.favorites.v1';
export const HISTORY_KEY = 'domain-finder.history.v1';
export const HISTORY_LIMIT = 20;
export const TONE_KEY = 'domain-finder.tone.v1';

export interface Favorite extends NameResult {
  savedAt: number;
  idea: string;
}

export interface HistorySession {
  id: string;
  idea: string;
  startedAt: number;
  endedAt: number;
  attempts: AttemptRow[];
  tlds: string[];
}

export function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota / private mode */
  }
}

export function timeAgo(ms: number): string {
  const s = Math.floor((Date.now() - ms) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}
