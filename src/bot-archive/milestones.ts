// Pure milestone evaluation. It only reads measured counts supplied by the caller; it never estimates them.

export interface MilestoneThresholds {
  version: string;
  targetReduction: number;        // observed relative error-rate reduction required
  supportedReduction: number;     // reduction the upper confidence bound must still show
  z: number;
  minTrials: number;
  minGames: number;
  minBaselineErrors: number;
  maxScoreDrop: number;           // non-inferiority margin for general performance (0..1 score)
}

export const DEFAULT_MILESTONE_THRESHOLDS: Readonly<MilestoneThresholds> = Object.freeze({
  version: 'milestone-thresholds-v1', targetReduction: 0.45, supportedReduction: 0.25, z: 1.96,
  minTrials: 500, minGames: 50, minBaselineErrors: 30, maxScoreDrop: 0.05,
});

export interface ErrorSample {
  metricId: string; evaluationDatasetRef: string; engineVersion: string; timeClass: string; evidenceRef: string;
  errors: number; trials: number; games: number;
}
export interface ScoreSample { opponentPoolRef: string; points: number; games: number }

export interface MilestoneInput {
  hasEarlierVersion: boolean;
  preserveRequested?: boolean;
  improvement?: { baseline: ErrorSample; candidate: ErrorSample; performance: { baseline: ScoreSample; candidate: ScoreSample } | null };
}

export interface MilestoneResult {
  decision: 'MILESTONE' | 'NOT_MILESTONE' | 'INSUFFICIENT_EVIDENCE';
  reasons: string[];
  thresholdsVersion: string;
  reduction: number | null;
  reductionLowerBound: number | null;
}

const count = (v: unknown) => Number.isSafeInteger(v) && (v as number) >= 0;
const validError = (s: ErrorSample) => !!s && [s.errors, s.trials, s.games].every(count) && s.trials > 0 && s.games > 0 && s.errors <= s.trials
  && [s.metricId, s.evaluationDatasetRef, s.engineVersion, s.timeClass, s.evidenceRef].every((v) => typeof v === 'string' && v.length > 0);
const validScore = (s: ScoreSample) => !!s && typeof s.opponentPoolRef === 'string' && s.opponentPoolRef.length > 0
  && count(s.games) && s.games > 0 && Number.isFinite(s.points) && s.points >= 0 && s.points <= s.games;

function checkThresholds(t: MilestoneThresholds) {
  const numbers = [t.targetReduction, t.supportedReduction, t.z, t.minTrials, t.minGames, t.minBaselineErrors, t.maxScoreDrop];
  if (!t.version || !numbers.every((n) => Number.isFinite(n) && n >= 0) || t.targetReduction > 1 || t.supportedReduction > 1 || t.z <= 0) {
    throw new Error('invalid milestone thresholds');
  }
}

export function evaluateMilestone(input: MilestoneInput, thresholds: MilestoneThresholds = DEFAULT_MILESTONE_THRESHOLDS): MilestoneResult {
  checkThresholds(thresholds);
  const result = (decision: MilestoneResult['decision'], reasons: string[], reduction: number | null = null, lower: number | null = null): MilestoneResult =>
    ({ decision, reasons, thresholdsVersion: thresholds.version, reduction, reductionLowerBound: lower });
  if (input.hasEarlierVersion === false) return result('MILESTONE', ['first-personal-bot']);
  if (input.preserveRequested === true) return result('MILESTONE', ['explicit-preservation']);
  const data = input.improvement;
  if (!data) return result('INSUFFICIENT_EVIDENCE', ['no-measurements']);
  const { baseline, candidate, performance } = data;
  if (!validError(baseline) || !validError(candidate)) return result('INSUFFICIENT_EVIDENCE', ['invalid-error-sample']);
  const keys = ['metricId', 'evaluationDatasetRef', 'engineVersion', 'timeClass'] as const;
  const differing = keys.filter((k) => baseline[k] !== candidate[k]);
  if (differing.length) return result('INSUFFICIENT_EVIDENCE', differing.map((k) => `incomparable-${k}`));
  const small = [baseline, candidate].some((s) => s.trials < thresholds.minTrials || s.games < thresholds.minGames);
  if (small || baseline.errors < thresholds.minBaselineErrors || baseline.errors === 0) return result('INSUFFICIENT_EVIDENCE', ['sample-too-small']);
  if (!performance || !validScore(performance.baseline) || !validScore(performance.candidate)) return result('INSUFFICIENT_EVIDENCE', ['performance-not-measured']);
  if (performance.baseline.opponentPoolRef !== performance.candidate.opponentPoolRef) return result('INSUFFICIENT_EVIDENCE', ['incomparable-opponent-pool']);
  if (performance.baseline.games < thresholds.minGames || performance.candidate.games < thresholds.minGames) return result('INSUFFICIENT_EVIDENCE', ['performance-sample-too-small']);

  // Log risk-ratio interval (Katz), with a 0.5 correction for zero candidate errors.
  const x1 = candidate.errors || 0.5;
  const ratio = (x1 / candidate.trials) / (baseline.errors / baseline.trials);
  const se = Math.sqrt(Math.max(0, 1 / x1 - 1 / candidate.trials) + Math.max(0, 1 / baseline.errors - 1 / baseline.trials));
  const reduction = 1 - (candidate.errors / candidate.trials) / (baseline.errors / baseline.trials);
  const lower = 1 - ratio * Math.exp(thresholds.z * se);
  if (reduction < thresholds.targetReduction) return result('NOT_MILESTONE', ['reduction-below-target'], reduction, lower);
  if (lower < thresholds.supportedReduction) return result('INSUFFICIENT_EVIDENCE', ['uncertainty-too-wide'], reduction, lower);

  // Non-inferiority of general score, using add-one smoothing so 0% and 100% keep some variance.
  const rate = (s: ScoreSample) => (s.points + 1) / (s.games + 2);
  const variance = (s: ScoreSample) => rate(s) * (1 - rate(s)) / (s.games + 2);
  const b = performance.baseline, c = performance.candidate;
  const diff = c.points / c.games - b.points / b.games;
  const margin = thresholds.z * Math.sqrt(variance(b) + variance(c));
  if (diff + margin < -thresholds.maxScoreDrop) return result('NOT_MILESTONE', ['performance-regression'], reduction, lower);
  if (diff - margin < -thresholds.maxScoreDrop) return result('INSUFFICIENT_EVIDENCE', ['performance-regression-not-excluded'], reduction, lower);
  return result('MILESTONE', ['error-rate-reduction'], reduction, lower);
}
