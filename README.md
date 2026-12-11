# domain-checker

domain-checker is a browser app that suggests domain names for an idea and shows which names are free. You describe the idea in one sentence. A language model generates candidate names, and the app checks each name with a DNS lookup.

The app runs in the browser with no backend. When the browser can run a model locally, the app uses that model. If you add an Anthropic API key, the app can also use Claude.

## What the app does

- Generates names in rounds until it finds enough available domains. If a round gives few new names, the next round asks for more varied names.
- Checks availability with Google Public DNS. A name with no DNS records (NXDOMAIN) shows as available. This is an estimate, because a registered domain with no DNS records also shows as available.
- Lets you choose the top-level domains (TLDs) to search and shows a rough first-year price for each TLD.
- Has a tone control with three values: safe, balanced and wild. The tone sets how far the names can move away from the words of the idea.
- Checks a single name or domain that you type, outside of a search.
- Keeps favorites and the last 20 searches in localStorage.
- Links each available domain to the Namecheap registration page.

## Language models

The app selects a model through `local-first-ai`, a local library in `../../smart-llm`. `local-first-ai` probes the browser and picks from these providers:

| Provider | Where it runs | Requirement |
|---|---|---|
| Chrome Prompt API | In the browser | A Chrome version with the built-in model |
| WebLLM | In the browser | WebGPU |
| transformers.js | In the browser | WebGPU or WebAssembly. The app turns it off in Safari and Firefox. |
| Anthropic | Cloud | An API key in localStorage |

The first time the app runs a local model, it downloads the model weights. This can take a minute, and you cannot cancel the download. The browser caches the weights for later visits.

To use Claude, open the browser console and run this command:

```js
localStorage.setItem('anthropic-api-key', 'sk-ant-...');
```

Warning: Use this only on your own machine. The key stays in the browser in plain text, and the browser sends requests to Anthropic directly.

## Requirements

- Bun
- Node.js 24.4.0 (see `.tool-versions`)
- The `local-first-ai` repository, cloned to `../../smart-llm` relative to this folder. `package.json` loads `local-first-ai` from that path, so `bun install` fails without it.

## Run the app

1. Clone `local-first-ai` to `../../smart-llm`. The folder keeps the old name, because `package.json` uses that path.
2. Install the dependencies:

   ```sh
   bun install
   ```

3. Start the development server:

   ```sh
   bun run dev
   ```

4. Open the URL that Vite prints.

The route `/dogfood` is a test page for `local-first-ai`. It shows the probed device, the candidate models, and the download progress, and it sends a test prompt.

## Scripts

| Command | What it does |
|---|---|
| `bun run dev` | Starts the Vite development server. |
| `bun run build` | Builds a static site into `build/`. |
| `bun run preview` | Serves the built site. |
| `bun test` | Runs the unit tests. |
| `bun run typecheck` | Runs `svelte-check` and `tsgo`. |
| `bun run lint` | Runs Biome. `bun run lint:fix` applies the fixes. |
| `bun run eval` | Runs the promptfoo prompt evals. See `evals/README.md`. |

A pre-commit hook runs `lint-staged` on the staged files.

## Deploy

The app uses `@sveltejs/adapter-static` with `200.html` as the fallback page. Upload the `build/` folder to any static host, and configure the host to serve `200.html` for unknown paths.

## Project layout

| Path | Contents |
|---|---|
| `src/routes/+page.svelte` | The main search page. |
| `src/routes/dogfood/` | The `local-first-ai` test page. |
| `src/lib/names.ts` | Prompts, response parsing and the topic-relevance filter. |
| `src/lib/dns.ts` | The DNS availability check. |
| `src/lib/tlds.ts` | TLD lists and rough prices. |
| `src/lib/state/` | Svelte 5 state classes: search, engine, tone, favorites and history. |
| `src/lib/reranker.ts` | An experimental embeddings reranker. Only development builds use it. |
| `evals/` | promptfoo configuration, datasets and the baseline results. |
