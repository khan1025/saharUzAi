import type {
  EvalMetricDelta,
  EvalRegressionComparison,
  EvalRegressionThresholds,
  EvalRunRecord,
  EvalSummaryMetrics,
  EvalThresholdRule,
} from '@sahar-ai/contracts';
import { ConflictError, ValidationError } from '../../lib/errors.js';

export const DEFAULT_EVAL_THRESHOLDS: Required<EvalRegressionThresholds> = {
  recallAtK: { direction: 'higher_is_better', warnDelta: -0.05, failDelta: -0.1 },
  precisionAtK: { direction: 'higher_is_better', warnDelta: -0.05, failDelta: -0.1 },
  mrr: { direction: 'higher_is_better', warnDelta: -0.05, failDelta: -0.1 },
  ndcgAtK: { direction: 'higher_is_better', warnDelta: -0.05, failDelta: -0.1 },
  citationPrecision: { direction: 'higher_is_better', warnDelta: -0.05, failDelta: -0.1 },
  citationRecall: { direction: 'higher_is_better', warnDelta: -0.05, failDelta: -0.1 },
  citationValidity: { direction: 'higher_is_better', warnDelta: -0.02, failDelta: -0.05 },
  answerCorrectness: { direction: 'higher_is_better', warnDelta: -0.05, failDelta: -0.1 },
  answerRelevance: { direction: 'higher_is_better', warnDelta: -0.05, failDelta: -0.1 },
  groundedness: { direction: 'higher_is_better', warnDelta: -0.05, failDelta: -0.1 },
  unsupportedClaimRate: { direction: 'lower_is_better', warnDelta: 0.05, failDelta: 0.1 },
  insufficientEvidenceAccuracy: { direction: 'higher_is_better', warnDelta: -0.05, failDelta: -0.1 },
  latencyP95Ms: { direction: 'lower_is_better', warnDelta: 250, failDelta: 750 },
  costUsdTotal: { direction: 'lower_is_better', warnDelta: 0.05, failDelta: 0.25 },
};

function round6(value: number): number {
  return Number(value.toFixed(6));
}

function readMetric(
  summary: EvalSummaryMetrics,
  key: keyof EvalRegressionThresholds
): { value: number | null; origin: 'deterministic' | 'performance' } {
  switch (key) {
    case 'latencyP95Ms':
      return { value: summary.performance.latencyP95Ms, origin: 'performance' };
    case 'costUsdTotal':
      return { value: summary.performance.costUsdTotal, origin: 'performance' };
    default:
      return { value: summary.deterministic[key], origin: 'deterministic' };
  }
}

function evaluateDeltaStatus(
  delta: number | null,
  rule: EvalThresholdRule
): 'pass' | 'warning' | 'fail' | 'skipped' {
  if (delta === null) return 'skipped';
  if (rule.direction === 'higher_is_better') {
    if (delta <= rule.failDelta) return 'fail';
    if (delta <= rule.warnDelta) return 'warning';
    return 'pass';
  }
  if (delta >= rule.failDelta) return 'fail';
  if (delta >= rule.warnDelta) return 'warning';
  return 'pass';
}

/**
 * Compares a candidate run against an immutable baseline run over the exact same
 * dataset SHA-256 hash. Regression gates NEVER auto-deploy or auto-activate models/prompts.
 */
export function compareEvalRuns(input: {
  baselineRun: EvalRunRecord;
  candidateRun: EvalRunRecord;
  thresholds?: EvalRegressionThresholds;
}): EvalRegressionComparison {
  if (input.baselineRun.datasetSha256 !== input.candidateRun.datasetSha256) {
    throw new ConflictError(
      'Cannot compare evaluation runs with different dataset SHA-256 hashes. Runs must use the exact same immutable dataset version.'
    );
  }
  if (!input.baselineRun.summaryMetricsJson) {
    throw new ValidationError('Baseline evaluation run does not have summary metrics yet.');
  }
  if (!input.candidateRun.summaryMetricsJson) {
    throw new ValidationError('Candidate evaluation run does not have summary metrics yet.');
  }

  const effectiveThresholds: Record<string, EvalThresholdRule> = {
    ...DEFAULT_EVAL_THRESHOLDS,
    ...(input.thresholds ?? {}),
  };

  const deltas: EvalMetricDelta[] = [];
  const metricKeys = Object.keys(DEFAULT_EVAL_THRESHOLDS) as Array<keyof EvalRegressionThresholds>;

  for (const metric of metricKeys) {
    const rule = effectiveThresholds[metric]!;
    const base = readMetric(input.baselineRun.summaryMetricsJson, metric);
    const cand = readMetric(input.candidateRun.summaryMetricsJson, metric);
    const delta =
      base.value !== null && cand.value !== null ? round6(cand.value - base.value) : null;
    const status = evaluateDeltaStatus(delta, rule);

    deltas.push({
      metric,
      origin: base.origin,
      baselineValue: base.value,
      candidateValue: cand.value,
      delta,
      direction: rule.direction,
      warnDelta: rule.warnDelta,
      failDelta: rule.failDelta,
      status,
    });
  }

  const regressions = deltas.filter((d) => d.status === 'fail');
  const warnings = deltas.filter((d) => d.status === 'warning');
  const gateStatus: 'pass' | 'warning' | 'fail' =
    regressions.length > 0 ? 'fail' : warnings.length > 0 ? 'warning' : 'pass';

  return {
    baselineRunId: input.baselineRun.id,
    candidateRunId: input.candidateRun.id,
    datasetSha256: input.candidateRun.datasetSha256,
    gateStatus,
    regressionDetected: regressions.length > 0,
    deltas,
    regressions,
    warnings,
    autoActivated: false,
    comparedAt: new Date().toISOString(),
  };
}
