// Recent-search history — capped FIFO, persisted to localStorage.

import { HISTORY_KEY, HISTORY_LIMIT, type HistorySession, loadJson, saveJson } from '../storage';

class HistoryStore {
  list = $state<HistorySession[]>(loadJson<HistorySession[]>(HISTORY_KEY, []));

  constructor() {
    $effect.root(() => {
      $effect(() => saveJson(HISTORY_KEY, this.list));
    });
  }

  save(session: HistorySession): void {
    const without = this.list.filter((s) => s.id !== session.id);
    this.list = [session, ...without].slice(0, HISTORY_LIMIT);
  }

  remove(id: string): void {
    this.list = this.list.filter((s) => s.id !== id);
  }

  clear = (): void => {
    this.list = [];
  };
}

export const history = new HistoryStore();
export type { HistoryStore };
