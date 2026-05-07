// Domain-search state machine — the iterative "generate → DNS-check → maybe
// generate again" loop, plus the surrounding lifecycle (start, cancel, reset,
// reopen-from-history). Split into two layers:
//
//   runOneBatch: one round = pick selection-appropriate prompt, generate
//                candidates, DNS-check the fresh ones, mark each row.
//   runLoop:     call runOneBatch until a caller-supplied stop predicate is
//                satisfied, capped by MAX_ROUNDS and MAX_DRY.
//
// Cancellation flows through both: a flag for sync checkpoints + an
// AbortController for in-flight fetches.

import { checkAvailability } from '../dns';
import { type AttemptRow, generateRound, type NameResult, TARGET_AVAILABLE } from '../names';
import type { Selection } from '../picker';
import type { HistorySession } from '../storage';
import { tldOf } from '../tlds';
import type { EnginePicker } from './engine.svelte';

export type Phase = 'idle' | 'generating' | 'checking' | 'done';

interface Session {
  id: string;
  startedAt: number;
}

export interface DomainSearchOpts {
  engine: EnginePicker;
  getTlds: () => Set<string>;
  onError: (msg: string | null) => void;
}

const MAX_ROUNDS = 15;
// Each dry round runs a slow, divergent prompt — past 3 dry in a row the
// generator's clearly out of new material on this idea, and waiting for a
// 4th or 5th round to confirm just costs the user time.
const MAX_DRY = 3;
const FIND_MORE_BATCH = 20;

interface LoopState {
  totalFresh: number;
  totalFound: number;
  rounds: number;
}

export class DomainSearch {
  attempts = $state<AttemptRow[]>([]);
  phase = $state<Phase>('idle');
  progress = $state({ checked: 0, total: 0 });
  round = $state(0);
  session = $state<Session | null>(null);

  private seen = new Set<string>();
  private roundIdx = 0;
  private cancelled = false;
  private abort: AbortController | null = null;

  private engine: EnginePicker;
  private getTlds: () => Set<string>;
  private onError: (msg: string | null) => void;

  constructor(opts: DomainSearchOpts) {
    this.engine = opts.engine;
    this.getTlds = opts.getTlds;
    this.onError = opts.onError;
  }

  available = $derived(this.attempts.filter((a) => a.status === 'available'));

  get isWorking(): boolean {
    return this.phase === 'generating' || this.phase === 'checking' || this.engine.isWarming;
  }

  private runOneBatch = async (
    sel: Selection,
    idea: string,
    signal: AbortSignal,
    creativityBoost = 0,
  ): Promise<{ fresh: number; found: number }> => {
    this.phase = 'generating';
    this.progress = { checked: 0, total: 0 };

    const tlds = Array.from(this.getTlds());
    if (tlds.length === 0) {
      this.onError('Pick at least one TLD ending before generating.');
      return { fresh: 0, found: 0 };
    }

    const roundIdx = this.roundIdx++;
    this.round += 1;

    const exclude = Array.from(this.seen);
    const pool = await generateRound(sel, idea, exclude, {
      tlds,
      round: roundIdx,
      signal,
      creativityBoost,
    });
    if (this.cancelled) return { fresh: 0, found: 0 };

    const allowed = this.getTlds();
    const tldOk = pool.filter((n) => allowed.has(tldOf(n.domain)));
    const fresh = tldOk.filter((n) => !this.seen.has(n.domain));
    for (const n of fresh) this.seen.add(n.domain);
    if (import.meta.env?.DEV) {
      console.info('[domain-search] round', roundIdx, {
        boost: creativityBoost,
        pool: pool.length,
        tldRejected: pool.length - tldOk.length,
        seenRejected: tldOk.length - fresh.length,
        fresh: fresh.length,
        sample: pool.slice(0, 5).map((n) => n.domain),
      });
    }
    if (fresh.length === 0) return { fresh: 0, found: 0 };

    this.progress = { checked: 0, total: fresh.length };
    this.phase = 'checking';
    this.attempts = [
      ...this.attempts,
      ...fresh.map<AttemptRow>((n) => ({ ...n, status: 'checking' })),
    ];

    let foundThisBatch = 0;
    await Promise.all(
      fresh.map(async (n) => {
        try {
          const status = await checkAvailability(n.domain, signal);
          this.progress = { ...this.progress, checked: this.progress.checked + 1 };
          this.attempts = this.attempts.map((a) => (a.domain === n.domain ? { ...a, status } : a));
          if (status === 'available') foundThisBatch++;
        } catch (e) {
          if (!(e instanceof Error) || e.name !== 'AbortError') {
            this.progress = { ...this.progress, checked: this.progress.checked + 1 };
            this.attempts = this.attempts.map((a) =>
              a.domain === n.domain ? { ...a, status: 'error' } : a,
            );
          }
        }
      }),
    );
    return { fresh: fresh.length, found: foundThisBatch };
  };

  private runLoop = async (
    sel: Selection,
    idea: string,
    shouldContinue: (state: LoopState) => boolean,
    initialBoost = 0,
  ): Promise<void> => {
    this.cancelled = false;
    this.abort = new AbortController();
    const signal = this.abort.signal;

    const state: LoopState = { totalFresh: 0, totalFound: 0, rounds: 0 };
    let consecutiveDry = 0;

    try {
      while (!this.cancelled && state.rounds < MAX_ROUNDS && shouldContinue(state)) {
        // initialBoost = where this caller is starting (e.g. find-more on a
        // loaded session begins partway up the divergence ramp). Each dry
        // round adds another notch on top, until we bail at MAX_DRY.
        const boost = initialBoost + consecutiveDry;
        const { fresh, found } = await this.runOneBatch(sel, idea, signal, boost);
        if (this.cancelled) break;
        state.rounds++;
        state.totalFresh += fresh;
        state.totalFound += found;
        if (fresh === 0) {
          if (++consecutiveDry >= MAX_DRY) {
            this.onError(
              'Generator keeps repeating the same names. Try adding more specifics to your description.',
            );
            break;
          }
        } else {
          consecutiveDry = 0;
        }
      }
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) {
        const msg = e instanceof Error ? e.message : '';
        this.onError(msg || 'Something went wrong. Try again?');
      }
    } finally {
      this.phase = 'done';
    }
  };

  start = async (idea: string): Promise<void> => {
    if (!idea || this.isWorking) return;
    this.onError(null);
    this.seen = new Set();
    this.attempts = [];
    this.round = 0;
    this.roundIdx = 0;
    const now = Date.now();
    this.session = { id: `s-${now}`, startedAt: now };
    const sel = await this.engine.ensureSelection();
    if (!sel) {
      this.onError('No engine available — install a model or configure a cloud key.');
      this.phase = 'idle';
      return;
    }
    // engine.isWarming is sourced from picker.engineLoading — flips on
    // automatically when the first generate() is in flight, off after.
    this.runLoop(sel, idea, (s) => s.totalFound < TARGET_AVAILABLE);
  };

  findMore = async (idea: string): Promise<void> => {
    if (!idea || this.isWorking) return;
    this.onError(null);
    const sel = await this.engine.ensureSelection();
    if (!sel) {
      this.onError('No engine available — install a model or configure a cloud key.');
      this.phase = 'idle';
      return;
    }
    // Find-more always starts past the easy-name phase — push the prompt
    // toward divergence from round one, scaled by how many names we've
    // already chewed through. Without this, loaded sessions re-enter the
    // exact prompt that produced the earlier batch and get back duplicates.
    const initialBoost = Math.min(1 + Math.floor(this.seen.size / 30), 3);
    await this.runLoop(sel, idea, (s) => s.totalFresh < FIND_MORE_BATCH, initialBoost);
  };

  cancel = (): void => {
    this.cancelled = true;
    this.abort?.abort();
  };

  reset = (): void => {
    this.cancel();
    this.attempts = [];
    this.phase = 'idle';
    this.progress = { checked: 0, total: 0 };
    this.round = 0;
    this.roundIdx = 0;
    this.seen = new Set();
    this.session = null;
  };

  loadSession = (s: HistorySession): void => {
    this.cancel();
    this.attempts = s.attempts;
    this.seen = new Set(s.attempts.map((a) => a.domain));
    this.session = { id: s.id, startedAt: s.startedAt };
    this.round = 0;
    // Skip ahead in the prompt rotation by the rough number of rounds the
    // original session ran, so a follow-up find-more doesn't restart from
    // the same prompt that already produced these names.
    this.roundIdx = Math.floor(s.attempts.length / 16) + 1;
    this.phase = 'done';
    this.progress = { checked: 0, total: 0 };
  };
}

export type { NameResult };
