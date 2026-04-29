import { defineConfig } from 'vite'
import react, { reactCompilerPreset } from '@vitejs/plugin-react'
import babel from '@rolldown/plugin-babel'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    babel({ presets: [reactCompilerPreset()] }),
    tailwindcss(),
  ],
  // llm-pick is bun-linked; its dist contains `import('@huggingface/transformers')`
  // and `import('@mlc-ai/web-llm')`. Without these hints, Vite scans llm-pick's
  // own node_modules (which lacks the optional peer deps) and fails. Forcing
  // include resolves them against this project's node_modules instead.
  optimizeDeps: {
    include: ['@huggingface/transformers', '@mlc-ai/web-llm'],
  },
})
