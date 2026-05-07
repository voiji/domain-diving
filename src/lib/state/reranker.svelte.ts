// Dev-only A/B harness state for the embeddings reranker. Toggle, model
// selection, threshold, and the most recent per-round disagreement table —
// all visible to UI components via the singleton `rerankerState`.

import {
  DEFAULT_RERANKER_MODEL,
  DEFAULT_RERANKER_THRESHOLD,
  type RerankerModelId,
} from '../reranker';

export interface CompareRow {
  domain: string;
  rationale: string;
  gateKept: boolean;
  rerankerKept: boolean;
  cosine: number;
}

export interface CompareRound {
  round: number;
  rows: CompareRow[];
  agreement: number;
  disagreement: number;
}

class RerankerState {
  enabled = $state(false);
  modelId = $state<RerankerModelId>(DEFAULT_RERANKER_MODEL);
  threshold = $state(DEFAULT_RERANKER_THRESHOLD);
  rounds = $state<CompareRound[]>([]);
  loading = $state(false);

  reset(): void {
    this.rounds = [];
  }

  pushRound(round: CompareRound): void {
    this.rounds = [...this.rounds, round];
  }

  cosineFor(domain: string): number | null {
    for (let i = this.rounds.length - 1; i >= 0; i--) {
      const row = this.rounds[i].rows.find((r) => r.domain === domain);
      if (row) return row.cosine;
    }
    return null;
  }
}

export const rerankerState = new RerankerState();
