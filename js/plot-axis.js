export const DEFAULT_HR_MIN = 80;
export const DEFAULT_PACE_MAX = 15 * 60;
export const DEFAULT_CADENCE_MIN = 100;

// Apply the fixed side of a metric's default Y range after the caller has
// estimated the automatic side and added its usual padding.
export function applyDefaultAxisBounds(metric, dataMin, dataMax, min, max) {
  let nextMin = min;
  let nextMax = max;
  if (Number.isFinite(metric?.defaultMin)) {
    nextMin = Math.max(nextMin, Math.max(dataMin, metric.defaultMin));
  }
  if (Number.isFinite(metric?.defaultMax)) {
    nextMax = Math.min(nextMax, metric.defaultMax);
  }
  if (!(nextMax > nextMin)) {
    if (Number.isFinite(metric?.defaultMax)) {
      const span = Math.max(1, Math.abs(metric.defaultMax) * 0.05);
      nextMin = metric.defaultMax - span;
      nextMax = metric.defaultMax;
    } else if (Number.isFinite(metric?.defaultMin)) {
      const span = Math.max(1, Math.abs(metric.defaultMin) * 0.05);
      nextMin = metric.defaultMin;
      nextMax = metric.defaultMin + span;
    } else {
      nextMax = nextMin + Math.max(1, Math.abs(nextMin) * 0.05);
    }
  }
  return { min: nextMin, max: nextMax };
}
