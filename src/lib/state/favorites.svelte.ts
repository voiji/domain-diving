// Favorites — saved domains with the originating idea, persisted to localStorage.

import type { NameResult } from '../names';
import { FAVORITES_KEY, type Favorite, loadJson, saveJson } from '../storage';

class FavoritesStore {
  list = $state<Favorite[]>(loadJson<Favorite[]>(FAVORITES_KEY, []));

  constructor() {
    $effect.root(() => {
      $effect(() => saveJson(FAVORITES_KEY, this.list));
    });
  }

  has(domain: string): boolean {
    return this.list.some((f) => f.domain === domain);
  }

  toggle(row: NameResult, idea: string): void {
    const exists = this.list.some((f) => f.domain === row.domain);
    this.list = exists
      ? this.list.filter((f) => f.domain !== row.domain)
      : [{ ...row, savedAt: Date.now(), idea }, ...this.list];
  }
}

export const favorites = new FavoritesStore();
export type { FavoritesStore };
