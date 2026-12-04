// User-facing creativity posture for the generator. Maps to a `creativityBoost`
// floor (see `toneFloor` in `./tone`) that the existing dry-round escalation
// in `runLoop` stacks on top of.
//
// Persisted to localStorage so the user's choice survives reloads, matching
// the favorites + history idiom.

import { loadJson, saveJson, TONE_KEY } from '../storage';
import { type Tone, VALID_TONES } from './tone';

export { type Tone, toneFloor } from './tone';

function readPersisted(): Tone {
  const raw = loadJson<unknown>(TONE_KEY, 'balanced');
  return typeof raw === 'string' && VALID_TONES.has(raw as Tone) ? (raw as Tone) : 'balanced';
}

class ToneStore {
  tone = $state<Tone>(readPersisted());

  constructor() {
    $effect.root(() => {
      $effect(() => saveJson(TONE_KEY, this.tone));
    });
  }
}

export const toneState = new ToneStore();
