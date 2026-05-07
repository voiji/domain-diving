<script lang="ts">
  // smart-llm dogfood. Exercises the full progressive-enhancement story
  // end-to-end against real browser primitives.
  //
  //   - probeDevice() → real WebGPU
  //   - createCacheProbe() → real IndexedDB
  //   - smartRouter({ providers: { anthropic, local }, ambition })
  //   - generateText() through smart-llm's LanguageModelV3
  //   - control.candidates / current / progress / status reactive
  //   - 'upgrade' event when prep completes

  import { browser } from '$app/environment';
  import { generateText } from 'ai';
  import {
    type AvailabilitySnapshot,
    type ControlCandidate,
    type ControlCurrent,
    createCacheProbe,
    modelIdOrThrow,
    probeDevice,
    smartRouter,
    type UpgradeEvent,
  } from 'smart-llm';
  import { onMount } from 'svelte';

  let apiKey = $state('');
  let prompt = $state('Three brand names for a coffee subscription service.');
  let output = $state('');
  let inflight = $state(false);
  let error = $state<string | null>(null);

  let device = $state<AvailabilitySnapshot['device'] | null>(null);
  let cachedModels = $state<string[]>([]);
  let promptApiSupported = $state(false);
  let transformersJsSupported = $state(false);

  let model: ReturnType<typeof smartRouter> | null = $state(null);
  let candidates = $state<readonly ControlCandidate[]>([]);
  let current = $state<ControlCurrent | null>(null);
  let progress = $state<number | null>(null);
  let status = $state<'ready' | 'preparing'>('ready');
  let upgrades = $state<UpgradeEvent[]>([]);

  let unsubscribers: Array<() => void> = [];

  async function probeAndBuild(): Promise<void> {
    if (!browser) return;
    const dev = await probeDevice();
    device = dev;

    const cacheProbe = createCacheProbe();
    const candidateIds = [
      'Llama-3.2-1B-Instruct-q4f16_1-MLC',
      'Llama-3.2-3B-Instruct-q4f16_1-MLC',
      'Llama-3.1-8B-Instruct-q4f16_1-MLC-1k',
    ];
    const cached: string[] = [];
    for (const id of candidateIds) if (await cacheProbe.isCached(id)) cached.push(id);
    cachedModels = cached;

    const [browserAi, trj] = await Promise.all([
      import('@browser-ai/core'),
      import('@browser-ai/transformers-js'),
    ]);
    promptApiSupported = browserAi.doesBrowserSupportBrowserAI();
    transformersJsSupported = trj.doesBrowserSupportTransformersJS();

    const availability: AvailabilitySnapshot = {
      device: dev,
      cachedModels: new Set(cached.map((s) => modelIdOrThrow(`webllm/${s}`))),
      promptApi: promptApiSupported,
      transformersJs: transformersJsSupported,
    };

    rebuild(availability);
  }

  function rebuild(availability: AvailabilitySnapshot): void {
    if (!apiKey) return;
    for (const u of unsubscribers) u();
    unsubscribers = [];

    const r = smartRouter({ providers: { anthropic: apiKey, local: true } }, { availability });
    model = r;
    candidates = r.control.candidates.get();
    current = r.control.current.get();
    progress = r.control.progress.get();
    status = r.control.status.get();

    unsubscribers.push(
      r.control.candidates.subscribe((c) => (candidates = c)),
      r.control.current.subscribe((c) => (current = c)),
      r.control.progress.subscribe((p) => (progress = p)),
      r.control.status.subscribe((s) => (status = s)),
      r.control.onUpgrade((e) => (upgrades = [...upgrades, e])),
    );
  }

  async function generate(): Promise<void> {
    if (!model) return;
    inflight = true;
    error = null;
    output = '';
    try {
      const result = await generateText({ model: model.model, prompt });
      output = result.text;
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    } finally {
      inflight = false;
    }
  }

  onMount(() => {
    void probeAndBuild();
    return () => {
      for (const u of unsubscribers) u();
    };
  });

  $effect(() => {
    if (apiKey) void probeAndBuild();
  });
</script>

<div class="container">
  <h1>smart-llm dogfood</h1>
  <p class="subtle">
    Exercises smart-llm's full progressive-enhancement stack against real browser primitives.
    See <code>src/routes/dogfood/+page.svelte</code>.
  </p>

  <section>
    <h2>Device + cache probe</h2>
    <pre>{JSON.stringify({ device, cachedModels, promptApiSupported, transformersJsSupported }, null, 2)}</pre>
  </section>

  <section>
    <label>
      Anthropic API key
      <input type="password" bind:value={apiKey} placeholder="sk-ant-..." />
    </label>
  </section>

  {#if model}
    <section>
      <h2>Control state</h2>
      <p>status: <strong>{status}</strong></p>
      <p>current: <code>{current?.id}</code> ({current?.provider}, local: {current?.local})</p>
      <p>progress: {progress === null ? 'idle' : `${Math.round(progress * 100)}%`}</p>
      <h3>Candidates ({candidates.length})</h3>
      <ul>
        {#each candidates as c (c.id)}
          <li>
            <code>{c.id}</code> — score {c.score.toFixed(2)} —
            <span class:available={c.available} class:unavailable={!c.available}>
              {c.available ? 'available' : 'unavailable'}
            </span>
          </li>
        {/each}
      </ul>
      {#if upgrades.length > 0}
        <h3>Upgrade events</h3>
        <ul>
          {#each upgrades as u, i (i)}
            <li><code>{u.from}</code> → <code>{u.to}</code></li>
          {/each}
        </ul>
      {/if}
    </section>

    <section>
      <h2>Generate</h2>
      <textarea bind:value={prompt} rows="3"></textarea>
      <button onclick={generate} disabled={inflight}>
        {inflight ? 'Generating...' : 'Generate'}
      </button>
      {#if error}<p class="error">{error}</p>{/if}
      {#if output}<pre>{output}</pre>{/if}
    </section>
  {/if}
</div>

<style>
  .container {
    max-width: 720px;
    margin: 2rem auto;
    padding: 1rem;
    font-family: system-ui, sans-serif;
  }
  .subtle {
    color: #666;
    font-size: 0.9rem;
  }
  section {
    margin-block: 1.5rem;
  }
  pre {
    background: #f6f6f6;
    padding: 0.75rem;
    border-radius: 4px;
    overflow-x: auto;
    white-space: pre-wrap;
  }
  label {
    display: block;
  }
  input[type='password'],
  textarea {
    width: 100%;
    padding: 0.5rem;
    margin-top: 0.25rem;
    box-sizing: border-box;
  }
  button {
    padding: 0.5rem 1rem;
    margin-top: 0.5rem;
  }
  .available {
    color: #0a7;
  }
  .unavailable {
    color: #c33;
  }
  .error {
    color: #c33;
  }
  ul {
    padding-inline-start: 1rem;
  }
  li {
    margin-block: 0.25rem;
  }
</style>
