// Cloud-style prompt for evals. The production cloud path fans out 3 style
// briefs in parallel; for eval simplicity we run only the `literal` brief
// (others can be added as separate prompt files when we want per-style scores).

import { buildCloudPrompt, STYLE_BRIEFS } from '../../src/lib/names';

interface Vars {
  idea: string;
  tlds?: string[];
  round?: number;
  brief?: 'literal' | 'brandable' | 'punchy';
}

const DEFAULT_TLDS = ['com', 'io', 'ai', 'co', 'app', 'dev', 'xyz'];

export default function ({ vars }: { vars: Vars }): string {
  const tlds = vars.tlds ?? DEFAULT_TLDS;
  const round = vars.round ?? 0;
  const briefKey = vars.brief ?? 'literal';
  const brief = STYLE_BRIEFS.find((b) => b.key === briefKey) ?? STYLE_BRIEFS[0];
  return buildCloudPrompt(vars.idea, brief, [], tlds, round);
}
