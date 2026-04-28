# llm-pick Plan 2 — Prompt API adapter (first vertical)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement the Chrome Prompt API adapter as the first real adapter on top of `llm-pick` v0.1 core. Proves the adapter contract end-to-end with a real engine that can `generate()` text. Releases v0.2.

**Architecture:** New subpath `llm-pick/adapters/prompt-api`. Adapter exposes a single catalog entry (`gemini-nano`), checks availability via `LanguageModel.availability()`, instantiates a session via `LanguageModel.create()`, and wraps it as our `Engine`. The contract test suite from Plan 1 verifies adapter conformance.

**Tech Stack:** TypeScript, Chrome Prompt API (window-global `LanguageModel`), bun test with happy-dom + mocked global.

**Spec:** `docs/superpowers/specs/2026-04-28-llm-pick-design.md`
**Depends on:** Plan 1 complete (v0.1 published or linked locally).

---

## File structure

Adds to the existing `llm-pick` package:

```
src/
└── adapters/
    └── prompt-api/
        └── index.ts        # promptApiAdapter() factory + Engine impl
tests/
└── adapters/
    └── prompt-api.test.ts  # adapter unit tests + contract conformance
```

`package.json` exports map gains the `./adapters/prompt-api` subpath.

---

### Task 1: Update package.json exports map

**Files:**
- Modify: `package.json`
- Modify: `tsup.config.ts`

- [ ] **Step 1: Add subpath to package.json `exports`**

Insert into the `exports` object alongside existing entries:

```json
"./adapters/prompt-api": {
  "types": "./dist/adapters/prompt-api/index.d.ts",
  "import": "./dist/adapters/prompt-api/index.js"
}
```

- [ ] **Step 2: Add entry to tsup.config.ts**

Update the `entry` map:
```ts
entry: {
  index: 'src/index.ts',
  'contract-tests/index': 'src/contract-tests/index.ts',
  'bench-worker': 'src/bench-worker.ts',
  'adapters/prompt-api/index': 'src/adapters/prompt-api/index.ts',
},
```

- [ ] **Step 3: Commit**

```bash
git add package.json tsup.config.ts
git commit -m "chore: register prompt-api adapter subpath"
```

---

### Task 2: Adapter scaffold + isAvailable()

**Files:**
- Create: `src/adapters/prompt-api/index.ts`
- Create: `tests/adapters/prompt-api.test.ts`

- [ ] **Step 1: Write the failing tests**

`tests/adapters/prompt-api.test.ts`:
```ts
import { describe, it, expect, beforeEach } from 'bun:test';
import { promptApiAdapter } from '../../src/adapters/prompt-api';

interface MockLanguageModel {
  availability(opts?: unknown): Promise<'available' | 'downloadable' | 'unavailable'>;
  create(opts: unknown): Promise<MockSession>;
}
interface MockSession {
  prompt(input: string, opts?: { signal?: AbortSignal }): Promise<string>;
  destroy(): void;
}

declare global {
  // eslint-disable-next-line no-var
  var LanguageModel: MockLanguageModel | undefined;
}

beforeEach(() => {
  globalThis.LanguageModel = undefined;
});

describe('promptApiAdapter — isAvailable', () => {
  it('returns false when LanguageModel global is undefined', async () => {
    const adapter = promptApiAdapter();
    const ok = await adapter.isAvailable({
      cores: 8, deviceMemoryGB: 8, hasGPU: true, gpuMaxBuffer: 0, gpuVendor: '',
      gpuArchitecture: '', isMobile: false, saveData: false, effectiveType: '4g',
      downlinkMbps: 10, storageQuotaGB: 100, promptApiStatus: null,
      cpuBenchScore: null, gpuBenchScore: null, networkMbps: null,
    });
    expect(ok).toBe(false);
  });

  it('returns false when availability is "unavailable"', async () => {
    globalThis.LanguageModel = {
      availability: async () => 'unavailable',
      create: async () => ({ prompt: async () => '', destroy: () => {} }),
    };
    const adapter = promptApiAdapter();
    const ok = await adapter.isAvailable({
      cores: 8, deviceMemoryGB: 8, hasGPU: true, gpuMaxBuffer: 0, gpuVendor: '',
      gpuArchitecture: '', isMobile: false, saveData: false, effectiveType: '4g',
      downlinkMbps: 10, storageQuotaGB: 100, promptApiStatus: 'unavailable',
      cpuBenchScore: null, gpuBenchScore: null, networkMbps: null,
    });
    expect(ok).toBe(false);
  });

  it('returns true when availability is "available"', async () => {
    globalThis.LanguageModel = {
      availability: async () => 'available',
      create: async () => ({ prompt: async () => '', destroy: () => {} }),
    };
    const adapter = promptApiAdapter();
    const ok = await adapter.isAvailable({
      cores: 8, deviceMemoryGB: 8, hasGPU: true, gpuMaxBuffer: 0, gpuVendor: '',
      gpuArchitecture: '', isMobile: false, saveData: false, effectiveType: '4g',
      downlinkMbps: 10, storageQuotaGB: 100, promptApiStatus: 'available',
      cpuBenchScore: null, gpuBenchScore: null, networkMbps: null,
    });
    expect(ok).toBe(true);
  });

  it('returns true when availability is "downloadable" (allows download)', async () => {
    globalThis.LanguageModel = {
      availability: async () => 'downloadable',
      create: async () => ({ prompt: async () => '', destroy: () => {} }),
    };
    const adapter = promptApiAdapter();
    const ok = await adapter.isAvailable({
      cores: 8, deviceMemoryGB: 8, hasGPU: true, gpuMaxBuffer: 0, gpuVendor: '',
      gpuArchitecture: '', isMobile: false, saveData: false, effectiveType: '4g',
      downlinkMbps: 10, storageQuotaGB: 100, promptApiStatus: 'downloadable',
      cpuBenchScore: null, gpuBenchScore: null, networkMbps: null,
    });
    expect(ok).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `bun test tests/adapters/prompt-api.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement adapter scaffold + isAvailable**

`src/adapters/prompt-api/index.ts`:
```ts
import type { Adapter, DeviceProfile } from '../../adapter';
import type { CatalogEntry } from '../../catalog';
import type { Engine, GenOpts } from '../../engine';

interface PromptApiSession {
  prompt(input: string, opts?: { signal?: AbortSignal }): Promise<string>;
  promptStreaming?(input: string, opts?: { signal?: AbortSignal }): AsyncIterable<string>;
  destroy(): void;
}

interface PromptApiGlobal {
  availability(opts?: unknown): Promise<'available' | 'downloadable' | 'downloading' | 'unavailable'>;
  create(opts: unknown): Promise<PromptApiSession>;
}

declare const LanguageModel: PromptApiGlobal | undefined;

export interface PromptApiAdapterOpts {
  systemPrompt?: string;
}

export function promptApiAdapter(opts: PromptApiAdapterOpts = {}): Adapter {
  return {
    id: 'prompt-api',
    kind: 'local',

    async isAvailable(_profile: DeviceProfile): Promise<boolean> {
      if (typeof LanguageModel === 'undefined') return false;
      try {
        const status = await LanguageModel.availability({
          expectedInputs: [{ type: 'text', languages: ['en'] }],
          expectedOutputs: [{ type: 'text', languages: ['en'] }],
        });
        return status !== 'unavailable';
      } catch {
        try {
          const status = await LanguageModel.availability();
          return status !== 'unavailable';
        } catch {
          return false;
        }
      }
    },

    getCatalog(): CatalogEntry[] {
      return [{
        id: 'gemini-nano',
        family: 'gemini',
        paramsB: 3,
        contextWindow: 4096,
        downloadMB: 0,
      }];
    },

    createEngine(_entry: CatalogEntry): Engine {
      return makeEngine(opts);
    },
  };
}

function makeEngine(opts: PromptApiAdapterOpts): Engine {
  let session: PromptApiSession | null = null;

  async function ensureSession(): Promise<PromptApiSession> {
    if (session) return session;
    if (typeof LanguageModel === 'undefined') throw new Error('Prompt API unavailable');
    const initialPrompts = opts.systemPrompt
      ? [{ role: 'system', content: opts.systemPrompt }]
      : undefined;
    session = await LanguageModel.create({
      ...(initialPrompts && { initialPrompts }),
      expectedInputs: [{ type: 'text', languages: ['en'] }],
      expectedOutputs: [{ type: 'text', languages: ['en'] }],
    });
    return session;
  }

  return {
    async generate(prompt: string, gen?: GenOpts): Promise<string> {
      const s = await ensureSession();
      return s.prompt(prompt, { signal: gen?.signal });
    },

    async *generateStream(prompt: string, gen?: GenOpts): AsyncIterable<string> {
      const s = await ensureSession();
      if (s.promptStreaming) {
        yield* s.promptStreaming(prompt, { signal: gen?.signal });
      } else {
        yield await s.prompt(prompt, { signal: gen?.signal });
      }
    },

    async unload(): Promise<void> {
      try { session?.destroy(); } catch { /* swallow */ }
      session = null;
    },
  };
}
```

- [ ] **Step 4: Run tests to verify pass**

Run: `bun test tests/adapters/prompt-api.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add src/adapters/prompt-api tests/adapters/prompt-api.test.ts
git commit -m "feat(prompt-api): adapter scaffold + isAvailable"
```

---

### Task 3: getCatalog returns gemini-nano entry

**Files:**
- Test: extend `tests/adapters/prompt-api.test.ts`

The implementation already returns the catalog. Add explicit tests.

- [ ] **Step 1: Append tests**

```ts
describe('promptApiAdapter — getCatalog', () => {
  it('returns a single gemini-nano entry', () => {
    const adapter = promptApiAdapter();
    const catalog = adapter.getCatalog();
    expect(Array.isArray(catalog)).toBe(true);
    expect((catalog as readonly { id: string }[]).length).toBe(1);
    const entry = (catalog as readonly { id: string; family: string; paramsB?: number; contextWindow: number; downloadMB?: number }[])[0]!;
    expect(entry.id).toBe('gemini-nano');
    expect(entry.family).toBe('gemini');
    expect(entry.contextWindow).toBe(4096);
    expect(entry.downloadMB).toBe(0);
  });
});
```

- [ ] **Step 2: Run tests to verify pass**

Run: `bun test tests/adapters/prompt-api.test.ts`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add tests/adapters/prompt-api.test.ts
git commit -m "test(prompt-api): catalog shape coverage"
```

---

### Task 4: createEngine returns working Engine (mocked LanguageModel)

**Files:**
- Test: extend `tests/adapters/prompt-api.test.ts`

- [ ] **Step 1: Append tests**

```ts
describe('promptApiAdapter — engine.generate', () => {
  it('creates session and returns prompt result', async () => {
    let sessionCreated = false;
    let promptCalledWith = '';
    globalThis.LanguageModel = {
      availability: async () => 'available',
      create: async () => {
        sessionCreated = true;
        return {
          prompt: async (input: string) => { promptCalledWith = input; return 'response'; },
          destroy: () => {},
        };
      },
    };
    const adapter = promptApiAdapter();
    const engine = adapter.createEngine!({ id: 'gemini-nano', family: 'gemini', contextWindow: 4096 });
    const out = await engine.generate('hello');
    expect(sessionCreated).toBe(true);
    expect(promptCalledWith).toBe('hello');
    expect(out).toBe('response');
  });

  it('reuses session across multiple generate calls', async () => {
    let createCount = 0;
    globalThis.LanguageModel = {
      availability: async () => 'available',
      create: async () => {
        createCount++;
        return {
          prompt: async () => 'r',
          destroy: () => {},
        };
      },
    };
    const adapter = promptApiAdapter();
    const engine = adapter.createEngine!({ id: 'gemini-nano', family: 'gemini', contextWindow: 4096 });
    await engine.generate('a');
    await engine.generate('b');
    expect(createCount).toBe(1);
  });

  it('passes systemPrompt to LanguageModel.create as initialPrompts', async () => {
    let createOpts: { initialPrompts?: { role: string; content: string }[] } | null = null;
    globalThis.LanguageModel = {
      availability: async () => 'available',
      create: async (opts: unknown) => {
        createOpts = opts as typeof createOpts;
        return { prompt: async () => '', destroy: () => {} };
      },
    };
    const adapter = promptApiAdapter({ systemPrompt: 'You are a helper.' });
    const engine = adapter.createEngine!({ id: 'gemini-nano', family: 'gemini', contextWindow: 4096 });
    await engine.generate('hi');
    expect(createOpts!.initialPrompts).toEqual([{ role: 'system', content: 'You are a helper.' }]);
  });

  it('forwards AbortSignal to session.prompt', async () => {
    let receivedSignal: AbortSignal | undefined;
    globalThis.LanguageModel = {
      availability: async () => 'available',
      create: async () => ({
        prompt: async (_input: string, o?: { signal?: AbortSignal }) => {
          receivedSignal = o?.signal;
          return '';
        },
        destroy: () => {},
      }),
    };
    const adapter = promptApiAdapter();
    const engine = adapter.createEngine!({ id: 'gemini-nano', family: 'gemini', contextWindow: 4096 });
    const ac = new AbortController();
    await engine.generate('hi', { signal: ac.signal });
    expect(receivedSignal).toBe(ac.signal);
  });

  it('unload destroys the session and resets state', async () => {
    let destroyed = false;
    let createCount = 0;
    globalThis.LanguageModel = {
      availability: async () => 'available',
      create: async () => {
        createCount++;
        return {
          prompt: async () => 'r',
          destroy: () => { destroyed = true; },
        };
      },
    };
    const adapter = promptApiAdapter();
    const engine = adapter.createEngine!({ id: 'gemini-nano', family: 'gemini', contextWindow: 4096 });
    await engine.generate('a');
    await engine.unload();
    expect(destroyed).toBe(true);
    await engine.generate('b');
    expect(createCount).toBe(2);
  });
});
```

- [ ] **Step 2: Run tests to verify pass**

Run: `bun test tests/adapters/prompt-api.test.ts`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add tests/adapters/prompt-api.test.ts
git commit -m "test(prompt-api): engine generate/unload behavior"
```

---

### Task 5: generateStream uses promptStreaming when available

**Files:**
- Test: extend `tests/adapters/prompt-api.test.ts`

- [ ] **Step 1: Append tests**

```ts
describe('promptApiAdapter — engine.generateStream', () => {
  it('uses promptStreaming when supported', async () => {
    globalThis.LanguageModel = {
      availability: async () => 'available',
      create: async () => ({
        prompt: async () => 'fallback',
        promptStreaming: async function* () { yield 'a'; yield 'b'; yield 'c'; },
        destroy: () => {},
      }),
    };
    const adapter = promptApiAdapter();
    const engine = adapter.createEngine!({ id: 'gemini-nano', family: 'gemini', contextWindow: 4096 });
    const chunks: string[] = [];
    for await (const c of engine.generateStream!('hi')) chunks.push(c);
    expect(chunks).toEqual(['a', 'b', 'c']);
  });

  it('falls back to single-chunk yield when promptStreaming not available', async () => {
    globalThis.LanguageModel = {
      availability: async () => 'available',
      create: async () => ({
        prompt: async () => 'whole',
        destroy: () => {},
      }),
    };
    const adapter = promptApiAdapter();
    const engine = adapter.createEngine!({ id: 'gemini-nano', family: 'gemini', contextWindow: 4096 });
    const chunks: string[] = [];
    for await (const c of engine.generateStream!('hi')) chunks.push(c);
    expect(chunks).toEqual(['whole']);
  });
});
```

- [ ] **Step 2: Run tests to verify pass**

Run: `bun test tests/adapters/prompt-api.test.ts`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add tests/adapters/prompt-api.test.ts
git commit -m "test(prompt-api): streaming fallback behavior"
```

---

### Task 6: Run shared adapter contract conformance test

**Files:**
- Test: extend `tests/adapters/prompt-api.test.ts`

- [ ] **Step 1: Append**

```ts
import { runAdapterContract } from '../../src/contract-tests';

describe('promptApiAdapter — contract conformance', () => {
  it('passes the shared adapter contract suite', async () => {
    globalThis.LanguageModel = {
      availability: async () => 'available',
      create: async () => ({ prompt: async () => '', destroy: () => {} }),
    };
    const adapter = promptApiAdapter();
    const report = await runAdapterContract(adapter);
    if (!report.passed) console.error(report.failures);
    expect(report.passed).toBe(true);
  });
});
```

- [ ] **Step 2: Run tests to verify pass**

Run: `bun test tests/adapters/prompt-api.test.ts`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add tests/adapters/prompt-api.test.ts
git commit -m "test(prompt-api): adapter contract conformance"
```

---

### Task 7: End-to-end picker integration

**Files:**
- Test: extend `tests/adapters/prompt-api.test.ts`

- [ ] **Step 1: Append**

```ts
import { createPicker } from '../../src/picker';

describe('promptApiAdapter — integrated with createPicker', () => {
  it('picker selects prompt-api when available and returns a working engine', async () => {
    globalThis.LanguageModel = {
      availability: async () => 'available',
      create: async () => ({
        prompt: async (input: string) => `echo: ${input}`,
        destroy: () => {},
      }),
    };
    const picker = createPicker({
      adapters: [promptApiAdapter()],
      profile: { hard: {}, soft: {} },
      runtime: 'browser',
    });
    const sel = await picker.pickOnce();
    expect(sel).not.toBeNull();
    expect(sel!.kind).toBe('local');
    expect(sel!.adapterId).toBe('prompt-api');
    if (sel!.kind === 'local') {
      const out = await sel.engine.generate('ping');
      expect(out).toBe('echo: ping');
    }
    picker.dispose();
  });

  it('picker excludes prompt-api when LanguageModel global is missing', async () => {
    globalThis.LanguageModel = undefined;
    const picker = createPicker({
      adapters: [promptApiAdapter()],
      profile: { hard: {}, soft: {} },
      runtime: 'browser',
    });
    const sel = await picker.pickOnce();
    expect(sel).toBeNull();
    picker.dispose();
  });
});
```

- [ ] **Step 2: Run tests to verify pass**

Run: `bun test tests/adapters/prompt-api.test.ts`
Expected: PASS.

- [ ] **Step 3: Run the entire suite**

Run: `bun test`
Expected: every Plan 1 test still PASS plus the new Plan 2 tests.

- [ ] **Step 4: Commit**

```bash
git add tests/adapters/prompt-api.test.ts
git commit -m "test(prompt-api): end-to-end picker integration"
```

---

### Task 8: Browser smoke test (Playwright)

**Files:**
- Create: `tests/browser/prompt-api.html`
- Create: `tests/browser/prompt-api.spec.ts`
- Modify: `package.json` (add Playwright dep + script)

This task is OPTIONAL for v0.2 but verifies the adapter against a real Chrome with Prompt API enabled. Skip if no Chrome with the flags available; mark Plan 2 done after Task 7.

- [ ] **Step 1: Install Playwright**

```bash
bun add -D @playwright/test
bunx playwright install chromium
```

- [ ] **Step 2: Write `tests/browser/prompt-api.html`**

```html
<!doctype html>
<html>
<head><meta charset="utf-8"><title>llm-pick prompt-api smoke</title></head>
<body>
<script type="module">
import { createPicker } from '/dist/index.js';
import { promptApiAdapter } from '/dist/adapters/prompt-api/index.js';

const out = document.createElement('pre');
out.id = 'output';
document.body.appendChild(out);

(async () => {
  const picker = createPicker({
    adapters: [promptApiAdapter({ systemPrompt: 'Reply briefly.' })],
    profile: { hard: {}, soft: {} },
  });
  const sel = await picker.pickOnce({ wait: 'fresh', timeoutMs: 10000 });
  if (!sel || sel.kind !== 'local') { out.textContent = 'NO_LOCAL_SELECTION'; return; }
  const text = await sel.engine.generate('Say hi.');
  out.textContent = `OK:${text.slice(0, 50)}`;
})();
</script>
</body>
</html>
```

- [ ] **Step 3: Write `tests/browser/prompt-api.spec.ts`**

```ts
import { test, expect } from '@playwright/test';

test('prompt-api adapter loads and generates in real Chrome', async ({ page }) => {
  await page.goto('http://localhost:8765/tests/browser/prompt-api.html');
  await expect(page.locator('#output')).toContainText('OK:', { timeout: 30_000 });
});
```

- [ ] **Step 4: Add Playwright config and run script**

Add to `package.json` scripts:
```json
"test:browser": "bunx serve -l 8765 . & sleep 1 && bunx playwright test tests/browser"
```

- [ ] **Step 5: Run the smoke test**

Requires Chrome with `chrome://flags/#prompt-api-for-gemini-nano` enabled and the on-device model downloaded.

Run: `bun run build && bun run test:browser`
Expected: PASS.

If Chrome flags aren't set, this test is expected to fail/skip — that's environmental, not a code bug.

- [ ] **Step 6: Commit**

```bash
git add tests/browser package.json
git commit -m "test(prompt-api): browser smoke test (Playwright)"
```

---

### Task 9: Bump version and tag v0.2.0

**Files:**
- Modify: `package.json`

- [ ] **Step 1: Bump version**

Change `package.json` `"version"` field from `"0.1.0"` to `"0.2.0"`.

- [ ] **Step 2: Update README**

Append a section documenting the new adapter:

```markdown
## Adapters

### `llm-pick/adapters/prompt-api`

Chrome Prompt API (Gemini Nano, in-browser).

```ts
import { promptApiAdapter } from 'llm-pick/adapters/prompt-api';

const picker = createPicker({
  adapters: [promptApiAdapter({ systemPrompt: 'Be concise.' })],
});
```

Available on Chrome with the on-device model enabled (chrome://flags/#prompt-api-for-gemini-nano + chrome://components for the Optimization Guide On Device Model).
```

- [ ] **Step 3: Final verification**

Run: `bun test && bun run typecheck && bun run build`
Expected: all green.

- [ ] **Step 4: Commit + tag**

```bash
git add package.json README.md
git commit -m "chore: bump v0.2.0 — prompt-api adapter"
git tag v0.2.0
```

---

## Plan 2 complete

`llm-pick` v0.2 ships core + the Prompt API adapter, end-to-end. The next plans build out WebLLM, Transformers.js, and cloud adapters on top of the same contract.
