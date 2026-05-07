// Local equivalents of llm-pick's Selection / DeviceProfile shapes.
// domain-checker's older code was wired to llm-pick's surface; smart-llm
// returns LanguageModelV3 + Control instead. We adapt by wrapping
// smart-llm output into Selection-shaped objects so names.ts /
// state/domain-search.svelte.ts / components/EngineBadge.svelte continue
// working without churn.

import type { LanguageModelV3 } from '@ai-sdk/provider';

export interface DeviceProfile {
  cores: number;
  deviceMemoryGB: number | null;
  hasGPU: boolean;
  gpuMaxBuffer: number;
  gpuVendor: string;
  gpuArchitecture: string;
  isMobile: boolean;
  saveData: boolean;
  effectiveType: string;
  downlinkMbps: number;
  storageQuotaGB: number | null;
  /** Truthy when Chrome's Built-in Prompt API ("Gemini Nano") is reachable. */
  promptApiStatus: 'available' | 'downloadable' | 'downloading' | null;
}

export interface LocalEngine {
  generate(
    prompt: string,
    opts?: { signal?: AbortSignal; maxTokens?: number; temperature?: number },
  ): Promise<string>;
  warm?: () => Promise<void>;
}

export interface LocalSelection {
  readonly kind: 'local';
  readonly id: string;
  readonly adapterId: string;
  readonly engine: LocalEngine;
}

export interface CloudSelection {
  readonly kind: 'cloud';
  readonly id: string;
  readonly adapterId: string;
  /** Provider's model id (suffix after the canonical 'provider/' prefix). */
  readonly model: string;
  /** AI SDK V3 model object — pass to generateText / streamText. */
  readonly providerModel: LanguageModelV3;
}

export type Selection = LocalSelection | CloudSelection;

export function isLocalSelection(s: Selection | null | undefined): s is LocalSelection {
  return !!s && s.kind === 'local';
}

export function isCloudSelection(s: Selection | null | undefined): s is CloudSelection {
  return !!s && s.kind === 'cloud';
}
