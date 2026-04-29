// Recent-search history — capped FIFO, persisted to localStorage.

import { useEffect, useState } from 'react';
import { type HistorySession, HISTORY_KEY, HISTORY_LIMIT, loadJson, saveJson } from '../lib/storage';

export interface HistoryApi {
  list: HistorySession[];
  save: (session: HistorySession) => void; // upsert by id
  remove: (id: string) => void;
  clear: () => void;
}

export function useHistory(): HistoryApi {
  const [list, setList] = useState<HistorySession[]>(() => loadJson<HistorySession[]>(HISTORY_KEY, []));

  useEffect(() => { saveJson(HISTORY_KEY, list); }, [list]);

  return {
    list,
    save: (session) => setList((prev) => {
      const without = prev.filter((s) => s.id !== session.id);
      return [session, ...without].slice(0, HISTORY_LIMIT);
    }),
    remove: (id) => setList((prev) => prev.filter((s) => s.id !== id)),
    clear: () => setList([]),
  };
}
