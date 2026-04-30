// Promptfoo prompt function — feeds the *real* `buildLocalPrompt` from
// lib/names so evals exercise the same string the browser sends to a local
// engine. Promptfoo invokes default-export with `{ vars }`; vars come from
// the dataset (idea, optional tlds, round).

import { buildLocalPrompt } from '../../src/lib/names';

interface Vars {
  idea: string;
  tlds?: string[];
  round?: number;
  count?: number;
}

const DEFAULT_TLDS = ['com', 'io', 'ai', 'co', 'app', 'dev', 'xyz'];

export default function ({ vars }: { vars: Vars }): string {
  const tlds = vars.tlds ?? DEFAULT_TLDS;
  const round = vars.round ?? 0;
  const count = vars.count ?? 12;
  return buildLocalPrompt(vars.idea, [], count, tlds, round);
}
