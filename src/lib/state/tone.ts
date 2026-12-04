// Pure tone helpers — split from `tone.svelte.ts` so the Bun test runner can
// import these without compiling Svelte runes. Runes are evaluated only inside
// `.svelte.ts` (or `.svelte`) files; bun test will throw `$state is not
// defined` if a test imports a module that touches them at top level.

export type Tone = 'safe' | 'balanced' | 'wild';

export const VALID_TONES: ReadonlySet<Tone> = new Set(['safe', 'balanced', 'wild']);

export function toneFloor(tone: Tone): number {
  switch (tone) {
    case 'safe':
      return 0;
    case 'balanced':
      return 1;
    case 'wild':
      return 2;
  }
}
