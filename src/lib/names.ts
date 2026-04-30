// Domain-name generation — produces candidate names per round, regardless of
// whether the picked engine is local or cloud. The orchestrator (`generateRound`)
// hides three pieces of complexity:
//   1. prompt construction (rotated style leans + few-shot examples)
//   2. cloud fan-out (three parallel style briefs to the Anthropic API)
//   3. tolerant JSON extraction from messy model output
//
// Public surface stays narrow: types, TARGET_AVAILABLE, keyword utilities for
// sorting, the system-prompt string adapters need at init time, and `generateRound`.

import { isCloudSelection, isLocalSelection, type Selection } from 'llm-pick';
import type { DnsStatus } from './dns';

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

// Topic-relevance gate. A candidate passes if EITHER the domain stem OR the
// rationale references a topic keyword. With no keywords (very generic input),
// we accept everything — no signal to filter on.
//
// This is the bar between "creative & on-topic" (e.g. brandable name with a
// rationale that ties back to the idea) and "hallucination" (e.g. coinclip.io
// for "pdf editing toolkit").
export function isRelevant(n: NameResult, keywords: string[]): boolean {
  if (keywords.length === 0) return true;
  if (relevanceScore(n.domain, keywords) > 0) return true;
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

export function buildLocalPrompt(
  idea: string,
  exclude: string[],
  count: number,
  tlds: string[],
  roundIdx: number,
): string {
  const excludeNote = exclude.length
    ? `\nAlready considered (do NOT repeat): ${exclude.slice(-150).join(', ')}.`
    : '';
  const tldLine =
    tlds.length === 1
      ? `TLD must be .${tlds[0]}.`
      : `TLD must be one of: ${tlds.map((t) => `.${t}`).join(', ')}.`;
  const kws = extractKeywords(idea);
  const kwLine = kws.length
    ? `Topic words: ${kws.join(', ')}. Most names should clearly relate to one — either by including it as a substring, deriving from it, or evoking the same concept. A few brandable outliers are fine if they fit the idea well.`
    : '';
  const lean = STYLE_LEANS[roundIdx % STYLE_LEANS.length];
  return `Generate ${count} domain names for: "${idea}".

${kwLine}
${tldLine}
This round, lean toward: ${lean}.
Each name: 4-14 lowercase letters before the TLD. No hyphens, no digits.
For each name, the rationale must be a 4–8 word phrase that explains how THAT specific name fits THIS specific idea — not a generic "X angle, descriptive" template.${excludeNote}

Respond with ONE JSON object only, no markdown, no commentary, no extra text. Same shape — produce ${count} entries grounded in the idea above:
${buildExamples(idea, tlds, roundIdx)}`;
}

// =====================================================================================
// Cloud — Anthropic API. Three parallel style briefs widen the diversity per round.
// =====================================================================================
interface StyleBrief {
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

export function buildCloudPrompt(
  idea: string,
  briefDef: StyleBrief,
  exclude: string[],
  tlds: string[],
  roundIdx: number,
): string {
  const excludeNote = exclude.length
    ? `\n- Skip these (already considered): ${exclude.slice(-150).join(', ')}`
    : '';
  const tldLine =
    tlds.length === 1
      ? `Use ONLY this TLD: .${tlds[0]}.`
      : `Use ONLY these TLDs: ${tlds.map((t) => `.${t}`).join(', ')}.`;
  const kws = extractKeywords(idea);
  const kwLine = kws.length
    ? `- Key concepts to draw from: ${kws.join(', ')}. At least half should include or evoke one.`
    : '';
  return `You generate domain names for a business or product.

The idea: "${idea}"

Brief for THIS batch: ${briefDef.brief}

Universal rules:
- Generate exactly 16 names that fit the brief above
- ${tldLine}
${kwLine ? `${kwLine}\n` : ''}- 4–14 characters before the TLD
- No hyphens, no numbers (unless genuinely creative)
- Easy to spell
- Avoid "Get-X", "X-ify", "X-ly", "Try-X" patterns
- All lowercase${excludeNote}

Respond with ONLY valid JSON, no markdown fences, no preamble. Use the same shape:
${buildExamples(idea, tlds, roundIdx)}`;
}

async function cloudCallOneBrief(
  idea: string,
  briefDef: StyleBrief,
  exclude: string[],
  tlds: string[],
  roundIdx: number,
  model: string,
  signal?: AbortSignal,
): Promise<NameResult[]> {
  const prompt = buildCloudPrompt(idea, briefDef, exclude, tlds, roundIdx);
  const response = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: 1200,
      messages: [{ role: 'user', content: prompt }],
    }),
    signal,
  });
  if (!response.ok) throw new Error(`Generation failed (${response.status})`);
  const data: { content: Array<{ type: string; text?: string }> } = await response.json();
  const text = data.content
    .filter((b) => b.type === 'text')
    .map((b) => b.text ?? '')
    .join('');
  return parseNamesJson(text).map((n) => ({ ...n, style: briefDef.key }));
}

async function cloudGenerateRound(
  model: string,
  idea: string,
  exclude: string[],
  opts: RoundOpts,
): Promise<NameResult[]> {
  const results = await Promise.all(
    STYLE_BRIEFS.map((b) =>
      cloudCallOneBrief(idea, b, exclude, opts.tlds, opts.round, model, opts.signal).catch((e) => {
        if (e instanceof Error && e.name === 'AbortError') throw e;
        return [];
      }),
    ),
  );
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
  const prompt = buildLocalPrompt(idea, exclude, 12, opts.tlds, opts.round);
  const genOpts: { signal?: AbortSignal; maxTokens?: number; temperature?: number } = {
    maxTokens: 900,
    temperature: 0.8,
  };
  if (opts.signal !== undefined) genOpts.signal = opts.signal;
  const text = await sel.engine.generate(prompt, genOpts);
  return parseNamesJson(text);
}

// =====================================================================================
// Top-level dispatch.
// =====================================================================================
export async function generateRound(
  sel: Selection,
  idea: string,
  exclude: string[],
  opts: RoundOpts,
): Promise<NameResult[]> {
  let raw: NameResult[] = [];
  if (isLocalSelection(sel)) raw = await localGenerateRound(sel, idea, exclude, opts);
  else if (isCloudSelection(sel)) raw = await cloudGenerateRound(sel.model, idea, exclude, opts);
  else return [];

  // Topic-relevance gate. Tiny models hallucinate off-topic candidates
  // (e.g. coinclip.io for "pdf editing toolkit"); the gate is cheap and
  // pushes that pain off the generator.
  const filtered = filterRelevance(raw, idea);
  if (import.meta.env?.DEV && filtered.length < raw.length) {
    const dropped = raw.filter((n) => !filtered.includes(n)).map((n) => n.domain);
    console.info('[domain-finder] dropped off-topic:', dropped);
  }
  return filtered;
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

function flattenBlocks(blocks: unknown[]): RawName[] {
  const out: RawName[] = [];
  for (const b of blocks) {
    if (Array.isArray(b)) {
      for (const item of b) if (item && typeof item === 'object') out.push(item as RawName);
    } else if (b && typeof b === 'object') {
      const obj = b as { names?: unknown; domain?: unknown };
      if (Array.isArray(obj.names)) {
        for (const item of obj.names)
          if (item && typeof item === 'object') out.push(item as RawName);
      } else if (typeof obj.domain === 'string') {
        out.push(b as RawName);
      }
    }
  }
  return out;
}

// Regex extraction for malformed JSON (duplicate keys, missing brackets).
function regexExtractPairs(s: string): RawName[] {
  const out: RawName[] = [];
  const re = /"domain"\s*:\s*"([^"]+)"\s*(?:,\s*"rationale"\s*:\s*"([^"]+)")?/gi;
  for (const m of s.matchAll(re)) out.push({ domain: m[1], rationale: m[2] });
  return out;
}

// Plain-text fallback for newline-separated domain lists.
function plainListExtract(s: string): RawName[] {
  const out: RawName[] = [];
  const re = /(?:^|\s)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.[a-z]{2,}(?:\.[a-z]{2,})?)\b/gi;
  for (const m of s.matchAll(re)) out.push({ domain: m[1] });
  return out;
}

export function parseNamesJson(text: string): NameResult[] {
  const clean = String(text || '')
    .replace(/```json|```/gi, '')
    .trim();

  let raw: RawName[] = flattenBlocks(extractJsonBlocks(clean));
  if (raw.length === 0) raw = regexExtractPairs(clean);
  if (raw.length === 0) raw = plainListExtract(clean);

  const seen = new Set<string>();
  const out = raw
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
    .filter((n) => !PLACEHOLDER_STEMS.has(n.domain.split('.')[0]));

  if (import.meta.env?.DEV) {
  }
  return out;
}
