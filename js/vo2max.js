// Effective VO2max from pace and average HR, using the Daniels-Gilbert
// velocity estimate and Runalyze's default elevation distance correction.
// The same function accepts segment stats for the interval calculations.

export const DEFAULT_ELEVATION_CORRECTION = Object.freeze({
  positive: 2,
  negative: -1,
});

export function effectiveVo2max({
  distanceMeters,
  durationSeconds,
  avgHr,
  maxHr,
  ascentM = 0,
  descentM = 0,
  positiveCorrection = DEFAULT_ELEVATION_CORRECTION.positive,
  negativeCorrection = DEFAULT_ELEVATION_CORRECTION.negative,
  useElevationCorrection = true,
  correctionFactor = 1,
} = {}) {
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) return null;
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) return null;
  if (!Number.isFinite(avgHr) || avgHr <= 0) return null;
  if (!Number.isFinite(maxHr) || maxHr <= 0) return null;

  const ascent = useElevationCorrection && Number.isFinite(ascentM) ? ascentM : 0;
  const descent = useElevationCorrection && Number.isFinite(descentM) ? descentM : 0;
  const correctedDistance = distanceMeters
    + positiveCorrection * ascent
    + negativeCorrection * descent;
  if (!(correctedDistance > 0)) return null;

  const speed = 60 * correctedDistance / durationSeconds;
  const hrFraction = avgHr / maxHr;
  const expectedFraction = Math.exp((hrFraction - 1.00466) / 0.68725);
  if (!Number.isFinite(expectedFraction) || expectedFraction <= 0) return null;

  const speedAt100 = speed / expectedFraction;
  const value = -4.6 + 0.182253 * speedAt100 + 0.000104 * speedAt100 ** 2;
  if (!Number.isFinite(value)) return null;
  const factor = Number.isFinite(correctionFactor) ? correctionFactor : 1;
  return Math.max(0, value) * factor;
}

export function activityVo2max(activity, maxHr, options = {}) {
  if (activity?.sport !== 'running') return null;
  const stats = activity.stats || {};
  return effectiveVo2max({
    distanceMeters: stats.distance,
    durationSeconds: stats.duration,
    avgHr: stats.avgHr,
    maxHr,
    ascentM: stats.elevationGain,
    descentM: stats.elevationLoss,
    ...options,
  });
}
