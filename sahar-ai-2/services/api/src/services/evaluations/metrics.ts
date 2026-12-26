import type {
  EvalDeterministicMetrics,
  EvalResultRecord,
  EvalSummaryMetrics,
} from '@sahar-ai/contracts';

/**
 * Metric formula version recorded inside every eval run's reproducibility metadata.
 * Bump whenever any deterministic formula or denominator definition changes.
 */
export const EVAL_METRIC_FORMULAS_VERSION = '1.0.0';

/**
 * Explicit disclaimer attached to all LLM-as-Judge outputs so UI and reports
 * never present model-generated scores as objective ground truth.
 */
export const LLM_JUDGE_DISCLAIMER =
  'LLM-as-Judge scores are model-estimated evaluations, NOT objective ground truth. Verify critical regressions with deterministic metrics and human review.';

const TOKEN_RE = /[\p{L}\p{N}]+/gu;
const SENTENCE_SPLIT_RE = /(?<=[.!?])\s+|\n+/;
const CITE_TAG_RE = /\[cite:\d+\]/gi;
const INFERENCE_TAG_RE = /\[INFERENCE\]/gi;

const STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'are', 'was', 'were',
  'have', 'has', 'had', 'not', 'but', 'you', 'your', 'can', 'will', 'into',
  'about', 'they', 'their', 'which', 'what', 'when', 'where', 'how', 'is',
  'in', 'on', 'at', 'to', 'of', 'by', 'or', 'an', 'as', 'be', 'it', 'if',
  'va', 'ham', 'bilan', 'uchun', 'bu', 'bir', 'yoki', 'dan', 'ga', 'ning',
  'и', 'в', 'на', 'с', 'по', 'для', 'от', 'до', 'не', 'что', 'это', 'как', 'или',
]);

function round6(value: number): number {
  return Number(value.toFixed(6));
}

function uniqueOrdered(ids: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of ids) {
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/**
 * Unicode-safe multilingual tokenizer (Uzbek Latin/Cyrillic, Russian, English).
 * Lowercases, strips citation/inference markers, and returns non-empty tokens.
 */
export function tokenizeForEval(text: string): string[] {
  const cleaned = text
    .replace(CITE_TAG_RE, ' ')
    .replace(INFERENCE_TAG_RE, ' ')
    .toLowerCase();
  const matches = cleaned.match(TOKEN_RE);
  return matches ? matches.filter((t) => t.length > 0) : [];
}

function contentTokens(text: string): string[] {
  return tokenizeForEval(text).filter((t) => t.length >= 2 && !STOPWORDS.has(t));
}

/**
 * Normalized text representation for deterministic exact match comparison.
 */
export function normalizeForExactMatch(text: string): string {
  return tokenizeForEval(text).join(' ');
}

/**
 * Recall@K
 * Formula: |unique(retrieved[0..K-1]) ∩ unique(expected)| / |unique(expected)|
 * Edge cases:
 *  - If expected is empty -> returns null (excluded from mean; never fake 1.0).
 *  - If K <= 0 -> returns 0 when expected is non-empty.
 *  - If retrieved is empty and expected is non-empty -> returns 0.
 */
export function computeRecallAtK(
  retrievedIds: string[],
  expectedIds: string[],
  k: number
): number | null {
  const expectedSet = new Set(uniqueOrdered(expectedIds));
  if (expectedSet.size === 0) return null;
  if (k <= 0) return 0;

  const topK = uniqueOrdered(retrievedIds).slice(0, k);
  let hits = 0;
  for (const id of topK) {
    if (expectedSet.has(id)) hits++;
  }
  return round6(hits / expectedSet.size);
}

/**
 * Precision@K
 * Formula: |unique(retrieved[0..K-1]) ∩ unique(expected)| / denom
 * Denominator: denom = Math.min(k, unique(retrieved).length)
 * Edge cases:
 *  - If expected is empty -> returns null (undefined relevance label).
 *  - If retrieved is empty (and expected non-empty) -> returns 0.
 *  - Uses min(K, |unique(retrieved)|) so systems returning fewer than K items
 *    are measured on the precision of what they actually returned, while never
 *    dividing by zero.
 */
export function computePrecisionAtK(
  retrievedIds: string[],
  expectedIds: string[],
  k: number
): number | null {
  const expectedSet = new Set(uniqueOrdered(expectedIds));
  if (expectedSet.size === 0) return null;
  if (k <= 0) return 0;

  const topK = uniqueOrdered(retrievedIds).slice(0, k);
  if (topK.length === 0) return 0;

  let hits = 0;
  for (const id of topK) {
    if (expectedSet.has(id)) hits++;
  }
  const denom = Math.min(k, topK.length);
  return round6(hits / denom);
}

/**
 * Mean Reciprocal Rank (MRR)
 * Formula: 1 / rank(first relevant unique item in retrieved), 1-indexed.
 * Edge cases:
 *  - If expected is empty -> returns null.
 *  - If no expected item appears anywhere in retrieved -> returns 0.
 */
export function computeMrr(retrievedIds: string[], expectedIds: string[]): number | null {
  const expectedSet = new Set(uniqueOrdered(expectedIds));
  if (expectedSet.size === 0) return null;

  const ranked = uniqueOrdered(retrievedIds);
  for (let i = 0; i < ranked.length; i++) {
    if (expectedSet.has(ranked[i]!)) {
      return round6(1 / (i + 1));
    }
  }
  return 0;
}

/**
 * Normalized Discounted Cumulative Gain @ K (binary relevance)
 * Formula:
 *   DCG@K  = Σ_{i=1..K} rel_i / log2(i + 1), where rel_i ∈ {0, 1}
 *   IDCG@K = Σ_{i=1..min(K, |expected|)} 1 / log2(i + 1)
 *   NDCG@K = DCG@K / IDCG@K
 * Edge cases:
 *  - If expected is empty -> returns null.
 *  - If K <= 0 or no relevant item in top K -> returns 0.
 */
export function computeNdcgAtK(
  retrievedIds: string[],
  expectedIds: string[],
  k: number
): number | null {
  const expectedSet = new Set(uniqueOrdered(expectedIds));
  if (expectedSet.size === 0) return null;
  if (k <= 0) return 0;

  const topK = uniqueOrdered(retrievedIds).slice(0, k);
  let dcg = 0;
  for (let i = 0; i < topK.length; i++) {
    if (expectedSet.has(topK[i]!)) {
      dcg += 1 / Math.log2(i + 2);
    }
  }

  const idealCount = Math.min(k, expectedSet.size);
  let idcg = 0;
  for (let i = 0; i < idealCount; i++) {
    idcg += 1 / Math.log2(i + 2);
  }
  if (idcg === 0) return null;
  return round6(dcg / idcg);
}

/**
 * Deterministic Citation Metrics
 * - citationPrecision: |citedDocs ∩ expectedDocs| / |citedDocs|
 *     (null if expectedDocs empty; 0 if expectedDocs non-empty and citedDocs empty)
 * - citationRecall:    |citedDocs ∩ expectedDocs| / |expectedDocs|
 *     (null if expectedDocs empty)
 * - citationValidity:  validHandleCount / (validHandleCount + invalidHandleCount)
 *     (null if zero handles emitted)
 * - citationCoverage:  fraction of factual sentences containing at least one valid [cite:N]
 *     (null if answer empty)
 */
export function computeCitationMetrics(input: {
  citedDocIds: string[];
  expectedDocIds: string[];
  validHandles: string[];
  invalidHandles: string[];
  answerText?: string | null;
}): {
  citationPrecision: number | null;
  citationRecall: number | null;
  citationValidity: number | null;
  citationCoverage: number | null;
} {
  const citedSet = new Set(uniqueOrdered(input.citedDocIds));
  const expectedSet = new Set(uniqueOrdered(input.expectedDocIds));

  let citationPrecision: number | null = null;
  let citationRecall: number | null = null;
  if (expectedSet.size > 0) {
    let hits = 0;
    for (const id of citedSet) {
      if (expectedSet.has(id)) hits++;
    }
    citationRecall = round6(hits / expectedSet.size);
    citationPrecision = citedSet.size > 0 ? round6(hits / citedSet.size) : 0;
  }

  const validCount = uniqueOrdered(input.validHandles).length;
  const invalidCount = uniqueOrdered(input.invalidHandles).length;
  const totalHandles = validCount + invalidCount;
  const citationValidity = totalHandles > 0 ? round6(validCount / totalHandles) : null;

  let citationCoverage: number | null = null;
  if (input.answerText && input.answerText.trim().length > 0) {
    const sentences = splitFactualSentences(input.answerText);
    if (sentences.length > 0) {
      const validSet = new Set(input.validHandles.map((h) => h.toLowerCase()));
      const covered = sentences.filter((s) => {
        const matches = s.match(CITE_TAG_RE);
        return matches ? matches.some((m) => validSet.has(m.toLowerCase())) : false;
      }).length;
      citationCoverage = round6(covered / sentences.length);
    }
  }

  return {
    citationPrecision,
    citationRecall,
    citationValidity,
    citationCoverage,
  };
}

function splitFactualSentences(text: string): string[] {
  return text
    .split(SENTENCE_SPLIT_RE)
    .map((s) => s.trim())
    .filter((s) => tokenizeForEval(s).length >= 3);
}

/**
 * Answer Correctness (exact normalized match + token F1) & Answer Relevance
 * (query content-token coverage in the actual answer).
 */
export function computeAnswerOverlapMetrics(input: {
  queryText: string;
  actualText: string | null;
  expectedText: string | null;
}): {
  exactMatch: number | null;
  answerCorrectness: number | null;
  answerRelevance: number | null;
} {
  let exactMatch: number | null = null;
  let answerCorrectness: number | null = null;
  let answerRelevance: number | null = null;

  const actual = input.actualText?.trim() ?? '';
  const expected = input.expectedText?.trim() ?? '';

  if (expected.length > 0) {
    exactMatch = normalizeForExactMatch(actual) === normalizeForExactMatch(expected) ? 1 : 0;

    const actualTokens = contentTokens(actual);
    const expectedTokens = contentTokens(expected);
    if (expectedTokens.length === 0) {
      answerCorrectness = exactMatch;
    } else if (actualTokens.length === 0) {
      answerCorrectness = 0;
    } else {
      const actualBag = new Map<string, number>();
      for (const t of actualTokens) actualBag.set(t, (actualBag.get(t) ?? 0) + 1);
      let overlap = 0;
      for (const t of expectedTokens) {
        const count = actualBag.get(t) ?? 0;
        if (count > 0) {
          overlap++;
          actualBag.set(t, count - 1);
        }
      }
      if (overlap === 0) {
        answerCorrectness = 0;
      } else {
        const p = overlap / actualTokens.length;
        const r = overlap / expectedTokens.length;
        answerCorrectness = round6((2 * p * r) / (p + r));
      }
    }
  }

  const queryToks = Array.from(new Set(contentTokens(input.queryText)));
  if (queryToks.length > 0 && actual.length > 0) {
    const answerSet = new Set(contentTokens(actual));
    const hits = queryToks.filter((t) => answerSet.has(t)).length;
    answerRelevance = round6(hits / queryToks.length);
  } else if (queryToks.length > 0) {
    answerRelevance = 0;
  }

  return { exactMatch, answerCorrectness, answerRelevance };
}

/**
 * Deterministic Groundedness & Unsupported Claim Detection
 * Evaluates each factual sentence in `answerText` against the retrieved evidence text.
 * A sentence is considered lexically supported when >= 0.45 of its content tokens
 * appear in the evidence corpus (excluding explicit `[INFERENCE]` or refusal sentences).
 */
export function computeGroundednessMetrics(input: {
  answerText: string | null;
  evidenceTexts: string[];
  insufficientEvidenceExpected: boolean;
  insufficientEvidenceActual: boolean;
}): {
  groundedness: number | null;
  unsupportedClaimCount: number;
  unsupportedClaimRate: number | null;
  insufficientEvidenceCorrect: boolean;
} {
  const insufficientEvidenceCorrect =
    input.insufficientEvidenceExpected === input.insufficientEvidenceActual;

  const answer = input.answerText?.trim() ?? '';
  if (answer.length === 0) {
    return {
      groundedness: null,
      unsupportedClaimCount: 0,
      unsupportedClaimRate: null,
      insufficientEvidenceCorrect,
    };
  }

  // Abstentions on insufficient evidence are not unsupported claims
  if (input.insufficientEvidenceActual) {
    return {
      groundedness: input.insufficientEvidenceExpected ? 1 : 0,
      unsupportedClaimCount: 0,
      unsupportedClaimRate: 0,
      insufficientEvidenceCorrect,
    };
  }

  const evidenceTokenSet = new Set<string>();
  for (const ev of input.evidenceTexts) {
    for (const t of contentTokens(ev)) evidenceTokenSet.add(t);
  }

  if (evidenceTokenSet.size === 0) {
    return {
      groundedness: null,
      unsupportedClaimCount: 0,
      unsupportedClaimRate: null,
      insufficientEvidenceCorrect,
    };
  }

  const sentences = splitFactualSentences(answer);
  if (sentences.length === 0) {
    return {
      groundedness: null,
      unsupportedClaimCount: 0,
      unsupportedClaimRate: null,
      insufficientEvidenceCorrect,
    };
  }

  let totalScore = 0;
  let evaluatedCount = 0;
  let unsupportedClaimCount = 0;

  for (const sentence of sentences) {
    if (INFERENCE_TAG_RE.test(sentence)) continue;
    INFERENCE_TAG_RE.lastIndex = 0;
    const toks = contentTokens(sentence);
    if (toks.length === 0) continue;

    evaluatedCount++;
    const matched = toks.filter((t) => evidenceTokenSet.has(t)).length;
    const supportRatio = matched / toks.length;
    totalScore += supportRatio;
    if (supportRatio < 0.45) {
      unsupportedClaimCount++;
    }
  }

  if (evaluatedCount === 0) {
    return {
      groundedness: null,
      unsupportedClaimCount: 0,
      unsupportedClaimRate: null,
      insufficientEvidenceCorrect,
    };
  }

  return {
    groundedness: round6(totalScore / evaluatedCount),
    unsupportedClaimCount,
    unsupportedClaimRate: round6(unsupportedClaimCount / evaluatedCount),
    insufficientEvidenceCorrect,
  };
}

/**
 * Computes full deterministic metric set for a single evaluation item.
 */
export function evaluateItemDeterministic(input: {
  k: number;
  queryText: string;
  actualText: string | null;
  expectedText: string | null;
  retrievedIds: string[];
  expectedIds: string[];
  citedDocIds: string[];
  expectedCitationDocIds: string[];
  validCitationHandles: string[];
  invalidCitationHandles: string[];
  evidenceTexts: string[];
  insufficientEvidenceExpected: boolean;
  insufficientEvidenceActual: boolean;
}): EvalDeterministicMetrics {
  const overlap = computeAnswerOverlapMetrics({
    queryText: input.queryText,
    actualText: input.actualText,
    expectedText: input.expectedText,
  });

  const recallAtK = computeRecallAtK(input.retrievedIds, input.expectedIds, input.k);
  const precisionAtK = computePrecisionAtK(input.retrievedIds, input.expectedIds, input.k);
  const mrr = computeMrr(input.retrievedIds, input.expectedIds);
  const ndcgAtK = computeNdcgAtK(input.retrievedIds, input.expectedIds, input.k);

  const citation = computeCitationMetrics({
    citedDocIds: input.citedDocIds,
    expectedDocIds: input.expectedCitationDocIds,
    validHandles: input.validCitationHandles,
    invalidHandles: input.invalidCitationHandles,
    answerText: input.actualText,
  });

  const grounding = computeGroundednessMetrics({
    answerText: input.actualText,
    evidenceTexts: input.evidenceTexts,
    insufficientEvidenceExpected: input.insufficientEvidenceExpected,
    insufficientEvidenceActual: input.insufficientEvidenceActual,
  });

  return {
    origin: 'deterministic',
    k: input.k,
    exactMatch: overlap.exactMatch,
    answerCorrectness: overlap.answerCorrectness,
    answerRelevance: overlap.answerRelevance,
    recallAtK,
    precisionAtK,
    mrr,
    ndcgAtK,
    citationPrecision: citation.citationPrecision,
    citationRecall: citation.citationRecall,
    citationValidity: citation.citationValidity,
    citationCoverage: citation.citationCoverage,
    groundedness: grounding.groundedness,
    unsupportedClaimCount: grounding.unsupportedClaimCount,
    unsupportedClaimRate: grounding.unsupportedClaimRate,
    insufficientEvidenceExpected: input.insufficientEvidenceExpected,
    insufficientEvidenceActual: input.insufficientEvidenceActual,
    insufficientEvidenceCorrect: grounding.insufficientEvidenceCorrect,
  };
}

function meanOf(values: Array<number | null | undefined>): number | null {
  const valid = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (valid.length === 0) return null;
  return round6(valid.reduce((acc, v) => acc + v, 0) / valid.length);
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx]!);
}

/**
 * Aggregates per-item results into an immutable run summary with strict separation
 * between deterministic metrics and optional LLM-as-Judge estimates.
 */
export function summarizeEvalResults(input: {
  k: number;
  totalItems: number;
  results: EvalResultRecord[];
  judgeEnabled: boolean;
  judgeModel: string | null;
  judgePromptVersion: string | null;
}): EvalSummaryMetrics {
  const completed = input.results.filter((r) => r.status === 'passed' || r.status === 'failed');
  const passedItems = input.results.filter((r) => r.status === 'passed').length;
  const failedItems = input.results.filter((r) => r.status === 'failed').length;
  const errorItems = input.results.filter((r) => r.status === 'error').length;
  const skippedBudgetItems = input.results.filter((r) => r.status === 'skipped_budget').length;

  const det = completed.map((r) => r.deterministicMetrics);
  const insufficientCorrectFlags = det
    .map((m) => m.insufficientEvidenceCorrect)
    .filter((f): f is boolean => typeof f === 'boolean');
  const insufficientEvidenceAccuracy =
    insufficientCorrectFlags.length > 0
      ? round6(insufficientCorrectFlags.filter(Boolean).length / insufficientCorrectFlags.length)
      : null;

  const judgeRows = completed
    .map((r) => r.judgeMetrics)
    .filter((j): j is NonNullable<typeof j> => j !== null);
  const hallucinationFlags = judgeRows
    .map((j) => j.hallucinationFlag)
    .filter((f): f is boolean => typeof f === 'boolean');

  const latencies = completed
    .map((r) => r.latencyMs)
    .filter((ms): ms is number => typeof ms === 'number' && Number.isFinite(ms));

  const tokensTotal = input.results.reduce((acc, r) => acc + r.tokensUsed, 0);
  const costUsdTotal = round6(input.results.reduce((acc, r) => acc + r.costUsd, 0));

  return {
    totalItems: input.totalItems,
    completedItems: completed.length,
    passedItems,
    failedItems,
    errorItems,
    skippedBudgetItems,
    k: input.k,
    deterministic: {
      exactMatch: meanOf(det.map((m) => m.exactMatch)),
      answerCorrectness: meanOf(det.map((m) => m.answerCorrectness)),
      answerRelevance: meanOf(det.map((m) => m.answerRelevance)),
      recallAtK: meanOf(det.map((m) => m.recallAtK)),
      precisionAtK: meanOf(det.map((m) => m.precisionAtK)),
      mrr: meanOf(det.map((m) => m.mrr)),
      ndcgAtK: meanOf(det.map((m) => m.ndcgAtK)),
      citationPrecision: meanOf(det.map((m) => m.citationPrecision)),
      citationRecall: meanOf(det.map((m) => m.citationRecall)),
      citationValidity: meanOf(det.map((m) => m.citationValidity)),
      citationCoverage: meanOf(det.map((m) => m.citationCoverage)),
      groundedness: meanOf(det.map((m) => m.groundedness)),
      unsupportedClaimRate: meanOf(det.map((m) => m.unsupportedClaimRate)),
      insufficientEvidenceAccuracy,
    },
    judge: {
      enabled: input.judgeEnabled,
      disclaimer: input.judgeEnabled ? LLM_JUDGE_DISCLAIMER : null,
      judgeModel: input.judgeEnabled ? input.judgeModel : null,
      judgePromptVersion: input.judgeEnabled ? input.judgePromptVersion : null,
      avgRelevance: meanOf(judgeRows.map((j) => j.relevance)),
      avgGroundedness: meanOf(judgeRows.map((j) => j.groundedness)),
      avgCompleteness: meanOf(judgeRows.map((j) => j.completeness)),
      hallucinationRate:
        hallucinationFlags.length > 0
          ? round6(hallucinationFlags.filter(Boolean).length / hallucinationFlags.length)
          : null,
    },
    performance: {
      latencyP50Ms: percentile(latencies, 50),
      latencyP95Ms: percentile(latencies, 95),
      tokensTotal,
      costUsdTotal,
    },
  };
}
