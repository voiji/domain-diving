// biome-ignore-all lint/suspicious/noConsole: this file exists to log to the console.

// Console log of how local-first-ai routes on this device. It runs in
// production on purpose: the live site is an example of the library, and the
// console is where a developer sees why a model was chosen. Every line starts
// with TAG, so the console filter can isolate them.

import type {
  AvailabilitySnapshot,
  Control,
  ControlCandidate,
  ControlCurrent,
} from 'local-first-ai';

const TAG = '[local-first-ai]';

export interface ProbeNotes {
  /** Why the app turned transformers.js off on this browser, if it did. */
  readonly transformersJsBlocked?: string;
  readonly cloudKey: boolean;
}

function yesNo(v: boolean | undefined): string {
  return v ? 'yes' : 'no';
}

/** Logs the probe once, then each routing change. Returns the unsubscribers. */
export function logRouting(
  availability: AvailabilitySnapshot,
  control: Control,
  notes: ProbeNotes,
): Array<() => void> {
  const cached = [...availability.cachedModels];
  const transformers = notes.transformersJsBlocked
    ? `off (${notes.transformersJsBlocked})`
    : yesNo(availability.transformersJs);
  console.info(
    `${TAG} probe: Gemini Nano ${availability.promptApi ? 'available' : 'not available'}` +
      ` · WebGPU ${yesNo(availability.device.hasGPU)}` +
      ` · transformers.js ${transformers}` +
      ` · cloud key ${notes.cloudKey ? 'yes' : 'no'}` +
      ` · downloaded: ${cached.length ? cached.join(', ') : 'none'}`,
  );

  // Signals can fire with an unchanged value. Log only real changes.
  let lastRanking = '';
  let lastServing = '';
  let lastQuarter = -1;

  const logRanking = (cs: readonly ControlCandidate[]): void => {
    const ranking = cs
      .map((c, i) => `${i + 1}. ${c.available ? '✓' : '✗'} ${c.id} (${c.score.toFixed(2)})`)
      .join('\n');
    if (ranking === lastRanking) return;
    lastRanking = ranking;
    console.info(`${TAG} ranking (✓ can answer now, score in brackets):\n${ranking}`);
  };

  const logServing = (cur: ControlCurrent): void => {
    const serving = `${cur.id} (${cur.local ? 'local' : 'cloud'})${cur.degraded ? ', not ready yet' : ''}`;
    if (serving === lastServing) return;
    lastServing = serving;
    console.info(`${TAG} serving: ${serving}`);
  };

  // subscribe() reports changes only, so log the first values here.
  logRanking(control.candidates.get());
  logServing(control.current.get());

  return [
    control.candidates.subscribe(logRanking),
    control.current.subscribe(logServing),
    control.status.subscribe((s) => {
      if (s === 'preparing')
        console.info(`${TAG} downloading a better local model in the background`);
    }),
    control.progress.subscribe((p) => {
      if (p === null) {
        lastQuarter = -1;
        return;
      }
      const quarter = Math.floor(p * 4);
      if (quarter === lastQuarter) return;
      lastQuarter = quarter;
      console.info(`${TAG} download ${quarter * 25}%`);
    }),
    control.on('upgrade', ({ from, to }) => console.info(`${TAG} upgrade: ${from} → ${to}`)),
    control.on('attempt', ({ id, ok, error }) =>
      ok
        ? console.info(`${TAG} answered by ${id}`)
        : console.info(
            `${TAG} ${id} failed (${error instanceof Error ? error.message : 'unknown error'}), trying the next model`,
          ),
    ),
  ];
}
