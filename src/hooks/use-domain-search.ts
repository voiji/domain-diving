// Domain-search state machine — the iterative "generate → DNS-check → maybe
// generate again" loop, plus the surrounding lifecycle (start, cancel, reset,
// reopen-from-history). Split into two layers:
//
//   runOneBatch:     one round = pick selection-appropriate prompt, generate
//                    candidates, DNS-check the fresh ones, mark each row.
//   runUntilFilled:  call runOneBatch until TARGET_AVAILABLE found, MAX_ROUNDS
//                    reached, or MAX_DRY consecutive empty rounds.
//
// Cancellation flows through both: a ref flag for sync checkpoints + an
// AbortController for in-flight fetches.

import { useRef, useState } from 'react';
import { type Selection } from 'llm-pick';
import {
  type AttemptRow, type NameResult, TARGET_AVAILABLE, generateRound,
} from '../lib/names';
import { tldOf } from '../lib/tlds';
import { checkAvailability } from '../lib/dns';
import type { HistorySession } from '../lib/storage';
import type { EngineApi } from './use-engine-picker';

export type Phase = 'idle' | 'generating' | 'checking' | 'done';

interface Session { id: string; startedAt: number }

export interface SearchApi {
  attempts: AttemptRow[];
  available: AttemptRow[];
  phase: Phase;
  progress: { checked: number; total: number };
  round: number;
  isWorking: boolean;
  session: Session | null;
  start: (idea: string) => Promise<void>;
  findMore: (idea: string) => Promise<void>;
  cancel: () => void;
  reset: () => void;
  loadSession: (s: HistorySession) => void;
}

interface Options {
  engine: EngineApi;
  getTlds: () => Set<string>;
  onError: (msg: string | null) => void;
}

const MAX_ROUNDS = 15;
const MAX_DRY = 6;

export function useDomainSearch({ engine, getTlds, onError }: Options): SearchApi {
  const [attempts, setAttempts] = useState<AttemptRow[]>([]);
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState({ checked: 0, total: 0 });
  const [round, setRound] = useState(0);
  const [session, setSession] = useState<Session | null>(null);

  const seenRef = useRef<Set<string>>(new Set());
  const roundRef = useRef(0);
  const cancelRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  const available = attempts.filter((a) => a.status === 'available');
  const isWorking = phase === 'generating' || phase === 'checking' || engine.isWarming;

  // ---------- one round: generate + DNS-check ----------
  const runOneBatch = async (
    sel: Selection,
    idea: string,
    signal: AbortSignal,
  ): Promise<{ fresh: number; found: number }> => {
    setPhase('generating');
    setProgress({ checked: 0, total: 0 });

    const tlds = Array.from(getTlds());
    if (tlds.length === 0) {
      onError('Pick at least one TLD ending before generating.');
      return { fresh: 0, found: 0 };
    }

    const roundIdx = roundRef.current++;
    setRound((r) => r + 1);

    const exclude = Array.from(seenRef.current);
    const pool = await generateRound(sel, idea, exclude, { tlds, round: roundIdx, signal });
    if (cancelRef.current) return { fresh: 0, found: 0 };

    const allowed = getTlds();
    const fresh = pool
      .filter((n) => allowed.has(tldOf(n.domain)))
      .filter((n) => !seenRef.current.has(n.domain));
    fresh.forEach((n) => seenRef.current.add(n.domain));
    if (fresh.length === 0) return { fresh: 0, found: 0 };

    setProgress({ checked: 0, total: fresh.length });
    setPhase('checking');
    setAttempts((prev) => [...prev, ...fresh.map<AttemptRow>((n) => ({ ...n, status: 'checking' }))]);

    let foundThisBatch = 0;
    await Promise.all(fresh.map(async (n) => {
      try {
        const status = await checkAvailability(n.domain, signal);
        setProgress((p) => ({ ...p, checked: p.checked + 1 }));
        setAttempts((prev) => prev.map((a) => (a.domain === n.domain ? { ...a, status } : a)));
        if (status === 'available') foundThisBatch++;
      } catch (e) {
        if (!(e instanceof Error) || e.name !== 'AbortError') {
          setProgress((p) => ({ ...p, checked: p.checked + 1 }));
          setAttempts((prev) => prev.map((a) => (a.domain === n.domain ? { ...a, status: 'error' } : a)));
        }
      }
    }));
    return { fresh: fresh.length, found: foundThisBatch };
  };

  // ---------- the outer loop ----------
  const runUntilFilled = async (sel: Selection, idea: string): Promise<void> => {
    cancelRef.current = false;
    abortRef.current = new AbortController();
    const signal = abortRef.current.signal;

    let totalFound = 0;
    let consecutiveDry = 0;
    let roundsThisRun = 0;

    try {
      while (!cancelRef.current && totalFound < TARGET_AVAILABLE && roundsThisRun < MAX_ROUNDS) {
        const { fresh, found } = await runOneBatch(sel, idea, signal);
        if (cancelRef.current) break;
        roundsThisRun++;
        totalFound += found;
        if (fresh === 0) {
          if (++consecutiveDry >= MAX_DRY) {
            onError('Generator keeps repeating the same names. Try adding more specifics to your description.');
            break;
          }
        } else {
          consecutiveDry = 0;
        }
      }
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) {
        const msg = e instanceof Error ? e.message : '';
        onError(msg || 'Something went wrong. Try again?');
      }
    } finally {
      setPhase('done');
    }
  };

  // ---------- public actions ----------
  const start = async (idea: string): Promise<void> => {
    if (!idea || isWorking) return;
    onError(null);
    seenRef.current = new Set();
    setAttempts([]);
    setRound(0);
    roundRef.current = 0;
    // event-handler context, not render — Date.now() is fine here
    // eslint-disable-next-line react-hooks/purity
    const now = Date.now();
    setSession({ id: `s-${now}`, startedAt: now });
    const sel = await engine.ensureSelection();
    if (!sel) {
      onError('No engine available — install a model or configure a cloud key.');
      setPhase('idle');
      return;
    }
    // engine.isWarming is now sourced from picker.engineLoading — flips on
    // automatically when the first generate() is in flight, off after.
    runUntilFilled(sel, idea);
  };

  const findMore = async (idea: string): Promise<void> => {
    if (!idea || isWorking) return;
    onError(null);
    cancelRef.current = false;
    abortRef.current = new AbortController();
    const sel = await engine.ensureSelection();
    if (!sel) {
      onError('No engine available — install a model or configure a cloud key.');
      setPhase('idle');
      return;
    }
    try {
      await runOneBatch(sel, idea, abortRef.current.signal);
    } catch (e) {
      if (!(e instanceof Error && e.name === 'AbortError')) {
        const msg = e instanceof Error ? e.message : '';
        onError(msg || 'Something went wrong. Try again?');
      }
    } finally {
      setPhase('done');
    }
  };

  const cancel = () => {
    cancelRef.current = true;
    abortRef.current?.abort();
  };

  const reset = () => {
    cancel();
    setAttempts([]);
    setPhase('idle');
    setProgress({ checked: 0, total: 0 });
    setRound(0);
    roundRef.current = 0;
    seenRef.current = new Set();
    setSession(null);
  };

  const loadSession = (s: HistorySession) => {
    cancel();
    setAttempts(s.attempts);
    seenRef.current = new Set(s.attempts.map((a) => a.domain));
    setSession({ id: s.id, startedAt: s.startedAt });
    setRound(0);
    setPhase('done');
    setProgress({ checked: 0, total: 0 });
  };

  return {
    attempts, available, phase, progress, round, isWorking, session,
    start, findMore, cancel, reset, loadSession,
  };
}

// Re-export for convenience.
export type { NameResult };
