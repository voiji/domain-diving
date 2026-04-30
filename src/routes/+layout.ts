// Single-page-app: app is fully client-side (browser DNS, localStorage,
// in-browser LLMs). Disable SSR so SvelteKit emits a static `200.html`
// fallback and routes everything client-side.
export const ssr = false;
export const prerender = false;
