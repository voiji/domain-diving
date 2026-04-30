// Custom promptfoo assertion that scores raw model output along three axes:
//
//   relevance — % of parsed names that pass the topic-relevance gate
//   validity  — # of well-formed names found (after parseNamesJson filters)
//   uniqueness — % of unique domains in the parsed set
//
// Returns a composite pass/fail with a numeric score for sorting/regression.
// Promptfoo invokes default-export with `(output, context)`; context.vars
// holds the dataset row including `idea` + `bucket`.

import { extractKeywords, filterRelevance, parseNamesJson } from '../../src/lib/names';

interface AssertContext {
  vars: { idea: string; bucket?: 'good' | 'borderline' | 'bad' };
  // promptfoo passes the *rendered* prompt string here, not the prompt
  // object. We sniff tier from the "Generate N domain names…" line below.
  prompt?: string;
}

interface GradingResult {
  pass: boolean;
  score: number;
  reason: string;
  componentResults?: Array<{ pass: boolean; score: number; reason: string }>;
}

type Tier = 'tiny' | 'small' | 'mid';
type Bucket = 'good' | 'borderline' | 'bad';

// Detect tier from the rendered prompt's "Generate N domain names…" header.
// N is set by TIER_CONFIG in src/lib/names.ts (tiny=6, small=10, mid=12).
function tierFromRenderedPrompt(text: string | undefined): Tier {
  const m = (text ?? '').match(/^Generate (\d+) domain names/);
  if (!m) return 'small';
  const n = Number.parseInt(m[1], 10);
  if (n <= 6) return 'tiny';
  if (n <= 10) return 'small';
  return 'mid';
}

// Validity floors are tier-aware: tiny models structurally produce fewer
// names per round (1B Llama tops out at 3-4 even asked for 6); we still
// accept those if they're on-topic. Production loop runs multiple rounds.
const MIN_VALID_NAMES: Record<Tier, Record<Bucket, number>> = {
  tiny: { good: 3, borderline: 2, bad: 0 },
  small: { good: 6, borderline: 4, bad: 0 },
  mid: { good: 8, borderline: 5, bad: 0 },
};

// Relevance floors are bucket-only — same bar across tiers; if a tiny model
// hallucinates, we don't grade it on a curve. `bad` inputs have empty
// keywords, so the gate is a no-op there.
const RELEVANCE_FLOOR: Record<Bucket, number> = {
  good: 0.6,
  borderline: 0.4,
  bad: 0.0,
};

export default function grade(output: string, context: AssertContext): GradingResult {
  const idea = context.vars.idea;
  const bucket = (context.vars.bucket ?? 'good') as Bucket;
  const tier = tierFromRenderedPrompt(context.prompt);

  const parsed = parseNamesJson(output);
  const kept = filterRelevance(parsed, idea);

  const validity = parsed.length;
  const relevance = parsed.length > 0 ? kept.length / parsed.length : 0;
  const uniqueDomains = new Set(parsed.map((n) => n.domain)).size;
  const uniqueness = parsed.length > 0 ? uniqueDomains / parsed.length : 1;

  const relevanceFloor = RELEVANCE_FLOOR[bucket];
  const validityFloor = MIN_VALID_NAMES[tier][bucket];

  const passes = {
    validity: validity >= validityFloor,
    relevance: relevance >= relevanceFloor,
    uniqueness: uniqueness >= 0.9,
  };

  const allPass = Object.values(passes).every(Boolean);
  // Composite score weighted toward relevance — that's the failure mode we
  // care most about. Validity and uniqueness round it out.
  const score = relevance * 0.6 + Math.min(validity / 10, 1) * 0.25 + uniqueness * 0.15;

  const keywords = extractKeywords(idea);
  const dropped = parsed.filter((n) => !kept.includes(n)).map((n) => n.domain);

  const reason = [
    `tier=${tier}`,
    `bucket=${bucket}`,
    `valid=${validity} (need ≥${validityFloor})`,
    `relevant=${(relevance * 100).toFixed(0)}% (need ≥${(relevanceFloor * 100).toFixed(0)}%)`,
    `unique=${(uniqueness * 100).toFixed(0)}%`,
    keywords.length ? `kw=[${keywords.join(',')}]` : 'no-keywords',
    dropped.length ? `dropped=[${dropped.slice(0, 5).join(',')}]` : 'all-on-topic',
  ].join(' · ');

  return {
    pass: allPass,
    score: Number(score.toFixed(3)),
    reason,
    componentResults: [
      {
        pass: passes.validity,
        score: Math.min(validity / 10, 1),
        reason: `validity: ${validity} parsed names`,
      },
      {
        pass: passes.relevance,
        score: relevance,
        reason: `relevance: ${kept.length}/${parsed.length} on-topic`,
      },
      {
        pass: passes.uniqueness,
        score: uniqueness,
        reason: `uniqueness: ${uniqueDomains}/${parsed.length} unique`,
      },
    ],
  };
}
