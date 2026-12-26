import type { RagCandidateChunk } from './hybridRetriever.js';

export interface RerankedRagChunk extends RagCandidateChunk {
  rerankScore: number;
}

export interface RagReranker {
  readonly name: string;
  rerank(input: {
    query: string;
    queryTokens: string[];
    candidates: RagCandidateChunk[];
    signal?: AbortSignal;
  }): Promise<{ ranked: RerankedRagChunk[]; rerankMs: number }>;
}

/**
 * Default zero-cost deterministic reranker combining:
 *  - Normalized RRF score (primary signal)
 *  - Exact phrase match in chunk body
 *  - Query term coverage in document title & heading path
 *  - Gentle penalty on prompt-injection-flagged chunks so clean sources rank ahead
 * Guarantees identical ordering for identical inputs across runs.
 */
export class DeterministicRagReranker implements RagReranker {
  public readonly name = 'deterministic_cross_signal_v1';

  public async rerank(input: {
    query: string;
    queryTokens: string[];
    candidates: RagCandidateChunk[];
    signal?: AbortSignal;
  }): Promise<{ ranked: RerankedRagChunk[]; rerankMs: number }> {
    const started = Date.now();
    if (input.candidates.length === 0) {
      return { ranked: [], rerankMs: 0 };
    }

    const maxRrf = Math.max(...input.candidates.map((c) => c.rrfScore), 0.000001);
    const lowerQuery = input.query.toLowerCase();

    const ranked: RerankedRagChunk[] = input.candidates.map((c) => {
      const normalizedRrf = c.rrfScore / maxRrf;
      const lowerContent = c.content.toLowerCase();
      const lowerTitle = c.title.toLowerCase();
      const lowerHeading = (c.headingPath ?? '').toLowerCase();

      const exactPhraseBoost = lowerQuery.length >= 4 && lowerContent.includes(lowerQuery) ? 0.14 : 0;

      let titleMatches = 0;
      let headingMatches = 0;
      for (const tok of input.queryTokens) {
        if (lowerTitle.includes(tok)) titleMatches++;
        if (lowerHeading && lowerHeading.includes(tok)) headingMatches++;
      }
      const denom = Math.max(input.queryTokens.length, 1);
      const titleBoost = (titleMatches / denom) * 0.1;
      const headingBoost = (headingMatches / denom) * 0.08;
      const bothLegsBonus = c.retrievalMethod === 'hybrid' ? 0.06 : 0;
      const injectionPenalty = c.injectionWarning ? -0.15 : 0;

      const rawScore =
        normalizedRrf * 0.62 +
        exactPhraseBoost +
        titleBoost +
        headingBoost +
        bothLegsBonus +
        injectionPenalty;

      const bounded = Math.max(0, Math.min(1, Number(rawScore.toFixed(6))));
      return { ...c, rerankScore: bounded };
    });

    ranked.sort((a, b) => {
      if (b.rerankScore !== a.rerankScore) return b.rerankScore - a.rerankScore;
      if (b.rrfScore !== a.rrfScore) return b.rrfScore - a.rrfScore;
      if (a.documentId !== b.documentId) return a.documentId.localeCompare(b.documentId);
      if (a.versionId !== b.versionId) return a.versionId.localeCompare(b.versionId);
      if (a.chunkIndex !== b.chunkIndex) return a.chunkIndex - b.chunkIndex;
      return a.chunkId.localeCompare(b.chunkId);
    });

    return { ranked, rerankMs: Date.now() - started };
  }
}
