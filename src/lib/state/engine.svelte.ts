// smart-llm-backed picker. Wraps smart-llm's `{ model, control }` into a
// Selection-shaped object that names.ts and the surrounding state code
// expect (the original llm-pick contract).
//
// Lifecycle:
//   1. Construct → kick off async probe (device caps + cache + prompt-api +
//      transformers-js support). Stay in 'detecting' state until the probe
//      resolves.
//   2. Build createRouter with the resolved availability snapshot. Subscribe
//      to control.current → re-derive the wrapped Selection.
//   3. control.status flips to 'preparing' → engineLoading goes true while
//      the chosen webllm target downloads in the background; flips back to
//      'ready' on prep complete (with control.current swapping to the
//      newly-cached entry, firing 'upgrade').

import { generateText } from 'ai';
import {
  type AvailabilitySnapshot,
  type Control,
  createRouter,
  modelIdOrThrow,
  probeBrowser,
} from 'local-first-ai';
import { promptApi } from 'local-first-ai/prompt-api';
import { buildRegistry } from 'local-first-ai/registry';
import { transformersJs } from 'local-first-ai/transformers-js';
import { webllm } from 'local-first-ai/webllm';
import { browser } from '$app/environment';
import { type EngineState, type IconKind, selectionIcon, selectionLabel } from '../engine';
import { LOCAL_SYSTEM } from '../names';
import { type DeviceProfile, isLocalSelection, type LocalEngine, type Selection } from '../picker';

// transformers-js cache probe — smart-llm's own isCached for transformers-js
// checks the *base* model id (e.g. meta-llama/Llama-3.2-1B-Instruct), but
// transformers.js fetches from the catalog repo (e.g. onnx-community/...),
// so we probe the fetch URL directly. Driven from the smart-llm registry so
// any model upstream adds becomes probable automatically — no mirrored list
// to drift out of sync.
// The local engines: the router and probeBrowser take the same list.
const LOCAL = [webllm, transformersJs, promptApi] as const;

const TRANSFORMERS_CACHE_NAME = 'transformers-cache';

function allTransformersIds(): readonly string[] {
  const registry = buildRegistry(['transformers-js']);
  return (registry.byProvider.get('transformers-js') ?? []).map((e) => e.id);
}

async function isTransformersCached(catalogId: string): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  // catalogId is the full registry id, e.g. "transformers-js/onnx-community/…".
  // Strip the provider prefix to get the HF repo path that ends up in
  // Cache API entries.
  const hfPath = catalogId.slice('transformers-js/'.length);
  try {
    const cache = await caches.open(TRANSFORMERS_CACHE_NAME);
    const keys = await cache.keys();
    return keys.some((req) => req.url.includes(hfPath));
  } catch {
    return false;
  }
}

// `doesBrowserSupportTransformersJS()` returns true on Safari (it just checks
// for WebGPU or WebAssembly), but Safari's per-tab memory budget reliably
// OOMs partway through loading the 1B+ chat models in our catalog
// (`RangeError: Out of memory` thrown async during `_initializeModel`).
// Smart-llm has no graceful recovery — the unhandled rejection escapes the
// request flow and leaves the engine in a half-initialized state.
//
// Block transformers-js generation on Safari outright. The reranker uses a
// 25 MB MiniLM separately; that fits and stays enabled.
function isSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  // Excludes Chrome/Chromium-based browsers (which also have "Safari" in UA)
  // and the iOS Chrome/Firefox variants (Crios/Fxios) which run on WebKit
  // but inherit Safari's memory ceiling.
  return /Safari/.test(ua) && !/Chrome|Chromium|Edg|OPR/.test(ua);
}

// Firefox `Response` constructor caps ArrayBuffer body at 2 GB
// (Mozilla bug 1467809). transformers.js `storeCachedResource` wraps
// model weights in `new Response(arrayBuffer)` before `cache.put()` —
// throws synchronously for any model file >2 GB (Llama-3.2-1B fp16
// onnx_data, Qwen2.5-1.5B, larger). Smart-llm's prep target downloads
// the highest-quality uncached local entry in the background, which on
// Firefox routinely picks a >2 GB transformers-js entry and crashes
// the load.
//
// Block transformers-js generation on Firefox; webllm + cloud cover it.
function isFirefox(): boolean {
  if (typeof navigator === 'undefined') return false;
  // Excludes iOS Firefox (Fxios) — runs on WebKit, not Gecko, no Cache
  // API 2 GB cap. Already covered by the Safari block anyway.
  return /Firefox/.test(navigator.userAgent) && !/Fxios/.test(navigator.userAgent);
}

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
  private model: import('@ai-sdk/provider').LanguageModelV4 | null = null;
  private control: Control | null = null;
  private unsubscribers: Array<() => void> = [];

  constructor() {
    if (!browser) return;
    void this.boot();
  }

  private async boot(): Promise<void> {
    // probeBrowser() drives the webllm cache probe from local-first-ai's full
    // registry by default — every webllm entry upstream ships gets probed
    // automatically. We layer a transformers-js cache probe on top because
    // local-first-ai's own transformers-js probe checks the wrong id (see
    // isTransformersCached).
    const [snapshot, transformersHits] = await Promise.all([
      probeBrowser({ local: LOCAL }),
      Promise.all(
        allTransformersIds().map(async (id) => ({ id, cached: await isTransformersCached(id) })),
      ),
    ]);
    const cachedTransformers = transformersHits.filter((h) => h.cached).map((h) => h.id);

    // See isSafari() / isFirefox() comments — block transformers-js generation
    // on browsers where the loader reliably crashes for our catalog sizes
    // regardless of what smart-llm's support probe reports.
    const transformersJsSupported = (snapshot.transformersJs ?? false) && !isSafari();
    // && !isFirefox();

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
      hasGPU: snapshot.device.hasGPU,
      gpuMaxBuffer: snapshot.device.gpuMaxBuffer,
      gpuVendor: '',
      gpuArchitecture: '',
      storageQuotaGB,
      promptApiStatus: snapshot.promptApi ? 'available' : null,
    };

    const availability: AvailabilitySnapshot = isFirefox()
      ? { ...snapshot, device: { ...snapshot.device, hasGPU: false, tabBudgetMB: 16384 } }
      : {
          ...snapshot,
          cachedModels: new Set([
            ...snapshot.cachedModels,
            ...cachedTransformers.map((id) => modelIdOrThrow(id)),
          ]),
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
    const r = createRouter(
      anthropicKey
        ? {
            providers: {
              // A key in the browser: Anthropic refuses the request on CORS
              // without this header. The key is the user's own (localStorage).
              anthropic: {
                apiKey: anthropicKey,
                headers: { 'anthropic-dangerous-direct-browser-access': 'true' },
              },
              local: LOCAL,
            },
          }
        : { providers: { local: LOCAL } },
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
      const cachedWebllm = [...snapshot.cachedModels]
        .filter((id) => id.startsWith('webllm/'))
        .map((id) => id.slice('webllm/'.length));
      console.info('[smart-llm] availability', {
        device: snapshot.device,
        tabBudgetMB: snapshot.device.tabBudgetMB,
        memoryGB: snapshot.device.memoryGB,
        hasGPU: snapshot.device.hasGPU,
        gpuMaxBufferMB: snapshot.device.gpuMaxBuffer
          ? Math.round(snapshot.device.gpuMaxBuffer / 1024 / 1024)
          : null,
        cachedWebllm,
        cachedTransformers,
        promptApi: snapshot.promptApi ?? false,
        transformersJs: transformersJsSupported,
        ...(isSafari() && { transformersJsBlocked: 'safari-oom' }),
        // ...(isFirefox() && { transformersJsBlocked: 'firefox-cache-2gb' }),
        anthropicKey: anthropicKey ? 'present' : 'missing',
      });
      console.info('[smart-llm] initial candidates\n' + fmtCandidates(r.control.candidates.get()));
      console.info({ lol: window.crossOriginIsolated });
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
  model: import('@ai-sdk/provider').LanguageModelV4,
  systemPrompt: string,
): LocalEngine['generate'] {
  return async (prompt, opts = {}) => {
    if (import.meta.env?.DEV) {
      const charCount = (systemPrompt?.length ?? 0) + prompt.length;
      console.info('[smart-llm] generate request', {
        promptChars: prompt.length,
        systemChars: systemPrompt?.length ?? 0,
        totalChars: charCount,
        longContext: charCount > 32000,
        maxTokens: opts.maxTokens,
      });
    }
    try {
      const result = await generateText({
        model,
        system: systemPrompt,
        prompt,
        ...(opts.maxTokens !== undefined && { maxOutputTokens: opts.maxTokens }),
        ...(opts.temperature !== undefined && { temperature: opts.temperature }),
        ...(opts.signal !== undefined && { abortSignal: opts.signal }),
      });
      return result.text;
    } catch (err) {
      if (import.meta.env?.DEV) {
        console.error('[smart-llm] generate failed', {
          name: err instanceof Error ? err.name : 'unknown',
          message: err instanceof Error ? err.message : String(err),
          reason: (err as { reason?: string })?.reason,
          attempts: (err as { attempts?: unknown[] })?.attempts?.length,
        });
      }
      throw err;
    }
  };
}

export const engine = new EnginePicker();
