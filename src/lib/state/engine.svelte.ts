// smart-llm-backed picker. Wraps smart-llm's `{ model, control }` into a
// Selection-shaped object that names.ts and the surrounding state code
// expect (the original llm-pick contract).
//
// Lifecycle:
//   1. Construct → kick off async probe (device caps + cache + prompt-api +
//      transformers-js support). Stay in 'detecting' state until the probe
//      resolves.
//   2. Build smartRouter with the resolved availability snapshot. Subscribe
//      to control.current → re-derive the wrapped Selection.
//   3. control.status flips to 'preparing' → engineLoading goes true while
//      the chosen webllm target downloads in the background; flips back to
//      'ready' on prep complete (with control.current swapping to the
//      newly-cached entry, firing 'upgrade').

import { generateText } from 'ai';
import {
  type AvailabilitySnapshot,
  type Control,
  createCacheProbe,
  modelIdOrThrow,
  probeDevice,
  smartRouter,
} from 'smart-llm';
import { browser } from '$app/environment';
import { type EngineState, type IconKind, selectionIcon, selectionLabel } from '../engine';
import { LOCAL_SYSTEM } from '../names';
import { type DeviceProfile, isLocalSelection, type LocalEngine, type Selection } from '../picker';

// Canonical webllm catalog ids the route is willing to use. Mirrors
// smart-llm's bundled catalog; we list them here so the cache probe knows
// which ones to ask about.
const WEBLLM_CANDIDATES = [
  'Llama-3.2-1B-Instruct-q4f16_1-MLC',
  'Llama-3.2-3B-Instruct-q4f16_1-MLC',
  'Llama-3.1-8B-Instruct-q4f16_1-MLC-1k',
] as const;

interface NavigatorWithExtras {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  connection?: { saveData?: boolean; effectiveType?: string; downlink?: number };
  storage?: { estimate?: () => Promise<{ quota?: number }> };
}

// Augment smart-llm's bare DeviceCapabilities with the fields the rest of
// domain-checker's UI was consuming from llm-pick's richer profile.
function readNavigatorExtras(): {
  cores: number;
  deviceMemoryGB: number | null;
  isMobile: boolean;
  saveData: boolean;
  effectiveType: string;
  downlinkMbps: number;
} {
  if (typeof navigator === 'undefined') {
    return {
      cores: 1,
      deviceMemoryGB: null,
      isMobile: false,
      saveData: false,
      effectiveType: '4g',
      downlinkMbps: 10,
    };
  }
  const nav = navigator as Navigator & NavigatorWithExtras;
  return {
    cores: nav.hardwareConcurrency ?? 4,
    deviceMemoryGB: nav.deviceMemory ?? null,
    isMobile: /Mobi|Android|iPhone|iPad|iPod/i.test(nav.userAgent),
    saveData: nav.connection?.saveData ?? false,
    effectiveType: nav.connection?.effectiveType ?? '4g',
    downlinkMbps: nav.connection?.downlink ?? 10,
  };
}

export class EnginePicker {
  deviceProfile = $state<DeviceProfile | null>(null);
  private currentSel = $state<Selection | null>(null);
  private engineLoading = $state(false);
  private booted = $state(false);
  private model: import('@ai-sdk/provider').LanguageModelV3 | null = null;
  private control: Control | null = null;
  private unsubscribers: Array<() => void> = [];

  constructor() {
    if (!browser) return;
    void this.boot();
  }

  private async boot(): Promise<void> {
    const dev = await probeDevice();
    const cacheProbe = createCacheProbe();
    const cached: string[] = [];
    for (const id of WEBLLM_CANDIDATES) if (await cacheProbe.isCached(id)) cached.push(id);

    const [browserAi, trj] = await Promise.all([
      import('@browser-ai/core'),
      import('@browser-ai/transformers-js'),
    ]);
    const promptApiSupported = browserAi.doesBrowserSupportBrowserAI();
    const transformersJsSupported = trj.doesBrowserSupportTransformersJS();

    const extras = readNavigatorExtras();
    let storageQuotaGB: number | null = null;
    try {
      const est = await (navigator as Navigator & NavigatorWithExtras).storage?.estimate?.();
      if (est?.quota) storageQuotaGB = est.quota / 1e9;
    } catch {
      /* ignore */
    }

    this.deviceProfile = {
      ...extras,
      hasGPU: dev.hasGPU,
      gpuMaxBuffer: dev.gpuMaxBuffer,
      gpuVendor: '',
      gpuArchitecture: '',
      storageQuotaGB,
      promptApiStatus: promptApiSupported ? 'available' : null,
    };

    const availability: AvailabilitySnapshot = {
      device: dev,
      cachedModels: new Set(cached.map((s) => modelIdOrThrow(`webllm/${s}`))),
      promptApi: promptApiSupported,
      transformersJs: transformersJsSupported,
    };

    // Anthropic only joins the candidate pool when a real API key is
    // available. Earlier llm-pick wiring used `apiKey: 'browser-direct'`
    // as a truthy placeholder; smart-llm honestly tries to use it,
    // surfaces fallback to cloud, then 401s. Better to skip anthropic
    // entirely without a real key — local engines + transformers-js still
    // serve, and the candidate list won't show false-positive cloud entries.
    const anthropicKey =
      typeof localStorage !== 'undefined' ? (localStorage.getItem('anthropic-api-key') ?? '') : '';
    const r = smartRouter(
      anthropicKey
        ? { providers: { anthropic: anthropicKey, local: true } }
        : { providers: { local: true } },
      { availability },
    );
    this.model = r.model;
    this.control = r.control;
    this.booted = true;
    this.refreshSelection();

    this.unsubscribers.push(
      r.control.current.subscribe(() => this.refreshSelection()),
      r.control.status.subscribe((s) => (this.engineLoading = s === 'preparing')),
    );

    // Dev-only routing diagnostics. Logs the initial candidate snapshot
    // (with available bits + tier-derived ordering) and every reactive
    // change after that. Combined with onUpgrade events, this is the
    // "why did smart-llm pick X" answer until the structured pickTrace
    // API lands upstream.
    if (import.meta.env?.DEV) {
      const fmtCandidates = (cs: readonly { id: string; score: number; available: boolean }[]) =>
        cs
          .map((c, i) => `${i + 1}. ${c.available ? '✓' : '✗'} ${c.id} (q=${c.score.toFixed(2)})`)
          .join('\n');
      console.info('[smart-llm] availability', {
        device: dev,
        cachedModels: cached,
        promptApi: promptApiSupported,
        transformersJs: transformersJsSupported,
      });
      console.info('[smart-llm] initial candidates\n' + fmtCandidates(r.control.candidates.get()));
      console.info('[smart-llm] initial current', r.control.current.get());
      this.unsubscribers.push(
        r.control.candidates.subscribe((cs) =>
          console.info('[smart-llm] candidates updated\n' + fmtCandidates(cs)),
        ),
        r.control.current.subscribe((cur) => console.info('[smart-llm] current →', cur)),
        r.control.status.subscribe((s) => console.info('[smart-llm] status →', s)),
        r.control.progress.subscribe((p) =>
          p === null
            ? console.info('[smart-llm] progress idle')
            : console.info(`[smart-llm] progress ${Math.round(p * 100)}%`),
        ),
        r.control.on('upgrade', ({ from, to }) =>
          console.info(`[smart-llm] upgrade ${from} → ${to}`),
        ),
        r.control.on('attempt', ({ id, ok, error }) =>
          console.info(
            `[smart-llm] attempt ${id} ${ok ? '✓' : `✗ ${error instanceof Error ? error.message : ''}`}`,
          ),
        ),
      );
    }

    if (this.currentSel && isLocalSelection(this.currentSel)) {
      this.currentSel.engine.warm?.().catch(() => {});
    }
  }

  private refreshSelection(): void {
    if (!this.control || !this.model) return;
    const cur = this.control.current.get();
    const adapterId = cur.provider;
    if (cur.local) {
      const localEngine: LocalEngine = {
        generate: makeGenerator(this.model, LOCAL_SYSTEM),
        // Smart-llm handles prep automatically on the first call, so warm()
        // is a no-op here. Keeping the hook for compatibility with the
        // existing `engine.warm()` call sites.
        warm: () => Promise.resolve(),
      };
      this.currentSel = { kind: 'local', id: cur.id, adapterId, engine: localEngine };
    } else {
      this.currentSel = {
        kind: 'cloud',
        id: cur.id,
        adapterId,
        model: cur.id.split('/').slice(1).join('/'),
        providerModel: this.model,
      };
    }
  }

  get state(): EngineState {
    if (!this.booted) return 'detecting';
    if (this.engineLoading) return 'loading';
    return this.currentSel ? 'ready' : 'pending';
  }

  get label(): string {
    return selectionLabel(this.currentSel);
  }

  get icon(): IconKind {
    return selectionIcon(this.currentSel);
  }

  get isWarming(): boolean {
    return this.engineLoading;
  }

  ensureSelection = async (): Promise<Selection | null> => {
    return this.currentSel;
  };

  dispose = (): void => {
    for (const u of this.unsubscribers) u();
    this.unsubscribers = [];
  };
}

function makeGenerator(
  model: import('@ai-sdk/provider').LanguageModelV3,
  systemPrompt: string,
): LocalEngine['generate'] {
  return async (prompt, opts = {}) => {
    const result = await generateText({
      model,
      system: systemPrompt,
      prompt,
      ...(opts.maxTokens !== undefined && { maxOutputTokens: opts.maxTokens }),
      ...(opts.temperature !== undefined && { temperature: opts.temperature }),
      ...(opts.signal !== undefined && { abortSignal: opts.signal }),
    });
    return result.text;
  };
}

export const engine = new EnginePicker();
