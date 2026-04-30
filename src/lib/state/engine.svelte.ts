// llm-pick wrapper — exposes the module-scoped picker's reactive state plus
// the progressive-upgrade machinery: cloud serves the first request while
// local warms in background, then `availableSelection` flips to local once
// the engine is ready and subsequent calls cost nothing.

import { type DeviceProfile, isLocalSelection, type Selection, tiers as t } from 'llm-pick';
import { anthropicAdapter } from 'llm-pick/adapters/anthropic';
import { promptApiAdapter } from 'llm-pick/adapters/prompt-api';
import { transformersAdapter } from 'llm-pick/adapters/transformers';
import { webllmAdapter } from 'llm-pick/adapters/webllm';
import { pickerStore } from 'llm-pick/svelte';
import { browser } from '$app/environment';
import { type EngineState, type IconKind, selectionIcon, selectionLabel } from '../engine';
import { LOCAL_SYSTEM } from '../names';

// One picker for the lifetime of the page. Created lazily so SSR-import
// passes don't try to construct it.
const store = browser
  ? pickerStore({
      adapters: [
        promptApiAdapter({ systemPrompt: LOCAL_SYSTEM }),
        webllmAdapter({ systemPrompt: LOCAL_SYSTEM }),
        transformersAdapter({ systemPrompt: LOCAL_SYSTEM }),
        // Cloud is metadata-only here; the actual fetch lives in `lib/names.ts`.
        // `apiKey` only needs to be truthy for `isAvailable` to return true.
        anthropicAdapter({ apiKey: 'browser-direct' }),
      ],
      profile: {
        tiers: [
          t.adapter('prompt-api'), // tier 0: zero-download in-browser model
          t.cached, // tier 1: anything already on disk
          t.local, // tier 2: local needing first-time download
          t.cloud, // tier 3: cloud fallback
        ],
        // `prioritize: 'quality'` so we surface the largest viable model that
        // still passes adapter-level fit filters (webllm filters by gpuMaxBuffer,
        // transformers by WASM/GPU caps). With `'fit'` the picker fell back to
        // tiebreaking on tiny quality differences, picking the smallest survivor.
        soft: { prioritize: 'quality' as const, preferAlreadyCached: true },
      },
      // Skip the default Worker-based CPU bench — Vite has trouble serving the
      // worker file with the right MIME type. Hardcoded heuristics are accurate
      // enough for ranking; we re-enable the real bench once on npm.
      benchRunner: {
        network: async () => 10,
        cpu: async () => 1500,
        gpu: async () => 80,
      },
    })
  : null;

export class EnginePicker {
  deviceProfile = $state<DeviceProfile | null>(null);
  private selection = $state<Selection | null>(null);
  private availableSelection = $state<Selection | null>(null);
  private engineLoading = $state(false);
  private unsubscribers: Array<() => void> = [];

  constructor() {
    if (!store) return;

    this.unsubscribers.push(
      store.selection.subscribe((v) => (this.selection = v)),
      store.availableSelection.subscribe((v) => (this.availableSelection = v)),
      store.deviceProfile.subscribe((v) => (this.deviceProfile = v)),
      store.engineLoading.subscribe((v) => (this.engineLoading = v)),
    );

    $effect.root(() => {
      // Hard-bail to cloud on save-data, very slow networks, or tiny RAM.
      $effect(() => {
        const p = this.deviceProfile;
        if (!p || !store) return;
        const cloudOnly =
          p.saveData ||
          p.effectiveType === 'slow-2g' ||
          p.effectiveType === '2g' ||
          (p.deviceMemoryGB !== null && p.deviceMemoryGB < 2);
        if (cloudOnly) {
          store.picker.update({
            hard: {
              excludeFamilies: [
                'llama',
                'qwen',
                'phi',
                'gemma',
                'smollm',
                'deepseek',
                'mistral',
                'gemini',
              ],
            },
          });
        }
      });

      // Background warm: when the picker promotes a local engine to top-rank,
      // start its first-load eagerly so future calls don't pay the wait. Errors
      // are swallowed — `availableSelection` will simply stay on cloud.
      $effect(() => {
        if (this.selection && isLocalSelection(this.selection)) {
          this.selection.engine.warm?.().catch(() => {});
        }
      });
    });
  }

  get state(): EngineState {
    if (this.availableSelection === null && this.selection === null) return 'detecting';
    if (this.availableSelection === null && this.engineLoading) return 'loading';
    return 'ready';
  }

  get label(): string {
    return selectionLabel(this.availableSelection ?? this.selection);
  }

  get icon(): IconKind {
    return selectionIcon(this.availableSelection ?? this.selection);
  }

  get isWarming(): boolean {
    return this.engineLoading;
  }

  ensureSelection = async (): Promise<Selection | null> => {
    if (!store) return null;
    if (this.availableSelection) return this.availableSelection;
    if (this.selection) return this.selection;
    return store.picker.pickOnce({ wait: 'fresh' });
  };

  dispose = (): void => {
    for (const u of this.unsubscribers) u();
    this.unsubscribers = [];
    store?.destroy();
  };
}

export const engine = new EnginePicker();
