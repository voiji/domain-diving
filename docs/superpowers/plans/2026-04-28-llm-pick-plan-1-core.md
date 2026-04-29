# llm-pick Plan 1 — Core foundations

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the publishable core of `llm-pick` v0.1 — signal primitive, profile system, scoring, benchmarks, pick algorithm, contract test suite — with no real adapters yet. Verifies the architecture against stub adapters.

**Architecture:** Single npm package `llm-pick` with subpath exports. Pure TypeScript, no framework deps in core. DI ports for storage/clock/benchRunner so unit tests run in pure Node. bun test as the runner. Reactive selection via signal-like primitive (`get()` + `subscribe(fn)`).

**Tech Stack:** TypeScript 5.x, Bun, bun test, happy-dom (test-only), tsup (build).

**Spec:** `docs/superpowers/specs/2026-04-28-llm-pick-design.md`

---

## File structure

Each file has one clear responsibility. Tasks below produce these files in dependency order.

```
llm-pick/
├── package.json
├── tsconfig.json
├── bunfig.toml
├── tsup.config.ts
├── src/
│   ├── index.ts              # public entry — re-exports
│   ├── duration.ts           # Duration type + parseDuration
│   ├── signal.ts             # Signal<T> primitive
│   ├── ports.ts              # Storage / Clock / BenchRunner DI interfaces + defaults
│   ├── engine.ts             # Engine + GenOpts types
│   ├── usage.ts              # UsageStatus + UsageLimit types
│   ├── catalog.ts            # CatalogEntry type
│   ├── selection.ts          # Selection (Local/Cloud) + Reasoning types
│   ├── adapter.ts            # Adapter contract type + DeviceProfile
│   ├── device.ts             # probeDeviceStatic()
│   ├── benches.ts            # bench cache + bench runners
│   ├── bench-worker.ts       # CPU bench worker entry
│   ├── scoring.ts            # absolute scoring axes
│   ├── profile.ts            # ProfileConfig + composeProfile
│   ├── tiers.ts              # tier predicate helpers
│   ├── pick.ts               # pick algorithm (filter → tier → soft sort)
│   ├── profiles.ts           # built-in presets
│   ├── picker.ts             # createPicker factory
│   └── contract-tests/
│       └── index.ts          # adapter contract test runner
└── tests/
    ├── setup.ts              # happy-dom registrator
    ├── duration.test.ts
    ├── signal.test.ts
    ├── ports.test.ts
    ├── device.test.ts
    ├── benches.test.ts
    ├── scoring.test.ts
    ├── profile.test.ts
    ├── tiers.test.ts
    ├── pick.test.ts
    ├── profiles.test.ts
    ├── picker.test.ts
    └── contract-tests.test.ts
```

---

### Task 1: Project scaffold

**Files:**
- Create: `package.json`
- Create: `tsconfig.json`
- Create: `bunfig.toml`
- Create: `.gitignore`

- [ ] **Step 1: Init repo**

```bash
mkdir -p ~/my-dev/llm-pick && cd ~/my-dev/llm-pick && git init
```

- [ ] **Step 2: Write package.json**

```json
{
  "name": "llm-pick",
  "version": "0.1.0",
  "description": "Portable LLM recommender for browser apps",
  "type": "module",
  "main": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js"
    },
    "./contract-tests": {
      "types": "./dist/contract-tests/index.d.ts",
      "import": "./dist/contract-tests/index.js"
    }
  },
  "files": ["dist"],
  "scripts": {
    "build": "tsup",
    "test": "bun test",
    "typecheck": "tsc --noEmit"
  },
  "devDependencies": {
    "@happy-dom/global-registrator": "^15.0.0",
    "@types/bun": "latest",
    "tsup": "^8.0.0",
    "typescript": "^5.4.0"
  }
}
```

- [ ] **Step 3: Write tsconfig.json**

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "lib": ["ES2022", "DOM", "DOM.Iterable", "WebWorker"],
    "strict": true,
    "noUncheckedIndexedAccess": true,
    "exactOptionalPropertyTypes": true,
    "noEmit": true,
    "declaration": true,
    "types": ["bun-types"],
    "skipLibCheck": true,
    "isolatedModules": true,
    "esModuleInterop": true,
    "resolveJsonModule": true
  },
  "include": ["src/**/*", "tests/**/*"],
  "exclude": ["node_modules", "dist"]
}
```

(`noEmit: true` because `tsup` handles emit — the `tsc --noEmit` script just typechecks. `rootDir` and `outDir` are intentionally absent to allow `tests/` to be included alongside `src/`.)

- [ ] **Step 4: Write bunfig.toml**

```toml
[test]
preload = ["./tests/setup.ts"]
```

- [ ] **Step 5: Write tests/setup.ts**

```ts
import { GlobalRegistrator } from '@happy-dom/global-registrator';
GlobalRegistrator.register();
```

- [ ] **Step 6: Write .gitignore**

```
node_modules/
dist/
.DS_Store
*.log
```

- [ ] **Step 7: Install dependencies**

Run: `bun install`
Expected: lockfile created, no errors.

- [ ] **Step 8: Verify scaffold compiles**

Run: `bun run typecheck`
Expected: no errors.

- [ ] **Step 9: Commit**

```bash
git add .
git commit -m "feat: project scaffold with bun + tsup + happy-dom"
```

---

### Task 2: Duration type and parser

**Files:**
- Create: `src/duration.ts`
- Test: `tests/duration.test.ts`

- [ ] **Step 1: Write the failing tests**

`tests/duration.test.ts`:
```ts
import { describe, it, expect } from 'bun:test';
import { parseDuration } from '../src/duration';

describe('parseDuration', () => {
  it('returns numbers as-is (treated as ms)', () => {
    expect(parseDuration(0)).toBe(0);
    expect(parseDuration(250)).toBe(250);
    expect(parseDuration(1_000_000)).toBe(1_000_000);
  });

  it('parses seconds suffix', () => {
    expect(parseDuration('1s')).toBe(1_000);
    expect(parseDuration('30s')).toBe(30_000);
  });

  it('parses minutes suffix', () => {
    expect(parseDuration('1m')).toBe(60_000);
    expect(parseDuration('5m')).toBe(300_000);
  });

  it('parses hours suffix', () => {
    expect(parseDuration('1h')).toBe(3_600_000);
    expect(parseDuration('6h')).toBe(21_600_000);
  });

  it('parses days suffix', () => {
    expect(parseDuration('1d')).toBe(86_400_000);
    expect(parseDuration('7d')).toBe(604_800_000);
  });

  it('throws on invalid format', () => {
    expect(() => parseDuration('5x' as never)).toThrow();
    expect(() => parseDuration('abc' as never)).toThrow();
    expect(() => parseDuration('' as never)).toThrow();
  });

  it('rejects negative numbers', () => {
    expect(() => parseDuration(-1)).toThrow();
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test tests/duration.test.ts`
Expected: FAIL — module './src/duration' not found.

- [ ] **Step 3: Implement Duration**

`src/duration.ts`:
```ts
export type Duration = number | `${number}${'s' | 'm' | 'h' | 'd'}`;

const UNIT_MS: Record<string, number> = {
  s: 1_000,
  m: 60_000,
  h: 3_600_000,
  d: 86_400_000,
};

export function parseDuration(d: Duration): number {
  if (typeof d === 'number') {
    if (d < 0 || !Number.isFinite(d)) throw new Error(`Invalid duration: ${d}`);
    return d;
  }
  const m = d.match(/^(\d+)([smhd])$/);
  if (!m) throw new Error(`Invalid duration string: "${d}"`);
  const value = Number(m[1]);
  const unit = m[2]!;
  return value * UNIT_MS[unit]!;
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test tests/duration.test.ts`
Expected: PASS — all 7 tests green.

- [ ] **Step 5: Commit**

```bash
git add src/duration.ts tests/duration.test.ts
git commit -m "feat(core): add Duration type and parser"
```

---

### Task 3: Signal primitive

**Files:**
- Create: `src/signal.ts`
- Test: `tests/signal.test.ts`

- [ ] **Step 1: Write the failing tests**

`tests/signal.test.ts`:
```ts
import { describe, it, expect, mock } from 'bun:test';
import { createSignal } from '../src/signal';

describe('createSignal', () => {
  it('exposes initial value via get()', () => {
    const s = createSignal<number>(42);
    expect(s.get()).toBe(42);
  });

  it('updates value via set()', () => {
    const s = createSignal(0);
    s.set(99);
    expect(s.get()).toBe(99);
  });

  it('subscribe() calls fn synchronously with current value', () => {
    const s = createSignal('hello');
    const fn = mock();
    s.subscribe(fn);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith('hello');
  });

  it('subscribers receive updates on set()', () => {
    const s = createSignal(0);
    const fn = mock();
    s.subscribe(fn);
    s.set(1);
    s.set(2);
    expect(fn).toHaveBeenCalledTimes(3);
    expect(fn).toHaveBeenLastCalledWith(2);
  });

  it('unsubscribe stops further notifications', () => {
    const s = createSignal(0);
    const fn = mock();
    const unsub = s.subscribe(fn);
    fn.mockClear();
    unsub();
    s.set(1);
    expect(fn).not.toHaveBeenCalled();
  });

  it('unsubscribe is idempotent', () => {
    const s = createSignal(0);
    const fn = mock();
    const unsub = s.subscribe(fn);
    unsub();
    unsub();
    s.set(1);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('multiple subscribers all notified', () => {
    const s = createSignal(0);
    const a = mock();
    const b = mock();
    s.subscribe(a);
    s.subscribe(b);
    s.set(1);
    expect(a).toHaveBeenLastCalledWith(1);
    expect(b).toHaveBeenLastCalledWith(1);
  });

  it('does not re-emit when set() with equal value (default Object.is)', () => {
    const s = createSignal(5);
    const fn = mock();
    s.subscribe(fn);
    fn.mockClear();
    s.set(5);
    expect(fn).not.toHaveBeenCalled();
  });

  it('uses custom equality if provided', () => {
    const s = createSignal({ x: 1 }, { equals: (a, b) => a.x === b.x });
    const fn = mock();
    s.subscribe(fn);
    fn.mockClear();
    s.set({ x: 1 });
    expect(fn).not.toHaveBeenCalled();
    s.set({ x: 2 });
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test tests/signal.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement signal**

`src/signal.ts`:
```ts
export interface Signal<T> {
  get(): T;
  subscribe(fn: (value: T) => void): () => void;
}

export interface WritableSignal<T> extends Signal<T> {
  set(value: T): void;
}

export interface SignalOptions<T> {
  equals?: (a: T, b: T) => boolean;
}

export function createSignal<T>(initial: T, opts?: SignalOptions<T>): WritableSignal<T> {
  let value = initial;
  const equals = opts?.equals ?? Object.is;
  const subs = new Set<(v: T) => void>();

  return {
    get: () => value,
    set(next: T) {
      if (equals(value, next)) return;
      value = next;
      for (const fn of subs) fn(value);
    },
    subscribe(fn) {
      subs.add(fn);
      fn(value);
      return () => { subs.delete(fn); };
    },
  };
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test tests/signal.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/signal.ts tests/signal.test.ts
git commit -m "feat(core): add signal primitive (get/set/subscribe)"
```

---

### Task 4: DI ports (Storage, Clock, BenchRunner)

**Files:**
- Create: `src/ports.ts`
- Test: `tests/ports.test.ts`

- [ ] **Step 1: Write the failing tests**

`tests/ports.test.ts`:
```ts
import { describe, it, expect } from 'bun:test';
import { defaultStorage, defaultClock, type Storage, type Clock } from '../src/ports';

describe('ports', () => {
  it('Clock interface defined and defaultClock returns Date.now-ish value', () => {
    const before = Date.now();
    const t = defaultClock.now();
    const after = Date.now();
    expect(t).toBeGreaterThanOrEqual(before);
    expect(t).toBeLessThanOrEqual(after);
  });

  it('defaultStorage uses localStorage when available (happy-dom)', () => {
    defaultStorage.set('test-key', 'test-value');
    expect(defaultStorage.get('test-key')).toBe('test-value');
  });

  it('defaultStorage returns null for missing key', () => {
    expect(defaultStorage.get('nonexistent-key-' + Math.random())).toBeNull();
  });

  it('Storage type accepts a Map-backed test impl', () => {
    const m = new Map<string, string>();
    const fake: Storage = {
      get: (k) => m.get(k) ?? null,
      set: (k, v) => { m.set(k, v); },
    };
    fake.set('a', 'b');
    expect(fake.get('a')).toBe('b');
    expect(fake.get('z')).toBeNull();
  });

  it('Clock type accepts a fake clock', () => {
    let now = 1000;
    const fake: Clock = { now: () => now };
    expect(fake.now()).toBe(1000);
    now = 2000;
    expect(fake.now()).toBe(2000);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test tests/ports.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement ports**

`src/ports.ts`:
```ts
export interface Storage {
  get(key: string): string | null;
  set(key: string, value: string): void;
}

export interface Clock {
  now(): number;
}

export interface BenchRunner {
  network(): Promise<number>;   // Mbps
  cpu(): Promise<number>;       // ops/200ms in normalized matmul
  gpu(): Promise<number>;       // tok/s estimate from compute shader
}

export const defaultStorage: Storage = {
  get(key) {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(key);
  },
  set(key, value) {
    if (typeof localStorage === 'undefined') return;
    try { localStorage.setItem(key, value); } catch { /* quota / private mode */ }
  },
};

export const defaultClock: Clock = {
  now: () => Date.now(),
};
```

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test tests/ports.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ports.ts tests/ports.test.ts
git commit -m "feat(core): add DI ports for storage/clock/benchRunner"
```

---

### Task 5: Type-only files (Engine, Usage, Catalog, Selection)

**Files:**
- Create: `src/engine.ts`, `src/usage.ts`, `src/catalog.ts`, `src/selection.ts`

These are type definitions; no runtime tests. Validated by downstream consumers.

- [ ] **Step 1: Write `src/engine.ts`**

```ts
export interface GenOpts {
  signal?: AbortSignal;
  maxTokens?: number;
  temperature?: number;
}

export interface Engine {
  generate(prompt: string, opts?: GenOpts): Promise<string>;
  generateStream?(prompt: string, opts?: GenOpts): AsyncIterable<string>;
  unload(): Promise<void>;
}
```

- [ ] **Step 2: Write `src/usage.ts`**

```ts
export interface UsageLimit {
  used: number;
  limit: number;
  unit: 'requests' | 'tokens';
  window: 'minute' | 'hour' | 'day' | 'month';
  resetAt?: Date;
}

export interface UsageStatus {
  limits: UsageLimit[];
}
```

- [ ] **Step 3: Write `src/catalog.ts`**

```ts
export interface CatalogEntry {
  id: string;
  family: string;
  paramsB?: number;
  quant?: 'q4' | 'q4f16' | 'q8' | 'fp16';
  downloadMB?: number;
  contextWindow: number;
  requiresGPU?: boolean;
  isMobile?: 'ok' | 'avoid' | 'no';

  provider?: string;
  tier?: 'free' | 'paid';
  costPerMTokInput?: number;
  costPerMTokOutput?: number;
  freeTierLimits?: { requests?: number; tokens?: number; window?: 'day' | 'minute' | 'month' };
}
```

- [ ] **Step 4: Write `src/selection.ts`**

```ts
import type { Engine } from './engine';
import type { UsageStatus } from './usage';

export interface Reasoning {
  matchedTier: number | null;
  scoreBreakdown: {
    quality: number; speed: number; fit: number;
    cost: number; cached: number; private: number;
  };
  degraded?: ('network' | 'cpu' | 'gpu' | 'usage')[];
  excluded?: { id: string; reason: string }[];
}

export interface LocalSelection {
  kind: 'local';
  id: string;
  adapterId: string;
  score: number;
  reasoning: Reasoning;
  engine: Engine;
}

export interface CloudSelection {
  kind: 'cloud';
  id: string;
  adapterId: string;
  score: number;
  reasoning: Reasoning;

  provider: string;
  model: string;
  tier: 'free' | 'paid';
  contextWindow: number;
  costPerMTokInput?: number;
  costPerMTokOutput?: number;
  usage?: UsageStatus;
  tightestQuotaPct?: number;
  sdkHint?: string;
}

export type Selection = LocalSelection | CloudSelection;
```

- [ ] **Step 5: Verify compilation**

Run: `bun run typecheck`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/engine.ts src/usage.ts src/catalog.ts src/selection.ts
git commit -m "feat(core): Engine/Usage/Catalog/Selection types"
```

---

### Task 6: Adapter contract + DeviceProfile

**Files:** Create `src/adapter.ts`

- [ ] **Step 1: Write `src/adapter.ts`**

```ts
import type { CatalogEntry } from './catalog';
import type { Engine } from './engine';
import type { UsageStatus } from './usage';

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
  promptApiStatus: 'available' | 'downloadable' | 'downloading' | 'unavailable' | null;
  cpuBenchScore: number | null;
  gpuBenchScore: number | null;
  networkMbps: number | null;
}

export interface Adapter {
  id: string;
  kind: 'local' | 'cloud';

  isAvailable(profile: DeviceProfile): boolean | Promise<boolean>;
  getCatalog(): CatalogEntry[] | Promise<CatalogEntry[]>;

  createEngine?(entry: CatalogEntry): Engine;

  getUsage?(): Promise<UsageStatus | null>;
}
```

- [ ] **Step 2: Verify compilation**

Run: `bun run typecheck`
Expected: no errors.

- [ ] **Step 3: Commit**

```bash
git add src/adapter.ts
git commit -m "feat(core): Adapter contract and DeviceProfile"
```

---

### Task 7: Static device probe

**Files:**
- Create: `src/device.ts`
- Test: `tests/device.test.ts`

- [ ] **Step 1: Write the failing tests**

`tests/device.test.ts`:
```ts
import { describe, it, expect } from 'bun:test';
import { probeDeviceStatic } from '../src/device';

describe('probeDeviceStatic', () => {
  it('reads cores from navigator.hardwareConcurrency', async () => {
    Object.defineProperty(globalThis.navigator, 'hardwareConcurrency', {
      value: 8, configurable: true,
    });
    const p = await probeDeviceStatic();
    expect(p.cores).toBe(8);
  });

  it('detects mobile from userAgent', async () => {
    const original = navigator.userAgent;
    Object.defineProperty(globalThis.navigator, 'userAgent', {
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0)', configurable: true,
    });
    const p = await probeDeviceStatic();
    expect(p.isMobile).toBe(true);
    Object.defineProperty(globalThis.navigator, 'userAgent', {
      value: original, configurable: true,
    });
  });

  it('treats missing deviceMemory as null', async () => {
    const p = await probeDeviceStatic();
    expect(p.deviceMemoryGB === null || typeof p.deviceMemoryGB === 'number').toBe(true);
  });

  it('reads connection.effectiveType when present', async () => {
    Object.defineProperty(globalThis.navigator, 'connection', {
      value: { saveData: false, effectiveType: '4g', downlink: 10 },
      configurable: true,
    });
    const p = await probeDeviceStatic();
    expect(p.effectiveType).toBe('4g');
    expect(p.downlinkMbps).toBe(10);
    expect(p.saveData).toBe(false);
  });

  it('initializes bench scores to null', async () => {
    const p = await probeDeviceStatic();
    expect(p.cpuBenchScore).toBeNull();
    expect(p.gpuBenchScore).toBeNull();
    expect(p.networkMbps).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test tests/device.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement device probe**

`src/device.ts`:
```ts
import type { DeviceProfile } from './adapter';

interface NavigatorWithExtras {
  deviceMemory?: number;
  connection?: { saveData?: boolean; effectiveType?: string; downlink?: number };
  storage?: { estimate?: () => Promise<{ quota?: number }> };
}

declare const LanguageModel: { availability(opts?: unknown): Promise<DeviceProfile['promptApiStatus']> } | undefined;

export async function probeDeviceStatic(): Promise<DeviceProfile> {
  if (typeof navigator === 'undefined') {
    return makeServerProfile();
  }

  const nav = navigator as Navigator & NavigatorWithExtras;
  const cores = nav.hardwareConcurrency ?? 4;
  const deviceMemoryGB = nav.deviceMemory ?? null;
  const conn = nav.connection;
  const saveData = conn?.saveData ?? false;
  const effectiveType = conn?.effectiveType ?? '4g';
  const downlinkMbps = conn?.downlink ?? 10;
  const isMobile = /Mobi|Android|iPhone|iPad|iPod/i.test(nav.userAgent);

  let storageQuotaGB: number | null = null;
  try {
    const est = await nav.storage?.estimate?.();
    if (est?.quota) storageQuotaGB = est.quota / 1e9;
  } catch { /* ignore */ }

  let hasGPU = false;
  let gpuMaxBuffer = 0;
  let gpuVendor = '';
  let gpuArchitecture = '';
  if (nav.gpu) {
    try {
      const adapter = await nav.gpu.requestAdapter();
      if (adapter) {
        hasGPU = true;
        gpuMaxBuffer = adapter.limits.maxBufferSize;
        const info = adapter as GPUAdapter & { info?: { vendor?: string; architecture?: string } };
        if (info.info) {
          gpuVendor = info.info.vendor ?? '';
          gpuArchitecture = info.info.architecture ?? '';
        }
      }
    } catch { /* ignore */ }
  }

  let promptApiStatus: DeviceProfile['promptApiStatus'] = null;
  if (typeof LanguageModel !== 'undefined') {
    try {
      promptApiStatus = await LanguageModel.availability({
        expectedInputs: [{ type: 'text', languages: ['en'] }],
        expectedOutputs: [{ type: 'text', languages: ['en'] }],
      });
    } catch {
      try { promptApiStatus = await LanguageModel.availability(); } catch { /* leave null */ }
    }
  }

  return {
    cores, deviceMemoryGB, hasGPU, gpuMaxBuffer, gpuVendor, gpuArchitecture,
    isMobile, saveData, effectiveType, downlinkMbps, storageQuotaGB,
    promptApiStatus, cpuBenchScore: null, gpuBenchScore: null, networkMbps: null,
  };
}

export function makeServerProfile(): DeviceProfile {
  return {
    cores: 1, deviceMemoryGB: null, hasGPU: false, gpuMaxBuffer: 0, gpuVendor: '',
    gpuArchitecture: '', isMobile: false, saveData: false, effectiveType: '4g',
    downlinkMbps: 10, storageQuotaGB: null, promptApiStatus: null,
    cpuBenchScore: null, gpuBenchScore: null, networkMbps: null,
  };
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test tests/device.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/device.ts tests/device.test.ts
git commit -m "feat(core): static device probe"
```

---

### Task 8: Bench cache

**Files:**
- Create: `src/benches.ts`
- Test: `tests/benches.test.ts`

- [ ] **Step 1: Write the failing tests**

`tests/benches.test.ts`:
```ts
import { describe, it, expect } from 'bun:test';
import { readBenchCache, writeBenchCache } from '../src/benches';
import type { Storage, Clock } from '../src/ports';

const fakeStorage = (): Storage => {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => { m.set(k, v); } };
};
const fakeClock = (start: number): Clock & { advance: (ms: number) => void } => {
  let t = start;
  return { now: () => t, advance: (ms) => { t += ms; } };
};

describe('bench cache', () => {
  it('returns empty cache when storage is empty', () => {
    const c = readBenchCache(fakeStorage(), fakeClock(1000));
    expect(c.network).toBeNull();
    expect(c.cpu).toBeNull();
    expect(c.gpu).toBeNull();
  });

  it('roundtrips network value', () => {
    const s = fakeStorage();
    const k = fakeClock(1000);
    writeBenchCache(s, k, { network: { mbps: 50, measuredAt: 1000 } });
    const c = readBenchCache(s, k);
    expect(c.network).toEqual({ mbps: 50, measuredAt: 1000 });
  });

  it('roundtrips cpu and gpu values independently', () => {
    const s = fakeStorage();
    const k = fakeClock(1000);
    writeBenchCache(s, k, { cpu: { score: 1234, measuredAt: 1000 } });
    writeBenchCache(s, k, { gpu: { score: 5678, vendor: 'apple', measuredAt: 1000 } });
    const c = readBenchCache(s, k);
    expect(c.cpu).toEqual({ score: 1234, measuredAt: 1000 });
    expect(c.gpu).toEqual({ score: 5678, vendor: 'apple', measuredAt: 1000 });
  });

  it('survives malformed JSON in storage', () => {
    const s = fakeStorage();
    s.set('llm-pick.bench.v1', 'not json');
    const c = readBenchCache(s, fakeClock(1000));
    expect(c.network).toBeNull();
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test tests/benches.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement bench cache**

`src/benches.ts`:
```ts
import type { Storage, Clock } from './ports';

export interface BenchCache {
  network: { mbps: number; measuredAt: number } | null;
  cpu: { score: number; measuredAt: number } | null;
  gpu: { score: number; vendor: string; measuredAt: number } | null;
}

const KEY = 'llm-pick.bench.v1';

export function readBenchCache(storage: Storage, _clock: Clock): BenchCache {
  const raw = storage.get(KEY);
  if (!raw) return { network: null, cpu: null, gpu: null };
  try {
    const parsed = JSON.parse(raw) as Partial<BenchCache>;
    return {
      network: parsed.network ?? null,
      cpu: parsed.cpu ?? null,
      gpu: parsed.gpu ?? null,
    };
  } catch {
    return { network: null, cpu: null, gpu: null };
  }
}

export function writeBenchCache(storage: Storage, clock: Clock, patch: Partial<BenchCache>): void {
  const current = readBenchCache(storage, clock);
  const merged: BenchCache = {
    network: patch.network ?? current.network,
    cpu: patch.cpu ?? current.cpu,
    gpu: patch.gpu ?? current.gpu,
  };
  storage.set(KEY, JSON.stringify(merged));
}

export function isStale(measuredAt: number, ttlMs: number, clock: Clock): boolean {
  return clock.now() - measuredAt > ttlMs;
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test tests/benches.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/benches.ts tests/benches.test.ts
git commit -m "feat(core): bench cache (read/write/staleness)"
```

---

### Task 9: Bench runners

**Files:**
- Modify: `src/benches.ts`
- Create: `src/bench-worker.ts`
- Test: extend `tests/benches.test.ts`

- [ ] **Step 1: Append to `tests/benches.test.ts`**

```ts
import { runBenches, defaultBenchRunner } from '../src/benches';

describe('runBenches', () => {
  it('uses injected runner and returns triplet', async () => {
    const result = await runBenches({
      network: async () => 25,
      cpu: async () => 1500,
      gpu: async () => 30,
    });
    expect(result).toEqual({ network: 25, cpu: 1500, gpu: 30 });
  });

  it('returns nulls when runner throws', async () => {
    const result = await runBenches({
      network: async () => { throw new Error('offline'); },
      cpu: async () => 1500,
      gpu: async () => { throw new Error('no gpu'); },
    });
    expect(result.network).toBeNull();
    expect(result.cpu).toBe(1500);
    expect(result.gpu).toBeNull();
  });

  it('defaultBenchRunner exports all three methods', () => {
    expect(typeof defaultBenchRunner.network).toBe('function');
    expect(typeof defaultBenchRunner.cpu).toBe('function');
    expect(typeof defaultBenchRunner.gpu).toBe('function');
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test tests/benches.test.ts`
Expected: 3 new tests FAIL.

- [ ] **Step 3: Append to `src/benches.ts`**

```ts
import type { BenchRunner } from './ports';

export interface BenchResults {
  network: number | null;
  cpu: number | null;
  gpu: number | null;
}

export async function runBenches(runner: BenchRunner): Promise<BenchResults> {
  const [network, cpu, gpu] = await Promise.all([
    runner.network().catch(() => null),
    runner.cpu().catch(() => null),
    runner.gpu().catch(() => null),
  ]);
  return { network, cpu, gpu };
}

const CALIBRATION_URL = 'https://cdn.jsdelivr.net/gh/llm-pick/calibration@main/100kb.bin';
// TODO: replace with self-hosted asset before publish

async function defaultNetworkBench(): Promise<number> {
  const start = performance.now();
  const res = await fetch(CALIBRATION_URL, { cache: 'no-store' });
  const buf = await res.arrayBuffer();
  const elapsed = (performance.now() - start) / 1000;
  const bits = buf.byteLength * 8;
  return (bits / 1_000_000) / elapsed;
}

async function defaultCpuBench(): Promise<number> {
  if (typeof Worker === 'undefined') {
    return cpuBenchInline();
  }
  const w = new Worker(new URL('./bench-worker.js', import.meta.url), { type: 'module' });
  return new Promise<number>((resolve, reject) => {
    const timer = setTimeout(() => { w.terminate(); reject(new Error('cpu bench timeout')); }, 2000);
    w.onmessage = (e: MessageEvent<number>) => { clearTimeout(timer); w.terminate(); resolve(e.data); };
    w.onerror = (e) => { clearTimeout(timer); w.terminate(); reject(e); };
  });
}

function cpuBenchInline(): number {
  const N = 64;
  const a = new Float32Array(N * N).map(() => Math.random());
  const b = new Float32Array(N * N).map(() => Math.random());
  const c = new Float32Array(N * N);
  const start = performance.now();
  let ops = 0;
  while (performance.now() - start < 200) {
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        let sum = 0;
        for (let k = 0; k < N; k++) sum += a[i * N + k]! * b[k * N + j]!;
        c[i * N + j] = sum;
      }
    }
    ops++;
  }
  return ops;
}

async function defaultGpuBench(): Promise<number> {
  if (typeof navigator === 'undefined' || !navigator.gpu) throw new Error('no webgpu');
  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) throw new Error('no adapter');
  const device = await adapter.requestDevice();
  const N = 1 << 16;
  const a = new Float32Array(N).fill(1);
  const buf = device.createBuffer({ size: a.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  device.queue.writeBuffer(buf, 0, a);
  const shader = device.createShaderModule({
    code: `@group(0) @binding(0) var<storage, read_write> data: array<f32>;
           @compute @workgroup_size(64)
           fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
             if (gid.x < arrayLength(&data)) { data[gid.x] = data[gid.x] * 2.0 + 1.0; }
           }`,
  });
  const pipeline = device.createComputePipeline({
    layout: 'auto',
    compute: { module: shader, entryPoint: 'main' },
  });
  const bindGroup = device.createBindGroup({
    layout: pipeline.getBindGroupLayout(0),
    entries: [{ binding: 0, resource: { buffer: buf } }],
  });
  const start = performance.now();
  let dispatches = 0;
  while (performance.now() - start < 200) {
    const enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, bindGroup);
    pass.dispatchWorkgroups(N / 64);
    pass.end();
    device.queue.submit([enc.finish()]);
    await device.queue.onSubmittedWorkDone();
    dispatches++;
  }
  return dispatches;
}

export const defaultBenchRunner: BenchRunner = {
  network: defaultNetworkBench,
  cpu: defaultCpuBench,
  gpu: defaultGpuBench,
};
```

- [ ] **Step 4: Write `src/bench-worker.ts`**

```ts
function run(): number {
  const N = 64;
  const a = new Float32Array(N * N).map(() => Math.random());
  const b = new Float32Array(N * N).map(() => Math.random());
  const c = new Float32Array(N * N);
  const start = performance.now();
  let ops = 0;
  while (performance.now() - start < 200) {
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        let sum = 0;
        for (let k = 0; k < N; k++) sum += a[i * N + k]! * b[k * N + j]!;
        c[i * N + j] = sum;
      }
    }
    ops++;
  }
  return ops;
}

self.postMessage(run());
```

- [ ] **Step 5: Run tests to verify pass**

Run: `bun test tests/benches.test.ts`
Expected: all PASS.

- [ ] **Step 6: Commit**

```bash
git add src/benches.ts src/bench-worker.ts tests/benches.test.ts
git commit -m "feat(core): bench runners (network/cpu/gpu) with DI"
```

---

### Task 10: Absolute scoring axes

**Files:**
- Create: `src/scoring.ts`
- Test: `tests/scoring.test.ts`

- [ ] **Step 1: Write the failing tests**

`tests/scoring.test.ts`:
```ts
import { describe, it, expect } from 'bun:test';
import { qualityScore, speedScore, fitScore, costScore } from '../src/scoring';
import type { CatalogEntry } from '../src/catalog';
import type { DeviceProfile } from '../src/adapter';

const baseDevice: DeviceProfile = {
  cores: 8, deviceMemoryGB: 8, hasGPU: true, gpuMaxBuffer: 2 * 2 ** 30,
  gpuVendor: 'apple', gpuArchitecture: 'm2', isMobile: false, saveData: false,
  effectiveType: '4g', downlinkMbps: 50, storageQuotaGB: 100,
  promptApiStatus: null, cpuBenchScore: 1000, gpuBenchScore: 100, networkMbps: 50,
};

const localEntry: CatalogEntry = {
  id: 'llama-1b', family: 'llama', paramsB: 1, quant: 'q4',
  downloadMB: 1000, contextWindow: 8192,
};

const cloudEntry: CatalogEntry = {
  id: 'claude-haiku', family: 'claude', contextWindow: 200_000,
  provider: 'anthropic', tier: 'paid', costPerMTokInput: 0.25, costPerMTokOutput: 1.25,
};

describe('absolute scoring axes', () => {
  it('qualityScore is in 0..1', () => {
    const q = qualityScore(localEntry);
    expect(q).toBeGreaterThanOrEqual(0);
    expect(q).toBeLessThanOrEqual(1);
  });

  it('higher paramsB yields higher quality (within family)', () => {
    const small = { ...localEntry, paramsB: 0.5 };
    const big = { ...localEntry, paramsB: 7 };
    expect(qualityScore(big)).toBeGreaterThan(qualityScore(small));
  });

  it('speedScore is in 0..1', () => {
    const s = speedScore(localEntry, baseDevice);
    expect(s).toBeGreaterThanOrEqual(0);
    expect(s).toBeLessThanOrEqual(1);
  });

  it('better device yields higher speed score for same model', () => {
    const fast = { ...baseDevice, cpuBenchScore: 5000, gpuBenchScore: 500 };
    const slow = { ...baseDevice, cpuBenchScore: 100, gpuBenchScore: 5 };
    expect(speedScore(localEntry, fast)).toBeGreaterThan(speedScore(localEntry, slow));
  });

  it('fitScore drops when downloadMB exceeds storage', () => {
    const tinyStorage = { ...baseDevice, storageQuotaGB: 0.5 };
    expect(fitScore(localEntry, tinyStorage, false)).toBeLessThan(fitScore(localEntry, baseDevice, false));
  });

  it('fitScore boosts when cached', () => {
    const uncached = fitScore(localEntry, baseDevice, false);
    const cached = fitScore(localEntry, baseDevice, true);
    expect(cached).toBeGreaterThanOrEqual(uncached);
    expect(cached).toBeLessThanOrEqual(1);
  });

  it('costScore is 1.0 for local', () => {
    expect(costScore(localEntry)).toBe(1);
  });

  it('costScore is 1.0 for free tier', () => {
    expect(costScore({ ...cloudEntry, tier: 'free' })).toBe(1);
  });

  it('costScore decreases with higher paid cost', () => {
    const cheap = { ...cloudEntry, costPerMTokInput: 0.25, costPerMTokOutput: 1.25 };
    const pricey = { ...cloudEntry, costPerMTokInput: 15, costPerMTokOutput: 75 };
    expect(costScore(cheap)).toBeGreaterThan(costScore(pricey));
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test tests/scoring.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement scoring**

`src/scoring.ts`:
```ts
import type { CatalogEntry } from './catalog';
import type { DeviceProfile } from './adapter';

const FAMILY_REP: Record<string, number> = {
  claude: 0.95, gpt: 0.92, gemini: 0.9, llama: 0.85, qwen: 0.8,
  phi: 0.75, gemma: 0.78, mistral: 0.82, deepseek: 0.83, default: 0.6,
};

const QUANT_PENALTY: Record<string, number> = {
  q4: 0.15, q4f16: 0.1, q8: 0.05, fp16: 0,
};

export function qualityScore(entry: CatalogEntry): number {
  const rep = FAMILY_REP[entry.family.toLowerCase()] ?? FAMILY_REP.default!;
  const sizeBoost = entry.paramsB ? Math.min(1, Math.log10(entry.paramsB + 1) / 2) : 0.7;
  const penalty = entry.quant ? (QUANT_PENALTY[entry.quant] ?? 0) : 0;
  return Math.max(0, Math.min(1, rep * sizeBoost - penalty));
}

export function speedScore(entry: CatalogEntry, device: DeviceProfile): number {
  if (entry.provider) return 1.0;
  const params = entry.paramsB ?? 1;
  const sizeFactor = 1 / Math.max(0.5, params);
  const compute = entry.requiresGPU
    ? (device.gpuBenchScore ?? device.gpuMaxBuffer / (1 << 30) * 50)
    : (device.cpuBenchScore ?? device.cores * 100);
  const reference = entry.requiresGPU ? 100 : 1000;
  return Math.max(0, Math.min(1, (compute / reference) * sizeFactor));
}

export function fitScore(entry: CatalogEntry, device: DeviceProfile, cached: boolean): number {
  let score = 1;
  if (entry.downloadMB && device.storageQuotaGB !== null) {
    const ratio = (entry.downloadMB / 1024) / device.storageQuotaGB;
    if (ratio > 0.5) score *= Math.max(0, 1 - ratio);
  }
  if (entry.paramsB && device.deviceMemoryGB !== null) {
    const memNeeded = entry.paramsB * 0.7;
    if (memNeeded > device.deviceMemoryGB * 0.5) {
      score *= Math.max(0, device.deviceMemoryGB / (memNeeded * 2));
    }
  }
  if (cached) score = Math.min(1, score + 0.3);
  return score;
}

export function costScore(entry: CatalogEntry): number {
  if (!entry.provider) return 1;
  if (entry.tier === 'free') return 1;
  const cost = (entry.costPerMTokInput ?? 0) + (entry.costPerMTokOutput ?? 0) * 0.3;
  return Math.max(0, Math.min(1, 1 - cost / 30));
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test tests/scoring.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/scoring.ts tests/scoring.test.ts
git commit -m "feat(core): absolute scoring axes (Q/S/F/C)"
```

---

### Task 11: ProfileConfig + composeProfile

**Files:**
- Create: `src/profile.ts`
- Test: `tests/profile.test.ts`

- [ ] **Step 1: Write tests**

`tests/profile.test.ts`:
```ts
import { describe, it, expect } from 'bun:test';
import { composeProfile, type ProfileConfig } from '../src/profile';

const base: ProfileConfig = {
  hard: { maxDownloadMB: 1000 },
  soft: { prioritize: 'fit' },
};

describe('composeProfile', () => {
  it('shallow-merges hard and soft', () => {
    const out = composeProfile(base, {
      hard: { excludeFamilies: ['gemma'] },
      soft: { preferLocal: true },
    });
    expect(out.hard).toEqual({ maxDownloadMB: 1000, excludeFamilies: ['gemma'] });
    expect(out.soft).toEqual({ prioritize: 'fit', preferLocal: true });
  });

  it('patch overrides existing hard fields', () => {
    const out = composeProfile(base, { hard: { maxDownloadMB: 500 } });
    expect(out.hard.maxDownloadMB).toBe(500);
  });

  it('patch tiers replaces base tiers entirely', () => {
    const baseWithTiers: ProfileConfig = {
      ...base, tiers: [() => true],
    };
    const replaced = [() => false];
    const out = composeProfile(baseWithTiers, { tiers: replaced });
    expect(out.tiers).toBe(replaced);
  });

  it('omitting tiers in patch keeps base tiers', () => {
    const baseWithTiers: ProfileConfig = {
      ...base, tiers: [() => true],
    };
    const out = composeProfile(baseWithTiers, { soft: { preferLocal: true } });
    expect(out.tiers).toBe(baseWithTiers.tiers);
  });

  it('returns a new object (does not mutate base)', () => {
    const out = composeProfile(base, { hard: { requirePrivate: true } });
    expect(out).not.toBe(base);
    expect(base.hard.requirePrivate).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test tests/profile.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement profile**

`src/profile.ts`:
```ts
import type { CatalogEntry } from './catalog';

export interface HardLimits {
  maxDownloadMB?: number;
  tolerableLoadSec?: number;
  requirePrivate?: boolean;
  requireOffline?: boolean;
  excludeMobile?: boolean;
  excludeFamilies?: string[];
  excludeProviders?: string[];
  requireFreeTier?: boolean;
  minContextWindow?: number;
}

export interface SoftPreferences {
  prioritize?: 'quality' | 'speed' | 'fit' | 'cost' | 'cached';
  weights?: {
    quality?: number; speed?: number; fit?: number;
    cost?: number; cached?: number; private?: number;
  };
  preferLocal?: boolean;
  preferAlreadyCached?: boolean;
  preferFreeTier?: boolean;
}

export interface PredicateContext {
  adapterAvailable: boolean;
  isCached(entry: CatalogEntry): boolean;
  estimatedLoadSec(entry: CatalogEntry): number;
  qualityScore(entry: CatalogEntry): number;
  speedScore(entry: CatalogEntry): number;
  fitScore(entry: CatalogEntry): number;
  costScore(entry: CatalogEntry): number;
  remainingQuotaPct(entry: CatalogEntry): number | null;
}

export type TierPredicate = (entry: CatalogEntry, ctx: PredicateContext) => boolean;

export interface ProfileConfig {
  hard: HardLimits;
  tiers?: TierPredicate[];
  soft: SoftPreferences;
}

export function composeProfile(base: ProfileConfig, patch: Partial<ProfileConfig>): ProfileConfig {
  return {
    hard: { ...base.hard, ...patch.hard },
    tiers: patch.tiers !== undefined ? patch.tiers : base.tiers,
    soft: { ...base.soft, ...patch.soft },
  };
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test tests/profile.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/profile.ts tests/profile.test.ts
git commit -m "feat(core): ProfileConfig types and composeProfile"
```

---

### Task 12: Tier predicate helpers

**Files:**
- Create: `src/tiers.ts`
- Test: `tests/tiers.test.ts`

- [ ] **Step 1: Write tests**

`tests/tiers.test.ts`:
```ts
import { describe, it, expect } from 'bun:test';
import { tiers as t } from '../src/tiers';
import type { CatalogEntry } from '../src/catalog';
import type { PredicateContext } from '../src/profile';

const localEntry: CatalogEntry = { id: 'a', family: 'llama', paramsB: 1, contextWindow: 8192 };
const cloudEntry: CatalogEntry = { id: 'b', family: 'claude', provider: 'anthropic', contextWindow: 200_000 };

const ctx: PredicateContext = {
  adapterAvailable: true,
  isCached: (e) => e.id === 'a',
  estimatedLoadSec: (e) => e.id === 'a' ? 5 : 0,
  qualityScore: (e) => e.id === 'a' ? 0.6 : 0.95,
  speedScore: () => 0.5,
  fitScore: () => 0.5,
  costScore: () => 0.5,
  remainingQuotaPct: () => 0.8,
};

describe('tier helpers', () => {
  it('t.local matches entries without provider', () => {
    expect(t.local(localEntry, ctx)).toBe(true);
    expect(t.local(cloudEntry, ctx)).toBe(false);
  });

  it('t.cloud matches entries with provider', () => {
    expect(t.cloud(localEntry, ctx)).toBe(false);
    expect(t.cloud(cloudEntry, ctx)).toBe(true);
  });

  it('t.cached uses ctx.isCached', () => {
    expect(t.cached(localEntry, ctx)).toBe(true);
    expect(t.cached(cloudEntry, ctx)).toBe(false);
  });

  it('t.minParams checks paramsB', () => {
    const pred = t.minParams(0.5);
    expect(pred(localEntry, ctx)).toBe(true);
    expect(pred({ ...localEntry, paramsB: 0.3 }, ctx)).toBe(false);
    expect(pred(cloudEntry, ctx)).toBe(false);
  });

  it('t.maxLoadSec checks ctx.estimatedLoadSec', () => {
    const pred = t.maxLoadSec(10);
    expect(pred(localEntry, ctx)).toBe(true);
    expect(pred({ ...localEntry, id: 'slow' }, { ...ctx, estimatedLoadSec: () => 30 })).toBe(false);
  });

  it('t.minQuality checks qualityScore', () => {
    const pred = t.minQuality(0.7);
    expect(pred(localEntry, ctx)).toBe(false);
    expect(pred(cloudEntry, ctx)).toBe(true);
  });

  it('t.minQuota gates on remainingQuotaPct', () => {
    const pred = t.minQuota(0.5);
    expect(pred(cloudEntry, ctx)).toBe(true);
    expect(pred(cloudEntry, { ...ctx, remainingQuotaPct: () => null })).toBe(false);
    expect(pred(cloudEntry, { ...ctx, remainingQuotaPct: () => 0.1 })).toBe(false);
  });

  it('.and combines predicates', () => {
    const pred = t.local.and(t.cached);
    expect(pred(localEntry, ctx)).toBe(true);
    expect(pred(cloudEntry, ctx)).toBe(false);
    expect(pred({ ...localEntry, id: 'uncached' }, ctx)).toBe(false);
  });

  it('.or combines predicates', () => {
    const pred = t.cloud.or(t.cached);
    expect(pred(cloudEntry, ctx)).toBe(true);
    expect(pred(localEntry, ctx)).toBe(true);
  });

  it('t.not negates', () => {
    const pred = t.not(t.cloud);
    expect(pred(localEntry, ctx)).toBe(true);
    expect(pred(cloudEntry, ctx)).toBe(false);
  });

  it('t.adapter matches by adapterId metadata', () => {
    const tagged = { ...localEntry, adapterId: 'webllm' } as CatalogEntry & { adapterId: string };
    const pred = t.adapter('webllm');
    expect(pred(tagged, ctx)).toBe(true);
    const other = { ...localEntry, adapterId: 'transformers' } as CatalogEntry & { adapterId: string };
    expect(pred(other, ctx)).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test tests/tiers.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement tier helpers**

`src/tiers.ts`:
```ts
import type { CatalogEntry } from './catalog';
import type { TierPredicate } from './profile';

interface RichPredicate extends TierPredicate {
  and(other: TierPredicate): RichPredicate;
  or(other: TierPredicate): RichPredicate;
}

function rich(p: TierPredicate): RichPredicate {
  const fn = p as RichPredicate;
  fn.and = (other) => rich((e, c) => p(e, c) && other(e, c));
  fn.or = (other) => rich((e, c) => p(e, c) || other(e, c));
  return fn;
}

const local = rich((e) => !e.provider);
const cloud = rich((e) => !!e.provider);
const cached = rich((e, c) => c.isCached(e));

const adapter = (id: string) => rich((e) => (e as CatalogEntry & { adapterId?: string }).adapterId === id);
const minParams = (b: number) => rich((e) => (e.paramsB ?? 0) >= b);
const maxLoadSec = (s: number) => rich((e, c) => c.estimatedLoadSec(e) <= s);
const minQuality = (q: number) => rich((e, c) => c.qualityScore(e) >= q);
const minQuota = (pct: number) => rich((e, c) => {
  const v = c.remainingQuotaPct(e);
  return v !== null && v >= pct;
});
const not = (p: TierPredicate) => rich((e, c) => !p(e, c));

export const tiers = {
  local, cloud, cached, adapter, minParams, maxLoadSec, minQuality, minQuota, not,
};
```

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test tests/tiers.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/tiers.ts tests/tiers.test.ts
git commit -m "feat(core): tier predicate helpers"
```

---

### Task 13: Hard filter

**Files:**
- Create: `src/pick.ts`
- Test: `tests/pick.test.ts`

- [ ] **Step 1: Write tests**

`tests/pick.test.ts`:
```ts
import { describe, it, expect } from 'bun:test';
import { applyHardFilter } from '../src/pick';
import type { CatalogEntry } from '../src/catalog';

const e = (over: Partial<CatalogEntry>): CatalogEntry => ({
  id: 'x', family: 'llama', contextWindow: 4096, ...over,
});

describe('applyHardFilter', () => {
  it('keeps everything when no limits set', () => {
    const entries = [e({}), e({ id: 'y', provider: 'anthropic' })];
    expect(applyHardFilter(entries, {})).toHaveLength(2);
  });

  it('requirePrivate drops cloud entries', () => {
    const entries = [e({}), e({ id: 'y', provider: 'anthropic' })];
    const out = applyHardFilter(entries, { requirePrivate: true });
    expect(out).toHaveLength(1);
    expect(out[0]!.id).toBe('x');
  });

  it('maxDownloadMB drops oversized entries', () => {
    const entries = [e({ downloadMB: 500 }), e({ id: 'y', downloadMB: 2000 })];
    const out = applyHardFilter(entries, { maxDownloadMB: 1000 });
    expect(out.map((x) => x.id)).toEqual(['x']);
  });

  it('excludeFamilies filters by family', () => {
    const entries = [e({ family: 'gemma' }), e({ id: 'y', family: 'llama' })];
    const out = applyHardFilter(entries, { excludeFamilies: ['gemma'] });
    expect(out.map((x) => x.id)).toEqual(['y']);
  });

  it('excludeProviders filters cloud entries by provider', () => {
    const entries = [
      e({ id: 'a', provider: 'openai' }),
      e({ id: 'b', provider: 'anthropic' }),
    ];
    const out = applyHardFilter(entries, { excludeProviders: ['openai'] });
    expect(out.map((x) => x.id)).toEqual(['b']);
  });

  it('requireFreeTier drops paid', () => {
    const entries = [
      e({ id: 'free', provider: 'google', tier: 'free' }),
      e({ id: 'paid', provider: 'anthropic', tier: 'paid' }),
    ];
    const out = applyHardFilter(entries, { requireFreeTier: true });
    expect(out.map((x) => x.id)).toEqual(['free']);
  });

  it('minContextWindow filters short context', () => {
    const entries = [e({ contextWindow: 2048 }), e({ id: 'big', contextWindow: 100_000 })];
    const out = applyHardFilter(entries, { minContextWindow: 8000 });
    expect(out.map((x) => x.id)).toEqual(['big']);
  });

  it('combines multiple constraints', () => {
    const entries = [
      e({ id: 'a', family: 'gemma', downloadMB: 500 }),
      e({ id: 'b', family: 'llama', downloadMB: 500 }),
      e({ id: 'c', family: 'llama', downloadMB: 2000 }),
    ];
    const out = applyHardFilter(entries, { excludeFamilies: ['gemma'], maxDownloadMB: 1000 });
    expect(out.map((x) => x.id)).toEqual(['b']);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test tests/pick.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement applyHardFilter**

`src/pick.ts`:
```ts
import type { CatalogEntry } from './catalog';
import type { HardLimits } from './profile';

export function applyHardFilter(entries: CatalogEntry[], hard: HardLimits): CatalogEntry[] {
  return entries.filter((e) => {
    if (hard.requirePrivate && e.provider) return false;
    if (hard.requireFreeTier && e.tier !== 'free') return false;
    if (hard.maxDownloadMB !== undefined && e.downloadMB !== undefined && e.downloadMB > hard.maxDownloadMB) return false;
    if (hard.minContextWindow !== undefined && e.contextWindow < hard.minContextWindow) return false;
    if (hard.excludeFamilies?.includes(e.family)) return false;
    if (hard.excludeProviders && e.provider && hard.excludeProviders.includes(e.provider)) return false;
    return true;
  });
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test tests/pick.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/pick.ts tests/pick.test.ts
git commit -m "feat(core): hard filter for catalog entries"
```

---

### Task 14: Tier resolution + soft sort + full pick

**Files:**
- Modify: `src/pick.ts`
- Test: extend `tests/pick.test.ts`

- [ ] **Step 1: Append to `tests/pick.test.ts`**

```ts
import { resolveTiers, softSort, pick } from '../src/pick';
import type { ProfileConfig, PredicateContext } from '../src/profile';
import { tiers as t } from '../src/tiers';

const ctx: PredicateContext = {
  adapterAvailable: true,
  isCached: (en) => en.id === 'cached',
  estimatedLoadSec: () => 5,
  qualityScore: (en) => en.paramsB ? Math.min(1, en.paramsB * 0.2) : 0.9,
  speedScore: () => 0.5,
  fitScore: () => 0.7,
  costScore: () => 0.8,
  remainingQuotaPct: () => 0.9,
};

describe('resolveTiers', () => {
  it('returns single tier 0 when tiers undefined', () => {
    const entries = [e({ id: 'a' }), e({ id: 'b' })];
    const out = resolveTiers(entries, undefined, ctx);
    expect(out.every((r) => r.tier === 0)).toBe(true);
    expect(out).toHaveLength(2);
  });

  it('assigns each entry to first matching tier', () => {
    const entries = [
      e({ id: 'cached' }),
      e({ id: 'plainlocal' }),
      e({ id: 'cloud', provider: 'anthropic' }),
    ];
    const out = resolveTiers(entries, [t.cached, t.local, t.cloud], ctx);
    const byId = Object.fromEntries(out.map((r) => [r.entry.id, r.tier]));
    expect(byId.cached).toBe(0);
    expect(byId.plainlocal).toBe(1);
    expect(byId.cloud).toBe(2);
  });

  it('drops entries that match no tier', () => {
    const entries = [e({ id: 'a' }), e({ id: 'b', family: 'gemma' })];
    const onlyLlama = (en: CatalogEntry) => en.family === 'llama';
    const out = resolveTiers(entries, [onlyLlama], ctx);
    expect(out).toHaveLength(1);
    expect(out[0]!.entry.id).toBe('a');
  });
});

describe('softSort', () => {
  it('orders by weighted score, descending', () => {
    const entries = [e({ id: 'lo', paramsB: 0.5 }), e({ id: 'hi', paramsB: 4 })];
    const out = softSort(entries, { prioritize: 'quality' }, ctx);
    expect(out[0]!.id).toBe('hi');
  });

  it('preferAlreadyCached pushes cached entries up', () => {
    const entries = [e({ id: 'fresh' }), e({ id: 'cached' })];
    const out = softSort(entries, { preferAlreadyCached: true }, ctx);
    expect(out[0]!.id).toBe('cached');
  });
});

describe('pick (full pipeline)', () => {
  it('returns ranked list with sensible top', () => {
    const entries = [
      e({ id: 'small', paramsB: 0.5 }),
      e({ id: 'large', paramsB: 8 }),
      e({ id: 'cloud', provider: 'anthropic', tier: 'paid' }),
    ];
    const profile: ProfileConfig = { hard: {}, soft: { prioritize: 'quality' } };
    const list = pick(entries, profile, ctx);
    expect(list[0]!.entry.id).toBe('cloud');
  });

  it('respects tier ordinality over score', () => {
    const entries = [
      e({ id: 'cached', paramsB: 0.5 }),
      e({ id: 'big', paramsB: 8 }),
    ];
    const profile: ProfileConfig = {
      hard: {},
      tiers: [t.cached, t.local],
      soft: { prioritize: 'quality' },
    };
    const list = pick(entries, profile, ctx);
    expect(list[0]!.entry.id).toBe('cached');
  });

  it('returns empty list when hard filter removes all', () => {
    const entries = [e({ provider: 'anthropic' })];
    const profile: ProfileConfig = { hard: { requirePrivate: true }, soft: {} };
    expect(pick(entries, profile, ctx)).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test tests/pick.test.ts`
Expected: FAIL on the new tests.

- [ ] **Step 3: Append to `src/pick.ts`**

```ts
import type { TierPredicate, PredicateContext, ProfileConfig, SoftPreferences } from './profile';

export interface TieredEntry {
  entry: CatalogEntry;
  tier: number;
  absoluteScore: number;
}

export function resolveTiers(
  entries: CatalogEntry[],
  tierPreds: TierPredicate[] | undefined,
  ctx: PredicateContext,
): { entry: CatalogEntry; tier: number }[] {
  if (!tierPreds || tierPreds.length === 0) {
    return entries.map((entry) => ({ entry, tier: 0 }));
  }
  const out: { entry: CatalogEntry; tier: number }[] = [];
  for (const entry of entries) {
    const tier = tierPreds.findIndex((p) => p(entry, ctx));
    if (tier >= 0) out.push({ entry, tier });
  }
  return out;
}

const PRIORITIZE_WEIGHTS: Record<NonNullable<SoftPreferences['prioritize']>, NonNullable<SoftPreferences['weights']>> = {
  quality: { quality: 1, speed: 0.1, fit: 0.1, cost: 0.1, cached: 0.1, private: 0.1 },
  speed:   { quality: 0.1, speed: 1, fit: 0.1, cost: 0.1, cached: 0.5, private: 0.1 },
  fit:     { quality: 0.3, speed: 0.3, fit: 1, cost: 0.2, cached: 0.5, private: 0.2 },
  cost:    { quality: 0.2, speed: 0.2, fit: 0.2, cost: 1, cached: 0.1, private: 0.1 },
  cached:  { quality: 0.2, speed: 0.2, fit: 0.2, cost: 0.1, cached: 1, private: 0.1 },
};

function weightedScore(entry: CatalogEntry, soft: SoftPreferences, ctx: PredicateContext): number {
  const w = soft.weights ?? (soft.prioritize ? PRIORITIZE_WEIGHTS[soft.prioritize] : undefined) ?? {
    quality: 0.4, speed: 0.2, fit: 0.2, cost: 0.1, cached: 0.05, private: 0.05,
  };
  const cachedBoost = ctx.isCached(entry) ? 1 : 0;
  const privateBoost = entry.provider ? 0 : 1;
  let s = 0;
  s += (w.quality ?? 0) * ctx.qualityScore(entry);
  s += (w.speed ?? 0) * ctx.speedScore(entry);
  s += (w.fit ?? 0) * ctx.fitScore(entry);
  s += (w.cost ?? 0) * ctx.costScore(entry);
  s += (w.cached ?? 0) * cachedBoost;
  s += (w.private ?? 0) * privateBoost;
  if (soft.preferAlreadyCached) s += 0.1 * cachedBoost;
  if (soft.preferLocal) s += 0.1 * privateBoost;
  if (soft.preferFreeTier && entry.tier === 'free') s += 0.1;
  return s;
}

export function softSort(entries: CatalogEntry[], soft: SoftPreferences, ctx: PredicateContext): CatalogEntry[] {
  return [...entries].sort((a, b) => weightedScore(b, soft, ctx) - weightedScore(a, soft, ctx));
}

export function pick(entries: CatalogEntry[], profile: ProfileConfig, ctx: PredicateContext): TieredEntry[] {
  const filtered = applyHardFilter(entries, profile.hard);
  const tiered = resolveTiers(filtered, profile.tiers, ctx);
  const byTier = new Map<number, CatalogEntry[]>();
  for (const { entry, tier } of tiered) {
    const arr = byTier.get(tier) ?? [];
    arr.push(entry);
    byTier.set(tier, arr);
  }
  const tiersOrdered = [...byTier.keys()].sort((a, b) => a - b);
  const out: TieredEntry[] = [];
  for (const tier of tiersOrdered) {
    const sorted = softSort(byTier.get(tier)!, profile.soft, ctx);
    for (const entry of sorted) {
      out.push({ entry, tier, absoluteScore: weightedScore(entry, profile.soft, ctx) });
    }
  }
  return out;
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test tests/pick.test.ts`
Expected: all tests PASS.

- [ ] **Step 5: Commit**

```bash
git add src/pick.ts tests/pick.test.ts
git commit -m "feat(core): tier resolution + soft sort + full pick"
```

---

### Task 15: Built-in profile presets

**Files:**
- Create: `src/profiles.ts`
- Test: `tests/profiles.test.ts`

- [ ] **Step 1: Write tests**

`tests/profiles.test.ts`:
```ts
import { describe, it, expect } from 'bun:test';
import { profiles } from '../src/profiles';

describe('built-in profiles', () => {
  it('exports all named presets', () => {
    expect(profiles.sensibleDefault).toBeDefined();
    expect(profiles.quality).toBeDefined();
    expect(profiles.speed).toBeDefined();
    expect(profiles.private).toBeDefined();
    expect(profiles.offline).toBeDefined();
    expect(profiles.instant).toBeDefined();
    expect(profiles.cheapestCloud).toBeDefined();
    expect(profiles.freeCloudCascade).toBeDefined();
  });

  it('every preset has hard and soft', () => {
    for (const p of Object.values(profiles)) {
      expect(p.hard).toBeDefined();
      expect(p.soft).toBeDefined();
    }
  });

  it('private preset sets requirePrivate', () => {
    expect(profiles.private.hard.requirePrivate).toBe(true);
  });

  it('offline preset sets requireOffline', () => {
    expect(profiles.offline.hard.requireOffline).toBe(true);
  });

  it('cheapestCloud requires free tier', () => {
    expect(profiles.cheapestCloud.hard.requireFreeTier).toBe(true);
  });

  it('sensibleDefault has tiers', () => {
    expect(profiles.sensibleDefault.tiers).toBeDefined();
    expect(profiles.sensibleDefault.tiers!.length).toBeGreaterThanOrEqual(3);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test tests/profiles.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement profiles**

`src/profiles.ts`:
```ts
import type { ProfileConfig } from './profile';
import { tiers as t } from './tiers';

export const profiles: Record<string, ProfileConfig> = {
  sensibleDefault: {
    hard: {},
    tiers: [
      t.cached,
      t.local.and(t.maxLoadSec(30)),
      t.cloud.and(t.minQuality(0.5)),
    ],
    soft: { prioritize: 'fit' },
  },

  quality: {
    hard: {},
    soft: { prioritize: 'quality' },
  },

  speed: {
    hard: {},
    tiers: [
      t.cached,
      t.local.and(t.maxLoadSec(5)),
      t.cloud,
    ],
    soft: { prioritize: 'speed', preferAlreadyCached: true },
  },

  private: {
    hard: { requirePrivate: true },
    soft: { prioritize: 'quality' },
  },

  offline: {
    hard: { requireOffline: true },
    tiers: [t.cached],
    soft: { prioritize: 'quality' },
  },

  instant: {
    hard: {},
    tiers: [
      t.adapter('prompt-api'),
      t.cached,
    ],
    soft: { prioritize: 'speed' },
  },

  cheapestCloud: {
    hard: { requireFreeTier: true },
    soft: { prioritize: 'cost' },
  },

  freeCloudCascade: {
    hard: {},
    tiers: [
      t.cloud.and((e) => e.tier === 'free'),
      t.cloud,
    ],
    soft: { prioritize: 'cost', preferFreeTier: true },
  },
};

export type ProfilePresetName = keyof typeof profiles;
```

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test tests/profiles.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/profiles.ts tests/profiles.test.ts
git commit -m "feat(core): built-in profile presets"
```

---

### Task 16: createPicker factory

**Files:**
- Create: `src/picker.ts`
- Test: `tests/picker.test.ts`

This is the integration task — wires every prior piece together.

- [ ] **Step 1: Write tests**

`tests/picker.test.ts`:
```ts
import { describe, it, expect, mock } from 'bun:test';
import { createPicker } from '../src/picker';
import type { Adapter } from '../src/adapter';
import type { CatalogEntry } from '../src/catalog';
import type { Engine } from '../src/engine';
import type { Storage, Clock, BenchRunner } from '../src/ports';

const fakeStorage = (): Storage => {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => { m.set(k, v); } };
};
const fakeClock: Clock = { now: () => 1_000_000 };
const stubBenchRunner: BenchRunner = {
  network: async () => 50,
  cpu: async () => 1500,
  gpu: async () => 80,
};

const stubEngine: Engine = {
  generate: async () => 'test output',
  unload: async () => {},
};

const stubLocalAdapter = (id: string, catalog: CatalogEntry[], available = true): Adapter => ({
  id, kind: 'local',
  isAvailable: () => available,
  getCatalog: () => catalog,
  createEngine: () => stubEngine,
});

const stubCloudAdapter = (id: string, catalog: CatalogEntry[], available = true): Adapter => ({
  id, kind: 'cloud',
  isAvailable: () => available,
  getCatalog: () => catalog,
});

describe('createPicker', () => {
  it('exposes signals', () => {
    const picker = createPicker({
      adapters: [],
      profile: { hard: {}, soft: {} },
      storage: fakeStorage(), clock: fakeClock, benchRunner: stubBenchRunner,
    });
    expect(typeof picker.selection.get).toBe('function');
    expect(typeof picker.list.get).toBe('function');
    expect(typeof picker.profile.get).toBe('function');
    expect(typeof picker.deviceProfile.get).toBe('function');
  });

  it('returns null selection when no adapters available', async () => {
    const picker = createPicker({
      adapters: [],
      profile: { hard: {}, soft: {} },
      storage: fakeStorage(), clock: fakeClock, benchRunner: stubBenchRunner,
    });
    const sel = await picker.pickOnce();
    expect(sel).toBeNull();
  });

  it('picks a single available local adapter', async () => {
    const adapter = stubLocalAdapter('webllm', [
      { id: 'llama-1b', family: 'llama', paramsB: 1, contextWindow: 8192 },
    ]);
    const picker = createPicker({
      adapters: [adapter],
      profile: { hard: {}, soft: { prioritize: 'quality' } },
      storage: fakeStorage(), clock: fakeClock, benchRunner: stubBenchRunner,
    });
    const sel = await picker.pickOnce();
    expect(sel).not.toBeNull();
    expect(sel!.kind).toBe('local');
    expect(sel!.adapterId).toBe('webllm');
    if (sel!.kind === 'local') {
      expect(sel.engine).toBe(stubEngine);
    }
  });

  it('picks a cloud adapter with provider/model populated', async () => {
    const adapter = stubCloudAdapter('anthropic', [
      { id: 'claude-haiku', family: 'claude', provider: 'anthropic', tier: 'paid', contextWindow: 200_000 },
    ]);
    const picker = createPicker({
      adapters: [adapter],
      profile: { hard: {}, soft: {} },
      storage: fakeStorage(), clock: fakeClock, benchRunner: stubBenchRunner,
    });
    const sel = await picker.pickOnce();
    expect(sel!.kind).toBe('cloud');
    if (sel!.kind === 'cloud') {
      expect(sel.provider).toBe('anthropic');
      expect(sel.model).toBe('claude-haiku');
      expect(sel.tier).toBe('paid');
    }
  });

  it('subscribe receives initial value synchronously', () => {
    const picker = createPicker({
      adapters: [],
      profile: { hard: {}, soft: {} },
      storage: fakeStorage(), clock: fakeClock, benchRunner: stubBenchRunner,
    });
    const fn = mock();
    picker.selection.subscribe(fn);
    expect(fn).toHaveBeenCalled();
  });

  it('update changes profile and re-picks', async () => {
    const picker = createPicker({
      adapters: [
        stubLocalAdapter('webllm', [{ id: 'a', family: 'llama', paramsB: 1, contextWindow: 4096 }]),
        stubCloudAdapter('anthropic', [{ id: 'b', family: 'claude', provider: 'anthropic', contextWindow: 200_000 }]),
      ],
      profile: { hard: {}, soft: { prioritize: 'quality' } },
      storage: fakeStorage(), clock: fakeClock, benchRunner: stubBenchRunner,
    });
    await picker.pickOnce();
    picker.update({ hard: { requirePrivate: true } });
    const sel = await picker.pickOnce();
    expect(sel!.kind).toBe('local');
  });

  it('dispose stops re-emissions', async () => {
    const picker = createPicker({
      adapters: [stubLocalAdapter('webllm', [{ id: 'a', family: 'llama', paramsB: 1, contextWindow: 4096 }])],
      profile: { hard: {}, soft: {} },
      storage: fakeStorage(), clock: fakeClock, benchRunner: stubBenchRunner,
    });
    await picker.pickOnce();
    const fn = mock();
    picker.selection.subscribe(fn);
    fn.mockClear();
    picker.dispose();
    picker.update({ hard: { excludeFamilies: ['llama'] } });
    expect(fn).not.toHaveBeenCalled();
  });

  it('SSR runtime skips device probes', async () => {
    const picker = createPicker({
      adapters: [stubCloudAdapter('anthropic', [
        { id: 'm', family: 'claude', provider: 'anthropic', contextWindow: 200_000, tier: 'free' },
      ])],
      profile: { hard: {}, soft: {} },
      runtime: 'server',
      storage: fakeStorage(), clock: fakeClock, benchRunner: stubBenchRunner,
    });
    const sel = await picker.pickOnce();
    expect(sel).not.toBeNull();
    const dp = picker.deviceProfile.get();
    expect(dp).not.toBeNull();
    expect(dp!.cpuBenchScore).toBeNull();
  });

  it('reasoning includes matchedTier and scoreBreakdown', async () => {
    const picker = createPicker({
      adapters: [stubLocalAdapter('webllm', [{ id: 'a', family: 'llama', paramsB: 1, contextWindow: 4096 }])],
      profile: { hard: {}, soft: {} },
      storage: fakeStorage(), clock: fakeClock, benchRunner: stubBenchRunner,
    });
    const sel = await picker.pickOnce();
    expect(sel!.reasoning.matchedTier).toBe(0);
    expect(sel!.reasoning.scoreBreakdown).toBeDefined();
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test tests/picker.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement createPicker**

`src/picker.ts`:
```ts
import type { Adapter, DeviceProfile } from './adapter';
import type { CatalogEntry } from './catalog';
import type { Selection, Reasoning } from './selection';
import type { ProfileConfig, PredicateContext } from './profile';
import { profiles, type ProfilePresetName } from './profiles';
import { composeProfile } from './profile';
import { qualityScore, speedScore, fitScore, costScore } from './scoring';
import { pick, type TieredEntry } from './pick';
import { createSignal, type Signal } from './signal';
import { defaultStorage, defaultClock, type Storage, type Clock, type BenchRunner } from './ports';
import { defaultBenchRunner, readBenchCache, writeBenchCache, runBenches } from './benches';
import { probeDeviceStatic, makeServerProfile } from './device';
import { parseDuration, type Duration } from './duration';

export interface PickerOpts {
  adapters: Adapter[];
  profile?: ProfilePresetName | ProfileConfig;
  cacheTTL?: { network?: Duration; cpu?: Duration; gpu?: Duration; usage?: Duration };
  runtime?: 'browser' | 'server';
  freshTimeout?: Duration;
  storage?: Storage;
  clock?: Clock;
  benchRunner?: BenchRunner;
}

export interface Picker {
  selection: Signal<Selection | null>;
  list: Signal<Selection[]>;
  profile: Signal<ProfileConfig>;
  deviceProfile: Signal<DeviceProfile | null>;
  update(patch: Partial<ProfileConfig>): void;
  refresh(): Promise<void>;
  pickOnce(overrides?: Partial<ProfileConfig> & { wait?: 'cached' | 'fresh'; timeoutMs?: number }): Promise<Selection | null>;
  pickList(overrides?: Partial<ProfileConfig>): Promise<Selection[]>;
  dispose(): void;
}

function resolveProfile(p: PickerOpts['profile']): ProfileConfig {
  if (!p) return profiles.sensibleDefault!;
  if (typeof p === 'string') return profiles[p] ?? profiles.sensibleDefault!;
  return p;
}

interface AdapterState {
  available: boolean;
  catalog: (CatalogEntry & { adapterId: string })[];
}

export function createPicker(opts: PickerOpts): Picker {
  const storage = opts.storage ?? defaultStorage;
  const clock = opts.clock ?? defaultClock;
  const benchRunner = opts.benchRunner ?? defaultBenchRunner;
  const runtime = opts.runtime ?? (typeof window === 'undefined' ? 'server' : 'browser');
  const freshTimeoutMs = opts.freshTimeout !== undefined ? parseDuration(opts.freshTimeout) : 5000;

  const profileSignal = createSignal<ProfileConfig>(resolveProfile(opts.profile));
  const deviceSignal = createSignal<DeviceProfile | null>(null);
  const selectionSignal = createSignal<Selection | null>(null, {
    equals: (a, b) => {
      if (a === b) return true;
      if (!a || !b) return false;
      return a.id === b.id && a.adapterId === b.adapterId
        && JSON.stringify(a.reasoning.degraded ?? []) === JSON.stringify(b.reasoning.degraded ?? []);
    },
  });
  const listSignal = createSignal<Selection[]>([]);

  const adapterStates = new Map<string, AdapterState>();
  const cachedSet = new Set<string>();
  let disposed = false;

  function buildContext(): PredicateContext {
    const dp = deviceSignal.get();
    return {
      adapterAvailable: true,
      isCached: (en) => cachedSet.has(en.id),
      estimatedLoadSec: (en) => {
        if (!en.downloadMB) return 1;
        const mbps = dp?.networkMbps ?? dp?.downlinkMbps ?? 5;
        return (en.downloadMB * 8) / mbps + 1;
      },
      qualityScore: (en) => qualityScore(en),
      speedScore: (en) => dp ? speedScore(en, dp) : 0.5,
      fitScore: (en) => dp ? fitScore(en, dp, cachedSet.has(en.id)) : 0.5,
      costScore: (en) => costScore(en),
      remainingQuotaPct: () => null,
    };
  }

  function selectionFor(t: TieredEntry, allList: TieredEntry[]): Selection {
    const en = t.entry as CatalogEntry & { adapterId: string };
    const adapterId = en.adapterId;
    const dp = deviceSignal.get();
    const reasoning: Reasoning = {
      matchedTier: t.tier,
      scoreBreakdown: {
        quality: qualityScore(en),
        speed: dp ? speedScore(en, dp) : 0,
        fit: dp ? fitScore(en, dp, cachedSet.has(en.id)) : 0,
        cost: costScore(en),
        cached: cachedSet.has(en.id) ? 1 : 0,
        private: en.provider ? 0 : 1,
      },
    };
    const maxAbs = Math.max(...allList.map((x) => x.absoluteScore), 1e-9);
    const relScore = t.absoluteScore / maxAbs;

    if (en.provider) {
      return {
        kind: 'cloud',
        id: en.id,
        adapterId,
        score: relScore,
        reasoning,
        provider: en.provider,
        model: en.id,
        tier: en.tier ?? 'paid',
        contextWindow: en.contextWindow,
        costPerMTokInput: en.costPerMTokInput,
        costPerMTokOutput: en.costPerMTokOutput,
      };
    }

    const adapter = opts.adapters.find((a) => a.id === adapterId)!;
    if (!adapter.createEngine) throw new Error(`Local adapter ${adapterId} missing createEngine`);
    return {
      kind: 'local',
      id: en.id,
      adapterId,
      score: relScore,
      reasoning,
      engine: adapter.createEngine(en),
    };
  }

  function recompute(): void {
    if (disposed) return;
    const all: (CatalogEntry & { adapterId: string })[] = [];
    for (const state of adapterStates.values()) {
      if (!state.available) continue;
      all.push(...state.catalog);
    }
    const ctx = buildContext();
    const ranked = pick(all, profileSignal.get(), ctx);
    const selections = ranked.map((tt) => selectionFor(tt, ranked));
    listSignal.set(selections);
    selectionSignal.set(selections[0] ?? null);
  }

  async function init(): Promise<void> {
    if (disposed) return;
    let dp: DeviceProfile;
    if (runtime === 'browser') {
      dp = await probeDeviceStatic();
      const cache = readBenchCache(storage, clock);
      if (cache.network) dp.networkMbps = cache.network.mbps;
      if (cache.cpu) dp.cpuBenchScore = cache.cpu.score;
      if (cache.gpu) dp.gpuBenchScore = cache.gpu.score;
      deviceSignal.set(dp);

      runBenches(benchRunner).then((res) => {
        if (disposed) return;
        const cur = deviceSignal.get();
        if (!cur) return;
        const updated: DeviceProfile = {
          ...cur,
          networkMbps: res.network ?? cur.networkMbps,
          cpuBenchScore: res.cpu ?? cur.cpuBenchScore,
          gpuBenchScore: res.gpu ?? cur.gpuBenchScore,
        };
        deviceSignal.set(updated);
        const now = clock.now();
        writeBenchCache(storage, clock, {
          network: res.network !== null ? { mbps: res.network, measuredAt: now } : null,
          cpu: res.cpu !== null ? { score: res.cpu, measuredAt: now } : null,
          gpu: res.gpu !== null ? { score: res.gpu, vendor: cur.gpuVendor, measuredAt: now } : null,
        });
        recompute();
      }).catch(() => { /* leave existing values */ });
    } else {
      dp = makeServerProfile();
      deviceSignal.set(dp);
    }

    await Promise.all(opts.adapters.map(async (adapter) => {
      try {
        const available = await adapter.isAvailable(dp);
        if (!available) {
          adapterStates.set(adapter.id, { available: false, catalog: [] });
          return;
        }
        const catalog = await adapter.getCatalog();
        const tagged = catalog.map((en) => ({ ...en, adapterId: adapter.id }));
        adapterStates.set(adapter.id, { available: true, catalog: tagged });
      } catch {
        adapterStates.set(adapter.id, { available: false, catalog: [] });
      }
    }));

    recompute();
  }

  const initPromise = init();

  function pickOnceImpl(overrides?: Partial<ProfileConfig> & { wait?: 'cached' | 'fresh'; timeoutMs?: number }): Promise<Selection | null> {
    const wait = overrides?.wait ?? 'cached';
    const timeout = overrides?.timeoutMs ?? freshTimeoutMs;
    const overrideProfile = overrides && (overrides.hard || overrides.soft || overrides.tiers !== undefined)
      ? composeProfile(profileSignal.get(), {
          hard: overrides.hard, tiers: overrides.tiers, soft: overrides.soft,
        })
      : null;

    return new Promise(async (resolve) => {
      await initPromise;
      if (overrideProfile) {
        const ctx = buildContext();
        const all: (CatalogEntry & { adapterId: string })[] = [];
        for (const state of adapterStates.values()) if (state.available) all.push(...state.catalog);
        const ranked = pick(all, overrideProfile, ctx);
        resolve(ranked[0] ? selectionFor(ranked[0], ranked) : null);
        return;
      }
      if (wait === 'cached') {
        resolve(selectionSignal.get());
        return;
      }
      const cur = selectionSignal.get();
      let resolved = false;
      const timer = setTimeout(() => {
        if (resolved) return;
        resolved = true;
        unsub();
        resolve(selectionSignal.get());
      }, timeout);
      const unsub = selectionSignal.subscribe((next) => {
        if (resolved) return;
        if (cur && next && cur.id === next.id) return;
        resolved = true;
        clearTimeout(timer);
        unsub();
        resolve(next);
      });
    });
  }

  return {
    selection: { get: selectionSignal.get, subscribe: selectionSignal.subscribe },
    list: { get: listSignal.get, subscribe: listSignal.subscribe },
    profile: { get: profileSignal.get, subscribe: profileSignal.subscribe },
    deviceProfile: { get: deviceSignal.get, subscribe: deviceSignal.subscribe },
    update(patch) {
      profileSignal.set(composeProfile(profileSignal.get(), patch));
      recompute();
    },
    async refresh() {
      writeBenchCache(storage, clock, { network: null, cpu: null, gpu: null });
      await init();
    },
    pickOnce: pickOnceImpl,
    async pickList(overrides) {
      await initPromise;
      if (overrides) {
        const ctx = buildContext();
        const merged = composeProfile(profileSignal.get(), overrides);
        const all: (CatalogEntry & { adapterId: string })[] = [];
        for (const state of adapterStates.values()) if (state.available) all.push(...state.catalog);
        const ranked = pick(all, merged, ctx);
        return ranked.map((tt) => selectionFor(tt, ranked));
      }
      return listSignal.get();
    },
    dispose() {
      disposed = true;
      adapterStates.clear();
    },
  };
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test tests/picker.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/picker.ts tests/picker.test.ts
git commit -m "feat(core): createPicker with signal-based reactivity"
```

---

### Task 17: Adapter contract test suite

**Files:**
- Create: `src/contract-tests/index.ts`
- Test: `tests/contract-tests.test.ts`

- [ ] **Step 1: Write tests**

`tests/contract-tests.test.ts`:
```ts
import { describe, it, expect } from 'bun:test';
import { runAdapterContract } from '../src/contract-tests';
import type { Adapter } from '../src/adapter';

const validLocal: Adapter = {
  id: 'valid-local',
  kind: 'local',
  isAvailable: () => true,
  getCatalog: () => [{ id: 'm', family: 'llama', paramsB: 1, contextWindow: 4096 }],
  createEngine: () => ({ generate: async () => '', unload: async () => {} }),
};

describe('runAdapterContract', () => {
  it('returns success for valid local adapter', async () => {
    const r = await runAdapterContract(validLocal);
    expect(r.passed).toBe(true);
    expect(r.failures).toEqual([]);
  });

  it('flags missing id', async () => {
    const broken = { ...validLocal, id: '' };
    const r = await runAdapterContract(broken);
    expect(r.passed).toBe(false);
    expect(r.failures.some((f) => f.includes('id'))).toBe(true);
  });

  it('flags local adapter missing createEngine', async () => {
    const broken = { ...validLocal, createEngine: undefined };
    const r = await runAdapterContract(broken);
    expect(r.passed).toBe(false);
    expect(r.failures.some((f) => f.includes('createEngine'))).toBe(true);
  });

  it('returns success for valid cloud adapter', async () => {
    const cloud: Adapter = {
      id: 'valid-cloud',
      kind: 'cloud',
      isAvailable: () => true,
      getCatalog: () => [{ id: 'm', family: 'claude', provider: 'anthropic', contextWindow: 200_000 }],
    };
    const r = await runAdapterContract(cloud);
    expect(r.passed).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test tests/contract-tests.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement contract suite**

`src/contract-tests/index.ts`:
```ts
import type { Adapter, DeviceProfile } from '../adapter';

export interface ContractReport {
  passed: boolean;
  failures: string[];
}

const minimalDevice: DeviceProfile = {
  cores: 4, deviceMemoryGB: 4, hasGPU: false, gpuMaxBuffer: 0, gpuVendor: '',
  gpuArchitecture: '', isMobile: false, saveData: false, effectiveType: '4g',
  downlinkMbps: 10, storageQuotaGB: 100, promptApiStatus: null,
  cpuBenchScore: null, gpuBenchScore: null, networkMbps: null,
};

export async function runAdapterContract(adapter: Adapter): Promise<ContractReport> {
  const failures: string[] = [];

  if (!adapter.id || typeof adapter.id !== 'string') failures.push('id must be a non-empty string');
  if (adapter.kind !== 'local' && adapter.kind !== 'cloud') failures.push('kind must be "local" or "cloud"');
  if (typeof adapter.isAvailable !== 'function') failures.push('isAvailable must be a function');
  if (typeof adapter.getCatalog !== 'function') failures.push('getCatalog must be a function');

  if (adapter.kind === 'local' && typeof adapter.createEngine !== 'function') {
    failures.push('local adapter must implement createEngine');
  }

  if (failures.length === 0) {
    try {
      await adapter.isAvailable(minimalDevice);
    } catch (e) {
      failures.push(`isAvailable threw: ${e instanceof Error ? e.message : String(e)}`);
    }

    try {
      const catalog = await adapter.getCatalog();
      if (!Array.isArray(catalog)) failures.push('getCatalog must return an array');
      else {
        for (const entry of catalog) {
          if (!entry.id) failures.push('catalog entry missing id');
          if (!entry.family) failures.push(`catalog entry ${entry.id} missing family`);
          if (typeof entry.contextWindow !== 'number') failures.push(`catalog entry ${entry.id} missing contextWindow`);
          if (adapter.kind === 'cloud' && !entry.provider) {
            failures.push(`cloud catalog entry ${entry.id} missing provider`);
          }
        }
      }
    } catch (e) {
      failures.push(`getCatalog threw: ${e instanceof Error ? e.message : String(e)}`);
    }
  }

  return { passed: failures.length === 0, failures };
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test tests/contract-tests.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/contract-tests/index.ts tests/contract-tests.test.ts
git commit -m "feat(core): adapter contract test suite"
```

---

### Task 18: Public entry point

**Files:**
- Create: `src/index.ts`
- Test: `tests/index.test.ts`

- [ ] **Step 1: Write `src/index.ts`**

```ts
export type { Adapter, DeviceProfile } from './adapter';
export type { CatalogEntry } from './catalog';
export type { Engine, GenOpts } from './engine';
export type { UsageStatus, UsageLimit } from './usage';
export type { Selection, LocalSelection, CloudSelection, Reasoning } from './selection';
export type {
  ProfileConfig, HardLimits, SoftPreferences, TierPredicate, PredicateContext,
} from './profile';
export type { Signal, WritableSignal } from './signal';
export type { Storage, Clock, BenchRunner } from './ports';
export type { Duration } from './duration';

export { createPicker, type PickerOpts, type Picker } from './picker';
export { composeProfile } from './profile';
export { profiles, type ProfilePresetName } from './profiles';
export { tiers } from './tiers';
export { parseDuration } from './duration';
export { createSignal } from './signal';
```

- [ ] **Step 2: Write `tests/index.test.ts`**

```ts
import { describe, it, expect } from 'bun:test';
import {
  createPicker, composeProfile, profiles, tiers, parseDuration, createSignal,
} from '../src/index';

describe('public entry', () => {
  it('exports all expected named symbols', () => {
    expect(typeof createPicker).toBe('function');
    expect(typeof composeProfile).toBe('function');
    expect(typeof parseDuration).toBe('function');
    expect(typeof createSignal).toBe('function');
    expect(profiles.sensibleDefault).toBeDefined();
    expect(typeof tiers.local).toBe('function');
  });

  it('createPicker is callable from the public entry', () => {
    const picker = createPicker({ adapters: [], profile: 'sensibleDefault' });
    expect(picker.selection.get()).toBeNull();
    picker.dispose();
  });
});
```

- [ ] **Step 3: Run all tests**

Run: `bun test`
Expected: every test from prior tasks PLUS the smoke test PASS.

- [ ] **Step 4: Commit**

```bash
git add src/index.ts tests/index.test.ts
git commit -m "feat(core): public entry point"
```

---

### Task 19: Build configuration (tsup)

**Files:**
- Create: `tsup.config.ts`

- [ ] **Step 1: Write `tsup.config.ts`**

```ts
import { defineConfig } from 'tsup';

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'contract-tests/index': 'src/contract-tests/index.ts',
    'bench-worker': 'src/bench-worker.ts',
  },
  format: ['esm'],
  dts: true,
  clean: true,
  splitting: false,
  treeshake: true,
  outDir: 'dist',
});
```

- [ ] **Step 2: Run build**

Run: `bun run build`
Expected: `dist/` populated with `index.js`, `index.d.ts`, `contract-tests/index.js`, `bench-worker.js`.

- [ ] **Step 3: Verify dist contents**

Run: `ls dist`
Expected: see `index.js`, `index.d.ts`, `contract-tests/`, `bench-worker.js`.

- [ ] **Step 4: Commit**

```bash
git add tsup.config.ts
git commit -m "chore: tsup build configuration"
```

---

### Task 20: README and final verification

**Files:** Create `README.md`

- [ ] **Step 1: Write README.md**

````markdown
# llm-pick

Portable LLM recommender for browser apps. Picks the best engine to use — Chrome Prompt API, browser-local LLMs (WebLLM, Transformers.js), or cloud APIs — based on the device, network, and your declared preferences.

**v0.1**: core foundations only, no real adapters yet. Adapters land in v0.2+.

## Install

```bash
bun add llm-pick
```

## Quick start

```ts
import { createPicker, profiles, tiers as t } from 'llm-pick';

const picker = createPicker({
  adapters: [/* installed separately */],
  profile: 'sensibleDefault',
});

const selection = await picker.pickOnce();
if (selection?.kind === 'local') {
  await selection.engine.generate('hello');
} else if (selection?.kind === 'cloud') {
  // use selection.provider + selection.model with your SDK
}
```

## Custom cascade

```ts
const picker = createPicker({
  adapters: [...],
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
```

## License

MIT
````

- [ ] **Step 2: Final test run**

Run: `bun test && bun run typecheck && bun run build`
Expected: all green.

- [ ] **Step 3: Commit**

```bash
git add README.md
git commit -m "docs: v0.1 README"
```

- [ ] **Step 4: Tag v0.1.0**

```bash
git tag v0.1.0
```

---

## Plan 1 complete

After Task 20 you have a publishable `llm-pick` v0.1 — core picker + signal API + scoring + benchmarks + contract test suite, all tested with stub adapters. Plan 2 builds the first real adapter (Prompt API) on top.
