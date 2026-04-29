// Favorites — saved domains with the originating idea, persisted to localStorage.

import { useEffect, useState } from 'react';
import type { NameResult } from '../lib/names';
import { type Favorite, FAVORITES_KEY, loadJson, saveJson } from '../lib/storage';

export interface FavoritesApi {
  list: Favorite[];
  has: (domain: string) => boolean;
  toggle: (row: NameResult, idea: string) => void;
}

export function useFavorites(): FavoritesApi {
  const [list, setList] = useState<Favorite[]>(() => loadJson<Favorite[]>(FAVORITES_KEY, []));

  useEffect(() => { saveJson(FAVORITES_KEY, list); }, [list]);

  return {
    list,
    has: (domain) => list.some((f) => f.domain === domain),
    toggle: (row, idea) => setList((prev) =>
      prev.some((f) => f.domain === row.domain)
        ? prev.filter((f) => f.domain !== row.domain)
        : [{ ...row, savedAt: Date.now(), idea }, ...prev]
    ),
  };
}
