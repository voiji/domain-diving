// llm-pick wrapper — exposes the module-scoped picker's reactive state to
// the rest of the app. The first-load "warming" flag is sourced from the
// picker itself (`engineLoading`), so we don't track it manually.

import { useEffect } from 'react';
import { createPicker, tiers as t, type DeviceProfile, type Selection } from 'llm-pick';
import { usePicker } from 'llm-pick/react';
import { promptApiAdapter } from 'llm-pick/adapters/prompt-api';
import { webllmAdapter } from 'llm-pick/adapters/webllm';
import { transformersAdapter } from 'llm-pick/adapters/transformers';
import { anthropicAdapter } from 'llm-pick/adapters/anthropic';

import { LOCAL_SYSTEM } from '../lib/names';
import { type EngineState, type IconKind, selectionLabel, selectionIcon } from '../lib/engine';

// One picker for the lifetime of the page. llm-pick's React hook is
// subscription-only by design — see the rationale in usePicker's docs.
const picker = createPicker({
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
      t.cached,                 // tier 1: anything already on disk
      t.local,                  // tier 2: local needing first-time download
      t.cloud,                  // tier 3: cloud fallback
    ],
    // `prioritize: 'quality'` so we surface the largest viable model that
    // still passes adapter-level fit filters (webllm filters by gpuMaxBuffer,
    // transformers by WASM/GPU caps). With `'fit'` the picker fell back to
    // tiebreaking on tiny quality differences, picking the smallest survivor.
    soft: { prioritize: 'quality', preferAlreadyCached: true },
  },
  // Skip the default Worker-based CPU bench — Vite + bun-link have trouble
  // serving the worker file with the right MIME type. Hardcoded heuristics
  // are accurate enough for ranking; we re-enable the real bench once on npm.
  benchRunner: {
    network: async () => 10,
    cpu: async () => 1500,
    gpu: async () => 80,
  },
});

export interface EngineApi {
  deviceProfile: DeviceProfile | null;
  state: EngineState;
  label: string;
  icon: IconKind;
  isWarming: boolean;
  ensureSelection: () => Promise<Selection | null>;
}

export function useEnginePicker(): EngineApi {
  const { selection, deviceProfile, engineLoading } = usePicker(picker);

  // Hard-bail to cloud on save-data, very slow networks, or tiny RAM.
  useEffect(() => {
    if (!deviceProfile) return;
    const cloudOnly =
      deviceProfile.saveData ||
      deviceProfile.effectiveType === 'slow-2g' ||
      deviceProfile.effectiveType === '2g' ||
      (deviceProfile.deviceMemoryGB !== null && deviceProfile.deviceMemoryGB < 2);
    if (cloudOnly) {
      picker.update({
        hard: {
          excludeFamilies: ['llama', 'qwen', 'phi', 'gemma', 'smollm', 'deepseek', 'mistral', 'gemini'],
        },
      });
    }
  }, [deviceProfile]);

  const ensureSelection = async (): Promise<Selection | null> => {
    if (selection) return selection;
    return picker.pickOnce({ wait: 'fresh' });
  };

  const state: EngineState =
    selection === null ? 'detecting' : engineLoading ? 'loading' : 'ready';

  return {
    deviceProfile,
    state,
    label: selectionLabel(selection),
    icon: selectionIcon(selection),
    isWarming: engineLoading,
    ensureSelection,
  };
}
