import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [tailwindcss(), sveltekit()],
  // llm-pick is bun-linked; its dist contains `import('@huggingface/transformers')`
  // and `import('@mlc-ai/web-llm')`. Without these hints, Vite scans llm-pick's
  // own node_modules (which lacks the optional peer deps) and fails. Forcing
  // include resolves them against this project's node_modules instead.
  optimizeDeps: {
    include: ['@huggingface/transformers', '@mlc-ai/web-llm'],
  },
});
