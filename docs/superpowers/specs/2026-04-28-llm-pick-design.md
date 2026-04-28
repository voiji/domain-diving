# `llm-pick` — Portable LLM Recommender for Browser Apps

**Status**: Design (2026-04-28)
**Driver**: domain-finder (and future projects)

## Problem

Browser apps that want to use LLMs face a messy decision: Prompt API if available, WebLLM 1B/3B if the device handles it, Transformers.js as a fallback, or a cloud API. Today this picking lives inline (`domain-finder.tsx` has ~200 lines of probing + ladder construction). It's not portable and can't express richer policies like "Prompt API → cached strong model → fast-loading local → cloud passing a quality bar".

`llm-pick` extracts the recommender into a small, framework-agnostic library that scales from "tell me which engine to use" to "give me a ranked list of free cloud tiers with quota awareness for SSR".

## Non-goals

- **Not** a unified LLM runtime. Cloud calls are the host's job — picker returns model names + provider metadata, host uses Vercel AI SDK / LangChain / Mastra / their own SDK.
- **Not** a server-side inference manager. (Compare to `llm-checker`, which manages Ollama. We're a recommender.)
- **Not** a credential vault. Adapters handle their own keys.
- **Not** for picking between non-LLM models (image, embeddings) — text generation only in v1.

## Scope

### Models covered

- **Local (browser)**: Chrome Prompt API (Gemini Nano), WebLLM model registry (~40 models across Llama, Qwen, Phi, Gemma, DeepSeek, Mistral families), Transformers.js (any HF ONNX text-gen).
- **Cloud (from browser or server)**: Anthropic, OpenAI, Google Gemini API, Groq, Mistral. New providers are new adapter packages.

### Runtime targets

- Browser: full functionality (device probes, benchmarks, local execution).
- Node / Edge (SSR): cloud-only ranking (skips device probes, runs adapter `getCatalog` + `getUsage`).

## Architecture

### Package layout (monorepo)

```
@llm-pick/core              — recommender, signal primitive, scoring, profiles, benchmarks
@llm-pick/react             — usePicker() hook
@llm-pick/svelte            — pickerStore() for Svelte 5

# Local adapters (browser-only) — provide catalog AND runner
@llm-pick/adapter-prompt-api
@llm-pick/adapter-webllm
@llm-pick/adapter-transformers

# Cloud adapters (browser + Node + Edge) — provide catalog + metadata + optional usage probe; NO runner
@llm-pick/adapter-anthropic
@llm-pick/adapter-openai
@llm-pick/adapter-google
@llm-pick/adapter-groq
@llm-pick/adapter-mistral
```

11 packages total. Boundary discipline:
- Core never imports from any adapter.
- Adapters never import from each other.
- Hosts compose at integration time.

Cloud adapters work in any JS runtime (just HTTP). Local adapters are browser-only.

### Why not bridge packages for AI SDK / LangChain?

Earlier draft included `@llm-pick/bridge-ai-sdk` etc. Removed, because it implied the picker is a runtime. **The picker is a recommender.** For cloud, it returns `{ provider, model }` and the host wires that into whatever SDK they use. For local, the picker ships a runner only because no third-party SDK exists for browser-local LLMs — that's a coverage gap, not a runtime ambition.

## Public API

### `createPicker`

```ts
const picker = createPicker({
  adapters: Adapter[],
  profile: ProfilePresetName | ProfileConfig,    // default 'sensible-default'
  cacheTTL?: { network?: '6h', cpu?: '24h', gpu?: '24h' },
  runtime?: 'browser' | 'server',                 // auto-detected; explicit for SSR
  // injection points (mainly for tests):
  storage?: { get(k): string|null; set(k,v): void },
  benchRunner?: { network(): Promise<number>; cpu(): Promise<number>; gpu(): Promise<number> },
  clock?: { now(): number },
});
```

### Signal primitives

Signal contract is `{ get(): T; subscribe(fn: (v:T)=>void): () => void }` — TC39-Signals-shaped, Svelte-store-compatible (`subscribe` calls fn synchronously with current value first, then on each change).

```ts
picker.selection            // Signal<Selection | null>
picker.list                 // Signal<Selection[]>
picker.profile              // Signal<ProfileConfig>
picker.deviceProfile        // Signal<DeviceProfile | null>
```

### Methods

```ts
picker.update(patch: Partial<ProfileConfig>): void
  // shallow-merge into profile, re-pick, emit if changed. Doesn't re-measure.

picker.refresh(): Promise<void>
  // invalidate bench cache, re-run probes + benchmarks.
  // resolves when all in-flight refreshes complete.

picker.pickOnce(overrides?: Partial<ProfileConfig> & { wait?: 'cached' | 'fresh' }): Promise<Selection | null>
  // sugar — resolves on next valid selection.
  // wait: 'cached' (default) returns whatever's available now; 'fresh' awaits bench refresh.
  // overrides apply for this call only — picker state unchanged.

picker.pickList(overrides?): Promise<Selection[]>

picker.dispose(): void
  // abort all in-flight, terminate workers, drop subscribers.
```

### `Selection` shape

```ts
type Selection =
  | LocalSelection
  | CloudSelection;

interface LocalSelection {
  kind: 'local';
  id: string;                   // catalog entry id
  adapterId: string;            // 'prompt-api' | 'webllm' | 'transformers'
  score: number;                // normalized 0..1
  reasoning: Reasoning;
  engine: Engine;               // ready-to-call (no SDK exists for browser-local)
}

interface CloudSelection {
  kind: 'cloud';
  id: string;
  adapterId: string;            // 'anthropic' | 'openai' | ...
  score: number;
  reasoning: Reasoning;

  provider: string;             // 'anthropic'
  model: string;                // 'claude-haiku-4-5' — pass to your SDK
  tier: 'free' | 'paid';
  contextWindow: number;
  costPerMTokInput?: number;
  costPerMTokOutput?: number;
  remainingQuota?: { used: number; limit: number; unit: 'requests' | 'tokens'; resetAt?: Date };
  sdkHint?: string;             // informational, e.g. '@ai-sdk/anthropic'
}

interface Reasoning {
  matchedTier: number | null;
  scoreBreakdown: { quality: number; speed: number; fit: number; cost: number; cached: number; private: number };
  degraded?: ('network' | 'cpu' | 'gpu' | 'usage')[];     // benchmark fell back to defaults
  excluded?: { id: string; reason: string }[];             // why other entries didn't make it
}
```

### `Engine` (local-only)

```ts
interface Engine {
  generate(prompt: string, opts?: GenOpts): Promise<string>;
  generateStream?(prompt: string, opts?: GenOpts): AsyncIterable<string>;
  unload(): Promise<void>;
}

interface GenOpts {
  signal?: AbortSignal;
  maxTokens?: number;
  temperature?: number;
  onToken?: (t: string) => void;
}
```

### Adapter contract

```ts
interface Adapter {
  id: string;
  kind: 'local' | 'cloud';

  isAvailable(profile: DeviceProfile): boolean | Promise<boolean>;
  getCatalog(): CatalogEntry[] | Promise<CatalogEntry[]>;

  // Local-only
  createEngine?(entry: CatalogEntry): Engine;

  // Cloud-only
  getUsage?(): Promise<UsageStatus | null>;
}

interface CatalogEntry {
  id: string;
  family: string;                  // 'llama' | 'qwen' | 'claude' | ...
  paramsB?: number;                // billions
  quant?: 'q4' | 'q4f16' | 'q8' | 'fp16';
  downloadMB?: number;             // first-time fetch size
  contextWindow: number;
  requiresGPU?: boolean;
  isMobile?: 'ok' | 'avoid' | 'no';

  // cloud only
  provider?: string;
  tier?: 'free' | 'paid';
  costPerMTokInput?: number;
  costPerMTokOutput?: number;
  freeTierLimits?: { requests?: number; tokens?: number; window?: 'day'|'minute'|'month' };
}

interface UsageStatus {
  used: number;
  limit: number;
  unit: 'requests' | 'tokens';
  resetAt?: Date;
}
```

Adapter packages export contract test suite from `@llm-pick/core/contract-tests` and run it in their own test files for forward-compat.

## Profile system

### Shape

```ts
type Profile = ProfilePresetName | ProfileConfig;

interface ProfileConfig {
  hard: HardLimits;
  tiers?: TierPredicate[];
  soft: SoftPreferences;
}

interface HardLimits {
  maxDownloadMB?: number;          // auto-derived from networkMbps × tolerableLoadSec if omitted
  tolerableLoadSec?: number;       // default 30
  requirePrivate?: boolean;
  requireOffline?: boolean;
  excludeMobile?: boolean;
  excludeFamilies?: string[];
  excludeProviders?: string[];
  requireFreeTier?: boolean;
  minContextWindow?: number;
}

interface SoftPreferences {
  prioritize?: 'quality' | 'speed' | 'fit' | 'cost' | 'cached';
  weights?: { quality?: number; speed?: number; fit?: number; cost?: number; cached?: number; private?: number };
  preferLocal?: boolean;
  preferAlreadyCached?: boolean;
  preferFreeTier?: boolean;
}

type TierPredicate = (entry: CatalogEntry, ctx: PredicateContext) => boolean;

interface PredicateContext {
  adapterAvailable: boolean;
  isCached(entry): boolean;
  estimatedLoadSec(entry): number;
  qualityScore(entry): number;     // 0..1
  speedScore(entry): number;
  fitScore(entry): number;
  costScore(entry): number;
  remainingQuotaPct(entry): number | null;
}
```

### Pick algorithm

1. **Hard filter** — drop entries failing any `hard` constraint.
2. **Tier resolution** — if `tiers` is defined: assign each surviving entry to its first matching tier (or `none` → drop). If `tiers` is undefined: every surviving entry goes to a single implicit tier (no ordinal exclusion; pure soft-sort).
3. **Soft sort** — within each tier, sort by weighted score from `soft`.
4. **Final order** — concatenate tiers ascending, soft-sort within. Top is `selection`; full sequence is `list`.

Score normalization: every axis is normalized to 0..1 *during* pick using the current candidate set as the reference range. Emitted `score` field is the soft-sort weighted sum normalized to 0..1.

### Built-in profiles

Each preset is a `ProfileConfig` exported as a const from core.

| Name | Intent |
|---|---|
| `sensible-default` | auto-tune; tier cached → local-≤30s → cloud-quality≥0.5; prioritize fit |
| `quality` | best model that fits; allow large downloads; prioritize quality |
| `speed` | low first-token latency; tier cached → small-local → fastest cloud |
| `private` | `requirePrivate: true`; local-only |
| `offline` | `requireOffline: true`; cached-only |
| `instant` | only already-cached + Prompt API when `available` |
| `cheapest-cloud` | `requireFreeTier: true`; rank by remaining quota |
| `free-cloud-cascade` | rank free tiers by quota; paid only as last resort |

### Tier composition helpers

```ts
import { tiers as t } from '@llm-pick/core';

profile: {
  tiers: [
    t.adapter('prompt-api'),
    t.cached.and(t.minParams(1)),
    t.local.and(t.maxLoadSec(10)),
    t.cloud.and(t.minQuality(0.7)),
  ],
}
```

Equivalent to writing the predicates by hand. Helpers exposed:

| Helper | Meaning |
|---|---|
| `t.adapter(id)` | entry comes from a specific adapter |
| `t.local` / `t.cloud` | entry kind |
| `t.cached` | bytes already on disk (`ctx.isCached(entry)`) |
| `t.minParams(b)` | `entry.paramsB ?? 0 >= b` |
| `t.maxLoadSec(s)` | `ctx.estimatedLoadSec(entry) <= s` |
| `t.minQuality(q)` | `ctx.qualityScore(entry) >= q` |
| `t.minQuota(pct)` | `ctx.remainingQuotaPct(entry) >= pct` (false if quota unknown) |
| `pred.and(other)` / `pred.or(other)` | combinators |
| `t.not(pred)` | negation |

## Scoring formulas

Each catalog entry receives normalized 0..1 scores on six axes:

| Axis | Formula |
|---|---|
| Q (quality) | family reputation × log10(paramsB+1) − quant penalty; cloud uses published bench scores |
| S (speed) | cpuBench/gpuBench × tok/s estimate / model-size factor; cloud uses provider latency stats |
| F (fit) | min(memHeadroom, storageHeadroom, networkHeadroom); cached entries get +0.3 boost |
| C (cost) | 1 − normalized USD/Mtok; local = 1.0; free-tier = 1.0 until quota approaches limit |
| Cd (cached) | 1.0 if bytes on disk, else 0 |
| P (private) | 1.0 if local, else 0 |

Soft-sort score = Σ weights × axis_score. `prioritize: 'quality'` is sugar for `weights: { quality: 1, others: 0.1 }`.

Reasoning emitted with each selection includes per-axis score + which axes drove the rank.

## Benchmarks

### Active probes (cached + revalidate)

| Probe | Method | Cost (cold) | TTL |
|---|---|---|---|
| Network | fetch ~100KB calibration asset, measure throughput | 200–1500ms | 6h |
| CPU | matmul microbench in Worker, ops/200ms window | ~200ms | 24h |
| GPU | WebGPU compute shader; matmul throughput | ~500ms | 24h |

All run in parallel during `init()`. All cache to localStorage under `llm-pick.bench.v1`. Stale → trigger async refresh (does NOT block pick).

### Static signals (no probe)

- `navigator.hardwareConcurrency` (cores)
- `navigator.deviceMemory` (RAM, capped at 8GB by browser)
- `navigator.connection.{saveData, effectiveType, downlink}`
- `navigator.storage.estimate()` (quota)
- `navigator.userAgent` (mobile detection regex)
- WebGPU adapter limits (`maxBufferSize`, vendor, architecture)
- Prompt API `LanguageModel.availability()`

## Performance targets

| Path | Budget |
|---|---|
| Cold start (first ever, parallel I/O) | ≤600ms p95 |
| Warm start (everything cached) | ≤5ms p95 |
| Re-pick after `update(patch)` | ≤1ms p95 |
| Pick computation (filter + tier + sort, ~150 entries) | ≤5ms |
| SSR pick (cloud-only, no probes) | ≤1ms |

Strategies:
- Two-phase emit: pick from cached/static immediately; refine on bench refresh.
- Pre-warm on `createPicker`: probes start in background, no `await`.
- Adapter parallelism: `Promise.all` on `isAvailable`/`getCatalog`/`getUsage`.
- CPU bench in Worker.
- Static catalogs (module-level consts).
- Predicate context memoized per pick.
- In-flight cancellation when `pickOnce` re-called.
- Selection diffing (re-emit only on `id` or `degraded` change).
- `eagerProbe: false` escape hatch for sub-ms cached-only picks.
- Per-step I/O caps: any probe > budget proceeds without it, sets `degraded`.

## Lifecycle & data flow

```
createPicker(opts)
  ├─ freeze profile, register adapters
  ├─ selection.set(null)  // 'detecting'
  └─ kick off init() in background

init() (parallel):
  ├─ readBenchCache()
  ├─ probeDeviceStatic()
  ├─ Promise.all(adapters.map(a => [a.isAvailable(), a.getCatalog()]))
  ├─ for cloud adapters using quota signals: a.getUsage()
  └─ for stale bench axes: scheduleRefresh()

  Each completion writes its slice → re-pick → emit if diff.
```

`update(patch)`: shallow-merges profile, re-picks, emits if changed. No re-measurement.

`refresh()`: invalidates bench cache, re-runs `init()`. Resolves when all refreshes complete.

`dispose()`: aborts everything, unsubscribes, terminates workers.

## Error handling

| Step | Failure mode | Effect |
|---|---|---|
| `adapter.isAvailable()` throws | treat as `false`, log in dev | adapter excluded |
| `adapter.getCatalog()` throws | empty catalog, log | no entries from this adapter |
| `adapter.getUsage()` throws | `null` | static tier metadata used; `degraded: 'usage'` |
| Network bench fails | last-known-good or default 5 Mbps | `degraded: 'network'` |
| CPU bench fails | last-known-good or cores × heuristic | `degraded: 'cpu'` |
| GPU bench fails | `gpuMaxBuffer` heuristic | `degraded: 'gpu'` |
| All adapters unavailable | `selection.set(null)` | reasoning = "no engine available" |
| Engine.generate throws | propagated | host concern |

## Testing

### Runner: bun test

| Scope | Tooling |
|---|---|
| Core unit + framework wrappers | `bun test` + happy-dom |
| Adapter unit | `bun test` with `mock.module` for fetch/imports |
| Local adapter browser integration | Playwright (separate harness) |
| Adapter contract conformance | `bun test` running shared suite from `@llm-pick/core/contract-tests` |
| Built-in profile snapshots | `bun test` snapshot |

### DI for testability

Storage, benchRunner, clock are injectable. Tests run in pure Node with deterministic Map-backed storage, stub bench values, fake clock.

### Required scenarios

1. Hard-limit exclusion (`requirePrivate` drops cloud).
2. Tier cascade (entry assigned to first matching tier only).
3. Two-phase emit (initial from cache; refined on bench refresh).
4. Re-emission gating (identical pick doesn't notify).
5. Adapter throw → graceful exclusion, no crash.
6. Quota probe failure → static tier fallback.
7. SSR mode → no device probes, pick is pure metadata.
8. Stale bench TTL → async refresh triggered, old value used in interim.
9. `dispose()` → workers terminated, fetches aborted, no leaked subscribers.
10. Profile preset equivalence (named preset = its decomposed `ProfileConfig`).

## Concrete example: domain-finder usage

User's stated cascade: Prompt API → cached strong model → fast-loading local → cloud passing benchmark.

```ts
import { createPicker, tiers as t } from '@llm-pick/core';
import { promptApiAdapter } from '@llm-pick/adapter-prompt-api';
import { webllmAdapter } from '@llm-pick/adapter-webllm';
import { transformersAdapter } from '@llm-pick/adapter-transformers';
import { anthropicAdapter } from '@llm-pick/adapter-anthropic';

const picker = createPicker({
  adapters: [
    promptApiAdapter(),
    webllmAdapter(),
    transformersAdapter(),
    anthropicAdapter({ apiKey: import.meta.env.VITE_ANTHROPIC_KEY }),
  ],
  profile: {
    hard: {},
    tiers: [
      t.adapter('prompt-api'),
      t.cached.and(t.minParams(1)),
      t.local.and(t.maxLoadSec(10)),
      t.cloud.and(t.minQuality(0.7)),
    ],
    soft: { prioritize: 'quality' },
  },
});

const sel = await picker.pickOnce();
if (!sel) throw new Error('no engine available');

if (sel.kind === 'local') {
  const text = await sel.engine.generate(prompt);
  // ...
} else {
  // sel.kind === 'cloud'; host uses their SDK
  const m = anthropic(sel.model);
  const text = await streamText({ model: m, prompt });
  // ...
}
```

## Versioning & adapter contract stability

- Core `1.0.0` ships the `Adapter` contract above.
- Contract changes (new required method, signature change) → core major bump; adapters must update.
- Adding optional methods to the contract → core minor bump; adapters can ignore.
- Adapters declare `peerDependencies: { "@llm-pick/core": "^1.0.0" }`.
- Catalog entry shape changes follow the same rules.

## Out of scope (v1)

- Multimodal models (vision, audio).
- Embeddings models.
- Function-calling / tool-use abstraction (host SDKs handle it).
- Browser-side Ollama discovery (could be a future adapter package).
- Cost-tracking / billing integration.
- A/B testing / shadow ranking.

## Open items

- Initial monorepo location: standalone repo (`github.com/<user>/llm-pick`) vs nested workspace inside domain-finder. Recommend **standalone** to encourage clean separation; domain-finder consumes via published packages or local file: link during dev.
- Migration plan for domain-finder: keep current inline picker working; integrate `llm-pick` as additive in a follow-up PR; remove old code only after parity.
- Initial adapter scope for v1 release: probably ship core + react + svelte + 3 local adapters + 2 cloud adapters (anthropic, google for free-tier). Other clouds in v1.1.
