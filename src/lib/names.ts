// Domain-name generation — produces candidate names per round, regardless of
// whether the picked engine is local or cloud. The orchestrator (`generateRound`)
// hides three pieces of complexity:
//   1. prompt construction (rotated style leans + few-shot examples)
//   2. cloud fan-out (three parallel style briefs to the Anthropic API)
//   3. tolerant JSON extraction from messy model output
//
// Public surface stays narrow: types, TARGET_AVAILABLE, keyword utilities for
// sorting, the system-prompt string adapters need at init time, and `generateRound`.

import type { DnsStatus } from './dns';
import { isCloudSelection, isLocalSelection, type Selection } from './picker';

export interface NameResult {
  domain: string;
  rationale: string;
  style?: string;
}

export type AttemptStatus = 'checking' | DnsStatus;

export interface AttemptRow extends NameResult {
  status: AttemptStatus;
}

export const TARGET_AVAILABLE = 10;

export const LOCAL_SYSTEM =
  'You are a creative domain-name generator. You output only valid JSON, with no preamble, markdown, or commentary.';

interface RoundOpts {
  tlds: string[];
  round: number;
  signal?: AbortSignal;
  /** 0 = normal. >0 means earlier rounds went dry; diverge harder each step. */
  creativityBoost?: number;
}

// =====================================================================================
// Keyword extraction — used internally to ground prompts AND externally to rank
// results by topical fit when the user sorts by relevance.
// =====================================================================================
const STOP_WORDS = new Set([
  'a',
  'an',
  'the',
  'and',
  'or',
  'but',
  'of',
  'for',
  'to',
  'in',
  'on',
  'at',
  'with',
  'from',
  'by',
  'is',
  'are',
  'be',
  'that',
  'this',
  'it',
  'as',
  'its',
  'about',
  'into',
  'than',
  'then',
  'so',
  'some',
  'any',
  'no',
  'not',
  'we',
  'you',
  'your',
  'my',
  'their',
  'our',
  'his',
  'her',
  'them',
  'they',
  'who',
  'what',
  'where',
  'when',
  'why',
  'how',
  'which',
  'while',
  'where',
  'have',
  'has',
  'had',
  'do',
  'does',
  'did',
  'will',
  'would',
  'should',
  'could',
  'can',
  'just',
  'really',
  'very',
  'such',
  'like',
  'also',
  'over',
  'under',
  'before',
  'after',
  'between',
]);

export function extractKeywords(idea: string, max = 6): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of idea.toLowerCase().split(/[^a-z0-9]+/)) {
    if (w.length < 3 || STOP_WORDS.has(w) || seen.has(w)) continue;
    seen.add(w);
    out.push(w);
    if (out.length >= max) break;
  }
  return out;
}

export function relevanceScore(domain: string, keywords: string[]): number {
  if (keywords.length === 0) return 0;
  const stem = domain.split('.')[0];
  let score = 0;
  for (const k of keywords) {
    const probe = k.slice(0, Math.min(4, k.length));
    if (stem.includes(probe)) score++;
  }
  return score;
}

// Does the rationale text reference any topic keyword?
// Probe is the same 4-char prefix used by `relevanceScore`, applied to a
// lowercased rationale. Cheap stem-overlap check; no embeddings.
export function rationaleMentionsKeyword(rationale: string, keywords: string[]): boolean {
  if (!rationale || keywords.length === 0) return false;
  const text = rationale.toLowerCase();
  for (const k of keywords) {
    const probe = k.slice(0, Math.min(4, k.length));
    if (text.includes(probe)) return true;
  }
  return false;
}

// Letters-of `keyword` appear inside `stem` in order, allowing one missing
// letter for short keywords (≤7 chars) and one extra per 4 letters beyond.
// Catches portmanteaus that elide a letter (`pdkit` for `pdf` drops the `f`)
// without flooding back single-letter coincidences (`coinclip` for `pdf`
// matches only one letter in order).
export function hasSubsequenceMatch(stem: string, keyword: string): boolean {
  if (!keyword) return false;
  const allowed = Math.max(1, Math.floor(keyword.length / 4));
  let ptr = 0;
  for (const ch of stem) {
    if (ch === keyword[ptr]) ptr++;
    if (ptr === keyword.length) return true;
  }
  return keyword.length - ptr <= allowed;
}

// Topic-relevance gate. A candidate passes if ANY of:
//   - domain stem literally contains a keyword probe (relevanceScore > 0), or
//   - keyword letters appear as a tolerant subsequence in the stem (portmanteau), or
//   - the rationale text references a keyword probe.
// With no keywords (very generic input), accept everything — no signal to filter on.
//
// This is the bar between "creative & on-topic" (e.g. brandable name with a
// rationale that ties back to the idea) and "hallucination" (e.g. coinclip.io
// for "pdf editing toolkit").
export function isRelevant(n: NameResult, keywords: string[]): boolean {
  if (keywords.length === 0) return true;
  if (relevanceScore(n.domain, keywords) > 0) return true;
  const stem = n.domain.split('.')[0].toLowerCase();
  if (keywords.some((k) => hasSubsequenceMatch(stem, k))) return true;
  return rationaleMentionsKeyword(n.rationale, keywords);
}

export function filterRelevance(names: NameResult[], idea: string): NameResult[] {
  const keywords = extractKeywords(idea);
  if (keywords.length === 0) return names;
  return names.filter((n) => isRelevant(n, keywords));
}

// =====================================================================================
// Prompt construction — rotated style leans + topic-derived few-shot examples
// keep successive rounds from producing the same names twice.
// =====================================================================================
const SUFFIX_ROTATIONS: Array<[string, string]> = [
  ['kit', 'lab'],
  ['flow', 'hub'],
  ['forge', 'works'],
  ['note', 'mark'],
  ['craft', 'space'],
  ['core', 'pad'],
];

const RATIONALE_TEMPLATES: Array<[string, string]> = [
  ['{k1}-focused toolkit', 'experimental {k2} workspace'],
  ['smooth {k1} workflow', 'central {k2} spot'],
  ['hands-on {k1} forging', '{k2} workshop vibe'],
  ['quick {k1} jotting', '{k2} as your signature'],
  ['crafted {k1} touch', '{k2} playground'],
  ['{k1} at the core', '{k2} launchpad'],
];

const STYLE_LEANS = [
  'compound real words: pair a topic keyword with a noun like kit, hub, lab, forge, bench, deck',
  'invented brandable: coin a new word built from the SOUND of a topic keyword, not literal',
  'short & punchy: 4–7 chars, may use the TLD as part of the word (e.g. word.io reads as "wordio")',
  'portmanteau: blend two topic keywords into one new word',
  'verb-led compounds: start with an action verb the topic implies (cut, fold, stack, scan, sort)',
  'tool/instrument metaphors related to the topic itself (no random nature/safari/animal angles)',
];

// Used when prior rounds keep repeating themselves. Pulls the prompt outside
// the usual lean rotation toward more oblique, sound-led, or cross-domain
// territory so the model has somewhere new to go.
const DIVERGENT_LEANS = [
  'abstract metaphor from another domain: borrow vocabulary from architecture, music, weather, geology, or cartography that captures the FEEL of the topic without using its literal words',
  "foreign-language root: a short word from Latin, Greek, Japanese, or Nordic languages whose meaning resonates with the idea (don't explain the language — just use the sound)",
  'two-syllable invented sounds: phonetically pleasing made-up words ending in vowels (-a, -o, -i, -u). No topic keyword required; the rationale carries the link to the idea',
  'unexpected verb-object combo: pair an action verb from outside the topic with a concrete noun whose juxtaposition evokes the idea',
  'alliterative pairs: two short words sharing a starting consonant cluster that gesture at the topic obliquely',
  'celestial / mythological: constellations, mythological figures, or natural phenomena whose mood matches the topic',
  'craft-tradition vocabulary: words from bookbinding, blacksmithing, ceramics, weaving, or letterpress that lend a tactile feel',
  'minimal one-word coinage: a single invented 5–8 letter word that LOOKS like it could mean something — no compounding',
];

// =====================================================================================
// Local model tiering — same prompt won't survive a 1B and a 7B model. Tiny
// models drop count + drop style leans (can't follow abstract direction);
// mid sticks with the full prompt.
// =====================================================================================
export type LocalTier = 'tiny' | 'small' | 'mid';

interface TierConfig {
  count: number;
  maxTokens: number;
  temperature: number;
  /** Tiny models can't follow rotated style leans — they drift. Pin one. */
  pinnedLeanIndex?: number;
}

export const TIER_CONFIG: Record<LocalTier, TierConfig> = {
  // ≤2B — token-budget-starved, JSON-fragile. Half the names, more headroom,
  // pinned to the most concrete style ("compound real words"), lower temp.
  tiny: { count: 6, maxTokens: 1500, temperature: 0.6, pinnedLeanIndex: 0 },
  // 3–7B — handles 10 entries reliably; rotates leans for variety.
  small: { count: 10, maxTokens: 1100, temperature: 0.75 },
  // 8B+ — current production behavior.
  mid: { count: 12, maxTokens: 900, temperature: 0.8 },
};

// Derive tier from a Selection's id. We rely on the parameter count baked
// into the model name (`llama3.2:1b`, `qwen2.5-3b`, etc.). Unknown shapes
// fall through to `small` — best-guess middle ground.
export function tierFromSelection(sel: Selection): LocalTier {
  if (sel.kind !== 'local') return 'mid';
  const id = sel.id.toLowerCase();
  const m = id.match(/(\d+(?:\.\d+)?)\s*b\b/);
  if (!m) return 'small';
  const params = parseFloat(m[1]);
  if (params <= 2) return 'tiny';
  if (params <= 8) return 'small';
  return 'mid';
}

function buildExamples(idea: string, tlds: string[], roundIdx: number): string {
  const tld1 = tlds[0] ?? 'com';
  const tld2 = tlds.find((t) => t !== tld1) ?? tld1;
  const kws = extractKeywords(idea).filter((k) => k.length >= 3 && k.length <= 9);
  const [s1, s2] = SUFFIX_ROTATIONS[roundIdx % SUFFIX_ROTATIONS.length];
  const [r1tpl, r2tpl] = RATIONALE_TEMPLATES[roundIdx % RATIONALE_TEMPLATES.length];
  if (kws.length < 2) {
    return `{"names":[
  {"domain":"trailmark.${tld1}","rationale":"focused entry point for your topic"},
  {"domain":"basenote.${tld2}","rationale":"distinct identity for the idea"}
]}`;
  }
  const k1 = kws[roundIdx % kws.length];
  const k2 = kws[(roundIdx + 1) % kws.length];
  const r1 = r1tpl.replace('{k1}', k1).replace('{k2}', k2);
  const r2 = r2tpl.replace('{k1}', k1).replace('{k2}', k2);
  return `{"names":[
  {"domain":"${k1}${s1}.${tld1}","rationale":"${r1}"},
  {"domain":"${k2}${s2}.${tld2}","rationale":"${r2}"}
]}`;
}

// Used in divergent mode. The default few-shot anchors examples to the user's
// keywords ("{keyword}{suffix}"), and small models cargo-cult that pattern —
// which is why divergent prompts kept producing the same on-topic names that
// were already in the seen set. These keyword-free brandables give the model
// nothing to copy back to the topic.
const BRANDABLE_EXAMPLE_PAIRS: Array<[string, string]> = [
  ['kintsu', 'pavora'],
  ['lumara', 'verba'],
  ['fjorde', 'kanto'],
  ['noria', 'opaline'],
  ['cindra', 'malve'],
  ['asterin', 'sereno'],
  ['velara', 'kosmin'],
  ['mirador', 'ondara'],
];

function buildBrandableExamples(tlds: string[], roundIdx: number): string {
  const tld1 = tlds[0] ?? 'com';
  const tld2 = tlds.find((t) => t !== tld1) ?? tld1;
  const [s1, s2] = BRANDABLE_EXAMPLE_PAIRS[roundIdx % BRANDABLE_EXAMPLE_PAIRS.length];
  return `{"names":[
  {"domain":"${s1}.${tld1}","rationale":"short brandable invented mark"},
  {"domain":"${s2}.${tld2}","rationale":"crisp coinage easy to say"}
]}`;
}

export function buildLocalPrompt(
  idea: string,
  exclude: string[],
  tlds: string[],
  roundIdx: number,
  tier: LocalTier = 'mid',
  creativityBoost = 0,
): string {
  const cfg = TIER_CONFIG[tier];
  // Trim the exclude list hard once we're on the *divergent* track (boost
  // >= 2 = Wild / deep dry-round escalation): a 150-name "do not repeat"
  // block bloats the prompt and dominates the model's attention. Balanced
  // (boost = 1) still benefits from the full exclude — its outputs still
  // rotate STYLE_LEANS, so it's not throwing away topic anchoring anyway.
  const excludeLimit = creativityBoost >= 2 ? 40 : 150;
  const excludeNote = exclude.length
    ? `\nAlready considered (do NOT repeat): ${exclude.slice(-excludeLimit).join(', ')}.`
    : '';
  const tldLine =
    tlds.length === 1
      ? `TLD must be .${tlds[0]}.`
      : `TLD must be one of: ${tlds.map((t) => `.${t}`).join(', ')}.`;
  const kws = extractKeywords(idea);
  // Three-tier kwLine: Safe insists on relation; Balanced asks for a mix;
  // Wild drops the verbatim requirement entirely. Without the explicit
  // "about half should include a topic word verbatim" wording at Balanced,
  // models default-anchored to the divergent track and Balanced output
  // became indistinguishable from Wild.
  const kwLine = kws.length
    ? creativityBoost >= 2
      ? `Topic words for context only: ${kws.join(', ')}. Names this round should NOT contain these words verbatim — instead let the rationale carry the link to the idea.`
      : creativityBoost === 1
        ? `Topic words: ${kws.join(', ')}. About half the names should include or directly derive from one of these words; the other half should evoke the idea without using the words verbatim. Aim for a deliberate mix, not all one or all the other.`
        : `Topic words: ${kws.join(', ')}. Most names should clearly relate to one — either by including it as a substring, deriving from it, or evoking the same concept. A few brandable outliers are fine if they fit the idea well.`
    : '';
  // DIVERGENT_LEANS only kicks in at boost >= 2 (Wild / deep escalation).
  // Balanced (boost = 1) rotates STYLE_LEANS exactly like Safe — the
  // difference at Balanced is in kwLine + temperature, not lean pool.
  // Tiny models stay pinned regardless (they can't follow abstract leans).
  const useDivergent = creativityBoost >= 2 && cfg.pinnedLeanIndex === undefined;
  const lean = useDivergent
    ? DIVERGENT_LEANS[(roundIdx + creativityBoost) % DIVERGENT_LEANS.length]
    : STYLE_LEANS[cfg.pinnedLeanIndex ?? roundIdx % STYLE_LEANS.length];
  const divergeNote =
    creativityBoost >= 2
      ? `\nPrior rounds repeated themselves — take a sharply different angle this time. Drop the obvious word pairs and let the names feel a little weird.`
      : '';
  return `Generate ${cfg.count} domain names for: "${idea}".

${kwLine}
${tldLine}
This round, lean toward: ${lean}.${divergeNote}
Each name: 4-14 lowercase letters before the TLD. No hyphens, no digits.
For each name, the rationale must be a 4–8 word phrase that explains how THAT specific name fits THIS specific idea — not a generic "X angle, descriptive" template.${excludeNote}

Respond with ONE JSON object only, no markdown, no commentary, no extra text. Same shape — produce ${cfg.count} entries grounded in the idea above:
${
  // Brandable few-shot only at boost >= 2 (Wild). At Balanced (boost = 1)
  // the keyword-anchored few-shot keeps about half the names topic-bound,
  // matching the kwLine instruction.
  creativityBoost >= 2 && cfg.pinnedLeanIndex === undefined
    ? buildBrandableExamples(tlds, roundIdx + creativityBoost)
    : buildExamples(idea, tlds, roundIdx + creativityBoost)
}`;
}

// =====================================================================================
// Cloud — Anthropic API. Three parallel style briefs widen the diversity per round.
// =====================================================================================
export interface StyleBrief {
  key: string;
  brief: string;
}

export const STYLE_BRIEFS: StyleBrief[] = [
  {
    key: 'literal',
    brief:
      'Literal & descriptive — say what the product does. Compound real-word combos. Lean .com, .co, .app, .me. Examples: notion.so, calendly.com, plausible.io.',
  },
  {
    key: 'brandable',
    brief:
      'Brandable & invented — coined neologisms, portmanteaus, evocative made-up words. Sound-led; pleasing to say. Lean .com, .ai, .io. Examples: figma.com, kinto.so, zapier.com.',
  },
  {
    key: 'punchy',
    brief:
      'Short & punchy / alt-TLD — 4-7 chars before TLD or creative alt-TLD use (.io .ai .so .fyi .studio .club). Memorable, sometimes domain-hack style. Examples: dub.co, cron.so, kit.co.',
  },
];

// Wild tone (boost >= 2) drops the `literal` brief from the parallel-3 cloud
// mix. The literal brief is designed to stitch the topic word verbatim into the
// name — exactly what Wild is asking to avoid. The remaining briefs absorb the
// share (one will run twice with rotated few-shot/lean).
export function briefsForBoost(boost: number): StyleBrief[] {
  if (boost >= 2) return STYLE_BRIEFS.filter((b) => b.key !== 'literal');
  return STYLE_BRIEFS;
}

export function buildCloudPrompt(
  idea: string,
  briefDef: StyleBrief,
  exclude: string[],
  tlds: string[],
  roundIdx: number,
  creativityBoost = 0,
  briefIndex = 0,
): string {
  const excludeLimit = creativityBoost >= 2 ? 40 : 150;
  const excludeNote = exclude.length
    ? `\n- Skip these (already considered): ${exclude.slice(-excludeLimit).join(', ')}`
    : '';
  const tldLine =
    tlds.length === 1
      ? `Use ONLY this TLD: .${tlds[0]}.`
      : `Use ONLY these TLDs: ${tlds.map((t) => `.${t}`).join(', ')}.`;
  const kws = extractKeywords(idea);
  // Same three-tier shape as buildLocalPrompt: Safe (boost 0) anchors to
  // keywords, Balanced (boost 1) asks for a deliberate mix, Wild (boost >= 2)
  // drops the verbatim requirement.
  const kwLine = kws.length
    ? creativityBoost >= 2
      ? `- Topic words for context only: ${kws.join(', ')}. Avoid using them verbatim in the name — let the rationale carry the link to the idea.`
      : creativityBoost === 1
        ? `- Topic words: ${kws.join(', ')}. About half the names should include or directly derive from one of these; the other half should evoke the idea without using the words verbatim. Aim for a deliberate mix, not all one or all the other.`
        : `- Key concepts to draw from: ${kws.join(', ')}. At least half should include or evoke one.`
    : '';
  // Divergent lean only layers in at Wild (boost >= 2). Per-brief offset
  // (stride 3 across 8 leans) makes the parallel cloud calls pull from
  // different moods — without it, all briefs in one round shared a single
  // lean and outputs clustered ("five celestial names this round").
  const divergent =
    creativityBoost >= 2
      ? DIVERGENT_LEANS[(roundIdx + creativityBoost + briefIndex * 3) % DIVERGENT_LEANS.length]
      : null;
  const divergeBlock = divergent
    ? `\n\nPrior rounds repeated themselves. Layer this divergence on top of the brief: ${divergent}. Drop the obvious word pairs and produce names that feel meaningfully different from typical SaaS naming.`
    : '';
  // At Wild, the model tends to staple the topic word onto rationales for
  // names that don't actually evoke the idea ("moon-shaped imprint, vector
  // creation"). Explicit anti-staple rule forces it to pick names whose
  // link to the idea it can honestly defend in 4-8 words.
  const rationaleRule =
    creativityBoost >= 2
      ? `\n- The rationale must explain HOW this specific name evokes the idea in 4–8 words. Do NOT staple the topic word onto a rationale that doesn't earn the link — if you can't honestly justify the connection, pick a different name.`
      : '';
  return `You generate domain names for a business or product.

The idea: "${idea}"

Brief for THIS batch: ${briefDef.brief}${divergeBlock}

Universal rules:
- Generate exactly 16 names that fit the brief above
- ${tldLine}
${kwLine ? `${kwLine}\n` : ''}- 4–14 characters before the TLD
- No hyphens, no numbers (unless genuinely creative)
- Easy to spell
- Avoid "Get-X", "X-ify", "X-ly", "Try-X" patterns
- All lowercase${rationaleRule}${excludeNote}

Respond with ONLY valid JSON, no markdown fences, no preamble. Use the same shape:
${
  creativityBoost >= 2
    ? buildBrandableExamples(tlds, roundIdx + creativityBoost + briefIndex)
    : buildExamples(idea, tlds, roundIdx + creativityBoost)
}`;
}

async function cloudCallOneBrief(
  idea: string,
  briefDef: StyleBrief,
  exclude: string[],
  tlds: string[],
  roundIdx: number,
  providerModel: import('@ai-sdk/provider').LanguageModelV4,
  creativityBoost: number,
  briefIndex: number,
  signal?: AbortSignal,
): Promise<NameResult[]> {
  const prompt = buildCloudPrompt(
    idea,
    briefDef,
    exclude,
    tlds,
    roundIdx,
    creativityBoost,
    briefIndex,
  );
  const { generateText } = await import('ai');
  const result = await generateText({
    model: providerModel,
    prompt,
    maxOutputTokens: 1200,
    ...(signal !== undefined && { abortSignal: signal }),
  });
  return parseNamesJson(result.text).map((n) => ({ ...n, style: briefDef.key }));
}

async function cloudGenerateRound(
  providerModel: import('@ai-sdk/provider').LanguageModelV4,
  idea: string,
  exclude: string[],
  opts: RoundOpts,
): Promise<NameResult[]> {
  const boost = opts.creativityBoost ?? 0;
  // One failed brief still leaves names from the others. If every brief
  // failed (an expired key, no credit, a CORS refusal), the round has no
  // names because the model failed, not because none were free: say so.
  const failures: unknown[] = [];
  const results = await Promise.all(
    briefsForBoost(boost).map((b, i) =>
      cloudCallOneBrief(
        idea,
        b,
        exclude,
        opts.tlds,
        opts.round,
        providerModel,
        boost,
        i,
        opts.signal,
      ).catch((e) => {
        if (e instanceof Error && e.name === 'AbortError') throw e;
        failures.push(e);
        return [];
      }),
    ),
  );
  if (results.length > 0 && failures.length === results.length) throw failures[0];
  const seen = new Set<string>();
  const pool: NameResult[] = [];
  for (const list of results) {
    for (const n of list) {
      if (!seen.has(n.domain)) {
        seen.add(n.domain);
        pool.push(n);
      }
    }
  }
  return pool;
}

// =====================================================================================
// Local — pass the user prompt to the picked engine, parse JSON out of the response.
// =====================================================================================
async function localGenerateRound(
  sel: Selection,
  idea: string,
  exclude: string[],
  opts: RoundOpts,
): Promise<NameResult[]> {
  if (sel.kind !== 'local') throw new Error('localGenerateRound: not a local selection');
  const tier = tierFromSelection(sel);
  const cfg = TIER_CONFIG[tier];
  const boost = opts.creativityBoost ?? 0;
  const prompt = buildLocalPrompt(idea, exclude, opts.tlds, opts.round, tier, boost);
  // Temperature ramp: +0.05 per dry round, capped at +0.15 so the Wild tone
  // (boost floor 2) lands above the Balanced ceiling. Past +0.15 small models
  // start producing tokens that don't parse and spend a lot of decode budget
  // doing it.
  const tempBump = Math.min(boost * 0.05, 0.15);
  // Cap output length on the divergent track (boost >= 2). Less rambling =
  // faster failure when the round is going to be dry anyway. Balanced still
  // gets the full token budget — its prompt is closer to Safe than to Wild.
  const maxTokens = boost >= 2 ? Math.min(cfg.maxTokens, 700) : cfg.maxTokens;
  const genOpts: { signal?: AbortSignal; maxTokens?: number; temperature?: number } = {
    maxTokens,
    temperature: Math.min(cfg.temperature + tempBump, 1),
  };
  if (opts.signal !== undefined) genOpts.signal = opts.signal;
  const text = await sel.engine.generate(prompt, genOpts);
  return parseNamesJson(text);
}

// =====================================================================================
// Top-level dispatch.
// =====================================================================================
export async function generateRoundRaw(
  sel: Selection,
  idea: string,
  exclude: string[],
  opts: RoundOpts,
): Promise<NameResult[]> {
  if (isLocalSelection(sel)) return localGenerateRound(sel, idea, exclude, opts);
  if (isCloudSelection(sel)) return cloudGenerateRound(sel.providerModel, idea, exclude, opts);
  return [];
}

// Topic-relevance gate. Tiny models hallucinate off-topic candidates
// (e.g. coinclip.io for "pdf editing toolkit"); the gate is cheap and pushes
// that pain off the generator.
//
// Bypassed only on the divergent track (boost >= 2 = Wild): those prompts
// intentionally pull names from outside the topic vocabulary (celestial,
// foreign roots, oblique metaphors) and would otherwise be gutted by a
// stem-overlap check tuned for literal naming. Balanced (boost = 1) still
// runs the gate — its kwLine explicitly asks for a mix that includes
// keyword-derived names, so off-topic outputs there are bugs, not features.
export function applyTopicGate(
  raw: NameResult[],
  idea: string,
  creativityBoost: number,
): NameResult[] {
  const filtered = creativityBoost >= 2 ? raw : filterRelevance(raw, idea);
  if (import.meta.env?.DEV && filtered.length < raw.length) {
    const dropped = raw.filter((n) => !filtered.includes(n)).map((n) => n.domain);
    console.info('[domain-finder] dropped off-topic:', dropped);
  }
  return filtered;
}

export async function generateRound(
  sel: Selection,
  idea: string,
  exclude: string[],
  opts: RoundOpts,
): Promise<NameResult[]> {
  const raw = await generateRoundRaw(sel, idea, exclude, opts);
  return applyTopicGate(raw, idea, opts.creativityBoost ?? 0);
}

// =====================================================================================
// Tolerant JSON parser — three escalating strategies because models routinely
// emit malformed output (duplicate keys, unbalanced braces, plain lists).
// =====================================================================================
const PLACEHOLDER_STEMS = new Set([
  'example',
  'examples',
  'mybrand',
  'yourbrand',
  'yourname',
  'mydomain',
  'yourdomain',
  'brand',
  'name',
  'test',
  'sample',
  'foo',
  'bar',
  'baz',
  'demo',
  'placeholder',
  'domain',
  'mysite',
  'yoursite',
  'site',
  'thedomain',
  'quietleaf',
  'thrivekit',
  'trailmark',
  'forktree',
  'basenote',
  // Brandable few-shot stems used in divergent prompts. Tiny models copy them
  // verbatim from the example block — drop those before they reach the user.
  'kintsu',
  'pavora',
  'lumara',
  'verba',
  'fjorde',
  'kanto',
  'noria',
  'opaline',
  'cindra',
  'malve',
  'asterin',
  'sereno',
  'velara',
  'kosmin',
  'mirador',
  'ondara',
]);

// Rationales we use in few-shot examples — if the model copies one verbatim,
// the name pairs it with is a copy too (or a near-copy with a fresh stem).
// Drop those rows: the rationale is meaningless to the user.
const PLACEHOLDER_RATIONALES = new Set([
  'short brandable invented mark',
  'crisp coinage easy to say',
  'focused entry point for your topic',
  'distinct identity for the idea',
]);

type RawName = { domain?: string; rationale?: string };

// Brace-balanced scanner that handles multiple stacked JSON blocks. String-aware
// so braces inside string values don't unbalance the count.
function extractJsonBlocks(s: string): unknown[] {
  const blocks: unknown[] = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escapeNext = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    if (inString) {
      if (c === '\\') escapeNext = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') {
      inString = true;
      continue;
    }
    if (c === '{' || c === '[') {
      if (depth === 0) start = i;
      depth++;
    } else if (c === '}' || c === ']') {
      if (depth > 0) {
        depth--;
        if (depth === 0 && start >= 0) {
          try {
            blocks.push(JSON.parse(s.slice(start, i + 1)));
          } catch {
            /* skip */
          }
          start = -1;
        }
      }
    }
  }
  return blocks;
}

// Models invent two common envelope shapes that bypass the strict
// `{"domain": "…"}` shape we ask for:
//
//   A) `{"name": {"domain": "…", "rationale": "…"}}`  — Qwen's favorite when
//      asked for an object-of-arrays vs. array-of-objects
//   B) `{"name": "foo.com", "rationale": "…"}`        — Qwen aliases the
//      domain field as `name`
//
// Walk one level of envelopes; alias `name`/`url`/`hostname` → `domain` when
// they look like a domain. The downstream regex still validates shape.
function looksLikeDomain(s: unknown): s is string {
  return typeof s === 'string' && /\.[a-z]{2,}/i.test(s);
}

function unwrapName(item: unknown): RawName | null {
  if (!item || typeof item !== 'object') return null;
  const obj = item as Record<string, unknown>;
  if (typeof obj.domain === 'string') return obj as RawName;

  // Pattern B: aliased domain field
  for (const key of ['name', 'url', 'hostname'] as const) {
    if (looksLikeDomain(obj[key])) {
      return {
        domain: obj[key] as string,
        rationale: typeof obj.rationale === 'string' ? obj.rationale : undefined,
      };
    }
  }

  // Pattern A: descend into single-key wrappers
  for (const v of Object.values(obj)) {
    if (v && typeof v === 'object' && typeof (v as Record<string, unknown>).domain === 'string') {
      return v as RawName;
    }
  }
  return null;
}

function pushIfName(out: RawName[], item: unknown): void {
  const n = unwrapName(item);
  if (n) out.push(n);
}

function flattenBlocks(blocks: unknown[]): RawName[] {
  const out: RawName[] = [];
  for (const b of blocks) {
    if (Array.isArray(b)) {
      for (const item of b) pushIfName(out, item);
    } else if (b && typeof b === 'object') {
      const obj = b as { names?: unknown; domain?: unknown };
      if (Array.isArray(obj.names)) {
        for (const item of obj.names) pushIfName(out, item);
      } else if (typeof obj.domain === 'string') {
        out.push(b as RawName);
      }
    }
  }
  return out;
}

// Regex extraction for malformed JSON (duplicate keys, missing brackets,
// truncated arrays). Also matches `name|url|hostname` aliases since tiny
// models routinely emit `"name": "foo.com"` instead of `"domain": "foo.com"`.
// We require the captured value to contain a dot — keeps a stray
// `"name": "Alice"` from sneaking in.
function regexExtractPairs(s: string): RawName[] {
  const out: RawName[] = [];
  const re =
    /"(?:domain|name|url|hostname)"\s*:\s*"([^"]+\.[^"]+)"\s*(?:,\s*"rationale"\s*:\s*"([^"]*)")?/gi;
  const seen = new Set<string>();
  for (const m of s.matchAll(re)) {
    const domain = m[1];
    if (seen.has(domain)) continue;
    seen.add(domain);
    out.push({ domain, rationale: m[2] });
  }
  return out;
}

// Plain-text fallback for newline-separated domain lists.
function plainListExtract(s: string): RawName[] {
  const out: RawName[] = [];
  const re = /(?:^|\s)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.[a-z]{2,}(?:\.[a-z]{2,})?)\b/gi;
  for (const m of s.matchAll(re)) out.push({ domain: m[1] });
  return out;
}

function shapeFilter(raw: RawName[]): NameResult[] {
  const seen = new Set<string>();
  return raw
    .map((n) => ({
      domain: String(n.domain ?? '')
        .toLowerCase()
        .trim()
        .replace(/^https?:\/\//, '')
        .replace(/\/+$/, ''),
      rationale: n.rationale ?? '',
    }))
    .filter((n) => {
      if (!n.domain || seen.has(n.domain)) return false;
      seen.add(n.domain);
      return true;
    })
    .filter((n) => /^[a-z]([a-z0-9]*[a-z0-9])?(\.[a-z]{2,})+$/.test(n.domain))
    .filter((n) => {
      const stem = n.domain.split('.')[0];
      return stem.length >= 4 && stem.length <= 14;
    })
    .filter((n) => !PLACEHOLDER_STEMS.has(n.domain.split('.')[0]))
    .filter((n) => !PLACEHOLDER_RATIONALES.has(n.rationale.trim().toLowerCase()));
}

export function parseNamesJson(text: string): NameResult[] {
  const clean = String(text || '')
    .replace(/```json|```/gi, '')
    .trim();

  // Three escalating strategies; we run all and keep whichever produced the
  // most names after shape-filtering. Earlier we'd stop at strategy 1 even
  // when its parse yielded only the placeholder example (e.g. duplicate
  // `"names":[…]` keys where JSON.parse keeps the *last* — usually the
  // few-shot leaked back in the response).
  const candidates: NameResult[][] = [
    shapeFilter(flattenBlocks(extractJsonBlocks(clean))),
    shapeFilter(regexExtractPairs(clean)),
    shapeFilter(plainListExtract(clean)),
  ];
  const out = candidates.reduce(
    (best, cur) => (cur.length > best.length ? cur : best),
    [] as NameResult[],
  );
  return out;
}
