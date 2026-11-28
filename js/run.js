// Run comparison helpers: recorded laps, 1 km split fallback, and route points.

import { elevationGainLoss } from './stats.js';

export const RUN_INTERVAL_LABELS = {
  warmup: 'Warmup',
  run: 'Run',
  rest: 'Rest',
  cooldown: 'Cooldown',
  recovery: 'Recovery',
};

export const RUN_INTERVAL_ORDER = ['warmup', 'run', 'rest', 'cooldown', 'recovery'];

/** Classify one FIT lap for the run interval filters. */
export function runIntervalType(lap) {
  const intensity = Number.isFinite(lap?.intensity) ? lap.intensity : null;
  if (intensity === 1) return 'rest';
  if (intensity === 2) return 'warmup';
  if (intensity === 3) return 'cooldown';
  if (intensity === 4) return 'recovery';
  if (!(Number.isFinite(lap?.distance) && lap.distance > 0)) return 'rest';
  return 'run';
}

function finiteSamples(activity) {
  return (activity?.samples || []).filter(
    (sample) => Number.isFinite(sample.elapsed) && Number.isFinite(sample.dist),
  );
}

function meanHeartRate(samples, startDistance, endDistance) {
  let sum = 0;
  let count = 0;
  for (const sample of samples) {
    if (sample.dist < startDistance || sample.dist > endDistance) continue;
    if (!Number.isFinite(sample.hr)) continue;
    sum += sample.hr;
    count += 1;
  }
  return count ? sum / count : null;
}

function meanCadence(samples, startDistance, endDistance) {
  let sum = 0;
  let count = 0;
  for (const sample of samples) {
    if (sample.dist < startDistance || sample.dist > endDistance) continue;
    if (!Number.isFinite(sample.cad) || sample.cad <= 0) continue;
    sum += sample.cad;
    count += 1;
  }
  return count ? sum / count : null;
}

function timeAtDistance(samples, distance) {
  if (!samples.length) return null;
  if (distance <= samples[0].dist) return samples[0].elapsed;
  const last = samples[samples.length - 1];
  if (distance >= last.dist) return last.elapsed;

  let low = 0;
  let high = samples.length - 1;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (samples[middle].dist < distance) low = middle + 1;
    else high = middle;
  }
  const after = samples[low];
  const before = samples[low - 1];
  const span = after.dist - before.dist;
  const fraction = span > 0 ? (distance - before.dist) / span : 0;
  return before.elapsed + fraction * (after.elapsed - before.elapsed);
}

function deriveSplits(activity, splitMeters) {
  const samples = finiteSamples(activity);
  if (samples.length < 2) return [];
  const total = samples[samples.length - 1].dist;
  if (!(total > 0)) return [];

  const laps = [];
  let startDistance = samples[0].dist;
  let startTime = samples[0].elapsed;
  let index = 1;

  while (startDistance < total - 1e-6) {
    const endDistance = Math.min(total, startDistance + splitMeters);
    const endTime = timeAtDistance(samples, endDistance);
    const distance = endDistance - startDistance;
    const timer = endTime - startTime;
    if (distance > 0 && timer > 0) {
      const avgCadence = meanCadence(samples, startDistance, endDistance);
      const totalCycles = avgCadence > 0 ? (avgCadence * timer) / 60 : null;
      const segment = samples.filter(
        (sample) => sample.dist >= startDistance && sample.dist <= endDistance,
      );
      const elevation = segment.length >= 2 ? elevationGainLoss(segment) : null;
      laps.push({
        index,
        type: 'run',
        typeLabel: RUN_INTERVAL_LABELS.run,
        distance,
        timer,
        pace: (timer / distance) * 1000,
        avgHr: meanHeartRate(samples, startDistance, endDistance),
        avgCadence,
        totalCycles,
        strideLength: totalCycles > 0 ? distance / (totalCycles * 2) : null,
        ascent: elevation ? elevation.gain : null,
        descent: elevation ? elevation.loss : null,
      });
      index += 1;
    }
    startDistance = endDistance;
    startTime = endTime;
    if (endDistance >= total - 1e-6) break;
  }

  return laps;
}

/**
 * Recorded FIT laps when available, otherwise 1 km splits derived from samples.
 * Pace is seconds per kilometre.
 */
export function buildRunLaps(activity, splitMeters = 1000) {
  const recorded = (activity?.laps || [])
    .filter((lap) => (
      (Number.isFinite(lap.distance) && lap.distance > 0)
      || (Number.isFinite(lap.timer) && lap.timer > 0)
      || (Number.isFinite(lap.elapsed) && lap.elapsed > 0)
    ))
    .map((lap, index) => {
      const type = runIntervalType(lap);
      const distance = Number.isFinite(lap.distance) ? lap.distance : null;
      const timer = Number.isFinite(lap.timer)
        ? lap.timer
        : (Number.isFinite(lap.elapsed) ? lap.elapsed : null);
      const totalCycles = Number.isFinite(lap.totalCycles) ? lap.totalCycles : null;
      const avgCadence = Number.isFinite(lap.avgCadence) && lap.avgCadence > 0
        ? lap.avgCadence
        : (totalCycles > 0 && timer > 0 ? (totalCycles / timer) * 60 : null);
      const strideLength = distance > 0 && timer > 0
        ? (totalCycles > 0
          ? distance / (totalCycles * 2)
          : (avgCadence > 0 ? distance / (2 * avgCadence * timer / 60) : null))
        : null;
      return {
        index: index + 1,
        type,
        typeLabel: RUN_INTERVAL_LABELS[type],
        distance,
        timer,
        pace: distance > 0 && timer > 0 ? (timer / distance) * 1000 : null,
        avgHr: Number.isFinite(lap.avgHr) ? lap.avgHr : null,
        avgCadence,
        totalCycles,
        strideLength,
        ascent: Number.isFinite(lap.ascent) ? lap.ascent : null,
        descent: Number.isFinite(lap.descent) ? lap.descent : null,
      };
    });

  if (recorded.length) return { source: 'recorded', laps: recorded };
  return { source: 'splits', laps: deriveSplits(activity, splitMeters) };
}

/** Downsample GPS samples to route points carrying elapsed seconds. */
export function buildRunRoute(activity, maxPoints = 700) {
  const points = (activity?.samples || [])
    .filter((sample) => (
      Number.isFinite(sample.lat)
      && Number.isFinite(sample.lon)
      && Number.isFinite(sample.elapsed)
    ))
    .map((sample) => ({
      lat: sample.lat,
      lon: sample.lon,
      t: sample.elapsed,
      d: Number.isFinite(sample.dist) ? sample.dist : null,
    }));

  if (points.length <= maxPoints || maxPoints < 2) return points;

  const route = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i += 1) {
    const point = points[Math.round(i * step)];
    const previous = route[route.length - 1];
    if (!previous || previous.lat !== point.lat || previous.lon !== point.lon) {
      route.push(point);
    }
  }
  const last = points[points.length - 1];
  const routeLast = route[route.length - 1];
  if (!routeLast || routeLast.lat !== last.lat || routeLast.lon !== last.lon) {
    route.push(last);
  }
  return route;
}

/** Elapsed duration used by the real-time playback slider. */
export function activityDuration(activity) {
  const samples = activity?.samples || [];
  const last = samples[samples.length - 1];
  if (Number.isFinite(last?.elapsed)) return last.elapsed;
  return Number.isFinite(activity?.stats?.duration) ? activity.stats.duration : null;
}
