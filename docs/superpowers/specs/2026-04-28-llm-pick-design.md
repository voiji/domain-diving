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

### Package layout (single package, subpath exports)

One npm package — `llm-pick` — with `package.json` `exports` map declaring subpaths. Tree-shakeable; hosts pay only for what they import.

```
llm-pick/                            # one package
  ./                                 # createPicker, signal, scoring, profiles, benchmarks
  ./react                            # usePicker() hook
  ./svelte                           # pickerStore() for Svelte 5
  ./contract-tests                   # adapter contract test suite

  # Local adapters (browser-only) — provide catalog AND runner
  ./adapters/prompt-api
  ./adapters/webllm
  ./adapters/transformers

  # Cloud adapters (browser + Node + Edge) — provide catalog + metadata + optional usage probe; NO runner
  ./adapters/anthropic
  ./adapters/openai
  ./adapters/google
  ./adapters/groq
  ./adapters/mistral
```

Hosts:
```ts
import { createPicker } from 'llm-pick';
import { webllmAdapter } from 'llm-pick/adapters/webllm';
import { anthropicAdapter } from 'llm-pick/adapters/anthropic';
```

Single npm install, single version, single repo. Tree-shaking gives the same bundle benefit as separate packages. Splitting into multiple packages remains an option later if maintenance demands it; this trade trades upfront publishing overhead for a future migration cost we may never pay.

**Peer dependencies declared per subpath** (so unused subpaths don't drag deps):
- `./react` → `peerDependency: react`
- `./svelte` → `peerDependency: svelte`
- `./adapters/webllm` → `peerDependency: @mlc-ai/web-llm`
- `./adapters/transformers` → `peerDependency: @huggingface/transformers`
- `./adapters/anthropic` → `peerDependency: @anthropic-ai/sdk` (optional — adapter only needs metadata, but having SDK enables richer probes)
- etc.

**Boundary discipline (enforced by lint rules in monorepo, not package boundaries):**
- Core (`./`) never imports from `./adapters/*`.
- Adapters never import from each other.
- Hosts compose at integration time.

Cloud adapter subpaths work in any JS runtime (just HTTP). Local adapter subpaths are browser-only and throw at import time on Node.

### Why not bridge packages for AI SDK / LangChain?

Earlier draft included `@llm-pick/bridge-ai-sdk` etc. Removed, because it implied the picker is a runtime. **The picker is a recommender.** For cloud, it returns `{ provider, model }` and the host wires that into whatever SDK they use. For local, the picker ships a runner only because no third-party SDK exists for browser-local LLMs — that's a coverage gap, not a runtime ambition.

## Public API

### `createPicker`

```ts
const picker = createPicker({
  adapters: Adapter[],
  profile: ProfilePresetName | ProfileConfig,    // default 'sensible-default'
  cacheTTL?: { network?: Duration, cpu?: Duration, gpu?: Duration, usage?: Duration },
  runtime?: 'browser' | 'server',                 // auto-detected; explicit for SSR
  freshTimeout?: Duration,                        // default '5s' — cap for pickOnce({wait:'fresh'})
  // injection points (mainly for tests):
  storage?: { get(k): string|null; set(k,v): void },
  benchRunner?: { network(): Promise<number>; cpu(): Promise<number>; gpu(): Promise<number> },
  clock?: { now(): number },
});

// Duration is either a number (milliseconds) or a string of the form
// '<n><unit>' where unit is 's' | 'm' | 'h' | 'd'. Examples: 250, '6h', '5s', '7d'.
type Duration = number | `${number}${'s' | 'm' | 'h' | 'd'}`;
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

picker.pickOnce(overrides?: Partial<ProfileConfig> & { wait?: 'cached' | 'fresh', timeoutMs?: number }): Promise<Selection | null>
  // sugar — resolves on next valid selection.
  // wait: 'cached' (default) returns whatever's available now; 'fresh' awaits bench refresh,
  //   capped by freshTimeout (default 5s). On timeout, resolves with whatever's currently best.
  // timeoutMs overrides freshTimeout for this call.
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

  provider: string;             // 'anthropic' | 'openai' | 'google' | 'groq' | 'mistral' | custom
                                // — kept as `string` for extensibility; built-in adapters use the literal forms above
  model: string;                // 'claude-haiku-4-5' — pass to your SDK; adapter is authoritative
                                // about which model id to recommend (pinned vs aliased)
  tier: 'free' | 'paid';
  contextWindow: number;
  costPerMTokInput?: number;
  costPerMTokOutput?: number;
  usage?: UsageStatus;             // adapter-reported, multi-dimensional
  tightestQuotaPct?: number;       // 0..1; min(remaining/limit) across all limits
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

interface DeviceProfile {
  cores: number;
  deviceMemoryGB: number | null;            // navigator.deviceMemory; capped at 8GB
  hasGPU: boolean;
  gpuMaxBuffer: number;                     // bytes
  gpuVendor: string;
  gpuArchitecture: string;
  isMobile: boolean;
  saveData: boolean;
  effectiveType: '4g' | '5g' | '3g' | '2g' | 'slow-2g' | string;
  downlinkMbps: number;
  storageQuotaGB: number | null;
  promptApiStatus: 'available' | 'downloadable' | 'downloading' | 'unavailable' | null;
  // benchmark-derived; null when probe not yet complete
  cpuBenchScore: number | null;             // ops/200ms in a normalized matmul workload
  gpuBenchScore: number | null;             // tok/s estimate from compute shader
  networkMbps: number | null;               // measured throughput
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
  // Multiple concurrent limits — adapter reports all that apply.
  // Picker's quota score uses the most-constraining limit (lowest remaining %).
  limits: UsageLimit[];
}

interface UsageLimit {
  used: number;
  limit: number;
  unit: 'requests' | 'tokens';
  window: 'minute' | 'hour' | 'day' | 'month';
  resetAt?: Date;
}
```

Adapter implementations import the contract test suite from `llm-pick/contract-tests` and run it in their own test files for forward-compat.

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
  // All score functions return ABSOLUTE 0..1 — independent of other registered adapters.
  qualityScore(entry): number;
  speedScore(entry): number;
  fitScore(entry): number;
  costScore(entry): number;
  remainingQuotaPct(entry): number | null;     // null if quota unknown for this entry
}
```

### Pick algorithm

1. **Hard filter** — drop entries failing any `hard` constraint.
2. **Tier resolution** — if `tiers` is defined: assign each surviving entry to its first matching tier using **absolute scores** (or `none` → drop). If `tiers` is undefined: every surviving entry goes to a single implicit tier (no ordinal exclusion; pure soft-sort).
3. **Soft sort** — within each tier, sort by weighted **absolute score sum** from `soft`.
4. **Final order** — concatenate tiers ascending, soft-sort within. Top is `selection`; full sequence is `list`.

### Two kinds of score (important)

**Absolute scores**: deterministic 0..1 values computed from `(catalog entry + bench cache + device profile)` alone. Adding or removing other adapters does NOT change an entry's absolute score. Predicates (`t.minQuality(0.7)`) and `PredicateContext.qualityScore(entry)` always return absolute scores. This makes tier predicates stable and meaningful — `0.7` means "objectively quality at this level", not "in the top 30% of currently registered models".

**Relative scores**: emitted on `Selection.score` for display purposes only. Computed as the entry's weighted-absolute-score-sum normalized to `[0,1]` *within the current candidate set* — useful for UI "this is 0.92 of the best available" but irrelevant to tier matching.

Tier predicates and soft-sort use absolute. Display uses relative. Never mix.

### Profile composition

```ts
import { composeProfile, profiles } from 'llm-pick';

const myProfile = composeProfile(profiles.sensibleDefault, {
  hard: { excludeFamilies: ['gemma'] },
  soft: { preferLocal: true },
});
```

Deep-merges `hard` and `soft`. Replaces `tiers` outright if provided in the patch (replacing tiers piecemeal is too error-prone).

### Built-in profiles

Each preset is a `ProfileConfig` exported as a const from `llm-pick` (e.g., `profiles.sensibleDefault`).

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
import { tiers as t } from 'llm-pick';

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

All run in parallel during `init()`. All cache to localStorage under the namespaced key `llm-pick.bench.v1`. Stale → trigger async refresh (does NOT block pick).

**Concurrency**: multiple `createPicker` instances on the same page share the bench cache. Writes are last-write-wins (no locking). Acceptable since each axis converges to similar values in steady state.

**Worker packaging**: the CPU bench worker is a small standalone module shipped inside `llm-pick`. Bundlers detect it via the standard `new Worker(new URL('./bench-worker.js', import.meta.url), { type: 'module' })` pattern. Hosts using Vite, Webpack 5, esbuild, or Bun bundle it automatically; older bundlers may need a worker-loader plugin.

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
| Adapter contract conformance | `bun test` running shared suite imported from `llm-pick/contract-tests` |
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
import { createPicker, tiers as t } from 'llm-pick';
import { promptApiAdapter } from 'llm-pick/adapters/prompt-api';
import { webllmAdapter } from 'llm-pick/adapters/webllm';
import { transformersAdapter } from 'llm-pick/adapters/transformers';
import { anthropicAdapter } from 'llm-pick/adapters/anthropic';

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

- Single semver track for the whole package.
- `Adapter` contract additions (new optional methods) → minor bump.
- `Adapter` contract changes (new required method, signature change) → major bump; all bundled adapters updated in the same release.
- `CatalogEntry` shape changes follow the same rules.
- Subpath `exports` map is part of the public contract — removing or renaming a subpath is a breaking change.

## Out of scope (v1)

- Multimodal models (vision, audio).
- Embeddings models.
- Function-calling / tool-use abstraction (host SDKs handle it).
- Browser-side Ollama discovery (could be a future adapter package).
- Cost-tracking / billing integration.
- A/B testing / shadow ranking.

## Open items

- Initial repo location: standalone repo (`github.com/<user>/llm-pick`) vs nested workspace inside domain-finder. Recommend **standalone** to encourage clean separation; domain-finder consumes via published version or local `file:` link during dev.
- Migration plan for domain-finder: keep current inline picker working; integrate `llm-pick` as additive in a follow-up PR; remove old code only after parity.
- Initial adapter scope for v1 release: ship the core entry point + react + svelte subpaths + 3 local adapters + 2 cloud adapters (anthropic, google for free-tier). Other cloud adapters land in v1.1.
- Adding/removing adapters at runtime is not supported in v1; adapters are registered once at `createPicker` time.
