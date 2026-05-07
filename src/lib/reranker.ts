// Embeddings-based topical reranker — semantic alternative to the stem/rationale
// gate in names.ts. Loads a sentence-transformer via @browser-ai/transformers-js,
// embeds the user idea + each candidate, scores by cosine similarity, drops below
// threshold. Dev-only A/B harness; not yet a default.
//
// Embeddings are normalized by default (TransformersJSEmbeddingSettings.normalize),
// so cosine == dot product on unit vectors — skip the magnitude division.

import type { NameResult } from './names';

export interface RerankerScore {
  domain: string;
  cosine: number;
  keep: boolean;
}

export interface Reranker {
  modelId: string;
  scoreCandidates(
    idea: string,
    candidates: NameResult[],
    threshold: number,
    signal?: AbortSignal,
  ): Promise<RerankerScore[]>;
}

export const RERANKER_MODELS = ['Xenova/all-MiniLM-L6-v2', 'Xenova/bge-small-en-v1.5'] as const;
export type RerankerModelId = (typeof RERANKER_MODELS)[number];

export const DEFAULT_RERANKER_MODEL: RerankerModelId = 'Xenova/all-MiniLM-L6-v2';
// Cosine threshold tuned by hand on a few queries; expose in dev UI later.
export const DEFAULT_RERANKER_THRESHOLD = 0.35;

let cached: { modelId: string; promise: Promise<Reranker> } | null = null;

export async function loadReranker(modelId: string): Promise<Reranker> {
  if (cached?.modelId === modelId) return cached.promise;
  const promise = build(modelId);
  cached = { modelId, promise };
  return promise;
}

async function build(modelId: string): Promise<Reranker> {
  const trj = await import('@browser-ai/transformers-js');
  const model = trj.transformersJS.embeddingModel(modelId);

  const stem = (d: string): string => d.split('.')[0];

  return {
    modelId,
    async scoreCandidates(idea, candidates, threshold, signal) {
      if (candidates.length === 0) return [];
      const ideaText = idea.trim();
      const candTexts = candidates.map((c) => `${stem(c.domain)}: ${c.rationale ?? ''}`.trim());
      const opts: { values: string[]; abortSignal?: AbortSignal } = {
        values: [ideaText, ...candTexts],
      };
      if (signal) opts.abortSignal = signal;
      const result = await model.doEmbed(opts);
      const [ideaVec, ...candVecs] = result.embeddings;
      return candidates.map((c, i) => {
        const cosine = dot(ideaVec, candVecs[i]);
        return { domain: c.domain, cosine, keep: cosine >= threshold };
      });
    },
  };
}

function dot(a: number[], b: number[]): number {
  let s = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) s += a[i] * b[i];
  return s;
}
