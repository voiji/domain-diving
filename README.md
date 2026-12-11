# Domain Divining

You have an idea and need a name for it. Describe the idea in one sentence, and Domain Divining suggests domain names and shows which ones are free. It runs in your browser with no backend: a language model, usually on your own device, writes the names, and a DNS lookup checks each one.

Try it at [domain-diving.vercel.app](https://domain-diving.vercel.app).

It is also the example app of [local-first-ai](https://github.com/voiji/local-first-ai), the library that picks the model. Open the browser console to see how it picks:

```text
[local-first-ai] probe: Gemini Nano not available · WebGPU yes · transformers.js yes · cloud key no · downloaded: none
[local-first-ai] serving: transformers-js/onnx-community/Qwen2.5-1.5B-Instruct (local)
```

That is a Chrome with Gemini Nano turned off. With Nano on, `prompt-api/text` serves.

Open the app in Chrome, Safari and Firefox, and compare the console of each.

## What it does

- Writes names in rounds until it has found enough free domains. If a round brings few new names, the next round asks for more varied ones.
- Checks each name with Google Public DNS. A name with no DNS records shows as free. This is a good guess, not a promise: a registered domain with no records shows as free too.
- Lets you pick the endings (.com, .io, .dev and more), with a rough first-year price for each.
- Has a tone control, safe, balanced or wild, for how far the names stray from the words of your idea.
- Checks one name that you type, outside a search.
- Keeps your favorites and the last 20 searches in the browser.
- Links each free domain to its Namecheap registration page.

## Which model writes the names

local-first-ai probes the browser and picks the best of these:

| Model | Where it runs | What it needs |
|---|---|---|
| Gemini Nano (Chrome's Prompt API) | your device | Chrome with the built-in model downloaded |
| WebLLM | your device | WebGPU |
| transformers.js | your device | WebGPU or WebAssembly. The app turns it off in Safari, where it runs out of memory. |
| Claude | Anthropic's cloud | your own API key |

The first time a local model runs, the browser downloads its weights. That can take a minute, and you cannot cancel it. Later visits use the cached copy.

To use Claude, run this in the browser console:

```js
localStorage.setItem('anthropic-api-key', 'sk-ant-...');
```

Do this only on your own machine. The key stays in the browser in plain text, and the browser sends it to Anthropic directly.

## Run it

You need Bun, and Node.js 24.4.0 (see `.tool-versions`).

```sh
bun install
bun run dev
```

Open the URL that Vite prints. The page `/dogfood` is a test page for local-first-ai: it shows the probed device, the ranked models and the download progress, and it sends a test prompt.

| Command | What it does |
|---|---|
| `bun run build` | Builds a static site into `build/`. |
| `bun run preview` | Serves the built site. |
| `bun test` | Runs the unit tests. |
| `bun run typecheck` | Runs `svelte-check` and `tsgo`. |
| `bun run lint` | Runs Biome. `bun run lint:fix` applies the fixes. |
| `bun run eval` | Runs the promptfoo prompt evals. See `evals/README.md`. |

A pre-commit hook runs `lint-staged` on the staged files.

## Deploy

The site is static. `vercel.json` builds it with Bun and serves `200.html` for every path, so client-side routes survive a reload. On another static host, upload `build/` and serve `200.html` for unknown paths.

## Where things are

| Path | What is in it |
|---|---|
| `src/routes/+page.svelte` | The search page. |
| `src/routes/dogfood/` | The local-first-ai test page. |
| `src/lib/state/engine.svelte.ts` | The local-first-ai setup: probe, router, and the browser blocks. |
| `src/lib/router-log.ts` | The `[local-first-ai]` console lines. |
| `src/lib/names.ts` | Prompts, response parsing and the topic filter. |
| `src/lib/dns.ts` | The DNS check. |
| `src/lib/tlds.ts` | Domain endings and rough prices. |
| `src/lib/state/` | Svelte 5 state: search, tone, favorites and history. |
| `src/lib/reranker.ts` | An experimental embeddings reranker, for development builds only. |
| `evals/` | promptfoo configuration, datasets and baseline results. |
