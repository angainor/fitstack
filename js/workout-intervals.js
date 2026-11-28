// Expand a saved workout template into per-activity intervals. The bike path
// has its own power-oriented summarizer; runs and swims share this module.

import { RUN_INTERVAL_LABELS } from './run.js';
import { SWIM_INTERVAL_LABELS } from './swim.js';
import { elevationGainLoss } from './stats.js';

const RUN_TYPE_MAP = {
  warmup: 'warmup',
  work: 'run',
  run: 'run',
  recovery: 'recovery',
  rest: 'rest',
  cooldown: 'cooldown',
};

const SWIM_TYPE_MAP = {
  warmup: 'warmup',
  work: 'swim',
  run: 'swim',
  swim: 'swim',
  recovery: 'recovery',
  rest: 'rest',
  cooldown: 'cooldown',
  drill: 'drill',
};

function expandTemplateEntries(entries, output = []) {
  for (const entry of entries) {
    if (entry?.type === 'repeat') {
      const repeat = Number(entry.repeat);
      const nested = Array.isArray(entry.intervals) ? entry.intervals : [];
      if (!(repeat > 0)) continue;
      for (let index = 0; index < repeat; index += 1) {
        expandTemplateEntries(nested, output);
      }
    } else {
      output.push(entry);
    }
  }
  return output;
}

function activitySamples(activity) {
  return (activity?.samples || [])
    .filter((sample) => Number.isFinite(sample.elapsed))
    .sort((a, b) => a.elapsed - b.elapsed);
}

function distanceAtTime(samples, elapsed) {
  let previous = null;
  for (const sample of samples) {
    if (!Number.isFinite(sample.dist)) continue;
    if (sample.elapsed <= elapsed) {
      previous = sample;
      continue;
    }
    if (!previous) return sample.dist;
    const span = sample.elapsed - previous.elapsed;
    if (!(span > 0)) return sample.dist;
    return previous.dist
      + (sample.dist - previous.dist) * ((elapsed - previous.elapsed) / span);
  }
  return previous ? previous.dist : null;
}

function timeAtDistance(samples, target) {
  let previous = null;
  for (const sample of samples) {
    if (!Number.isFinite(sample.dist)) continue;
    if (sample.dist >= target) {
      if (!previous || !(sample.elapsed > previous.elapsed)) return sample.elapsed;
      const span = sample.dist - previous.dist;
      if (!(span > 0)) return sample.elapsed;
      return previous.elapsed
        + (sample.elapsed - previous.elapsed) * ((target - previous.dist) / span);
    }
    previous = sample;
  }
  return null;
}

function windowSamples(samples, start, end) {
  return samples.filter((sample) => sample.elapsed >= start && sample.elapsed < end);
}

function meanMetric(samples, start, end, key, { positive = false } = {}) {
  let sum = 0;
  let count = 0;
  for (const sample of windowSamples(samples, start, end)) {
    const value = Number(sample[key]);
    if (!Number.isFinite(value) || (positive && value <= 0)) continue;
    sum += value;
    count += 1;
  }
  return count ? sum / count : null;
}

function buildSegments(activity, template) {
  const entries = Array.isArray(template?.intervals) ? template.intervals : [];
  const expanded = expandTemplateEntries(entries);
  const samples = activitySamples(activity);
  if (!expanded.length || !samples.length) return { samples, segments: [] };

  const lastElapsed = samples[samples.length - 1].elapsed;
  const segments = [];
  let start = 0;
  for (const entry of expanded) {
    const duration = Number(entry?.duration);
    const distance = Number(entry?.distance);
    if (duration > 0) {
      const end = start + duration;
      segments.push({
        entry,
        start,
        end,
        plannedDuration: duration,
        plannedDistance: null,
        partial: end > lastElapsed,
      });
      start = end;
      continue;
    }
    if (!(distance > 0)) continue;
    const from = distanceAtTime(samples, start);
    if (!Number.isFinite(from)) break;
    const reached = timeAtDistance(samples, from + distance);
    const end = reached === null ? lastElapsed : reached;
    if (!(end > start)) break;
    segments.push({
      entry,
      start,
      end,
      plannedDuration: null,
      plannedDistance: distance,
      partial: reached === null,
    });
    start = end;
    if (reached === null) break;
  }
  return { samples, segments };
}

function segmentDistance(samples, start, end) {
  const d0 = distanceAtTime(samples, start);
  const d1 = distanceAtTime(samples, end);
  return Number.isFinite(d0) && Number.isFinite(d1) && d1 >= d0 ? d1 - d0 : null;
}

export function buildRunWorkoutLaps(activity, template) {
  const { samples, segments } = buildSegments(activity, template);
  const laps = segments.map((segment, index) => {
    const type = RUN_TYPE_MAP[String(segment.entry.type || '').toLowerCase()] || 'run';
    const distance = segmentDistance(samples, segment.start, segment.end);
    const timer = segment.plannedDuration ?? (segment.end - segment.start);
    const avgHr = meanMetric(samples, segment.start, segment.end, 'hr');
    const avgCadence = meanMetric(samples, segment.start, segment.end, 'cad', { positive: true });
    const totalCycles = avgCadence > 0 && timer > 0 ? (avgCadence * timer) / 60 : null;
    const strideLength = distance > 0 && totalCycles > 0
      ? distance / (totalCycles * 2) : null;
    const segmentSamples = samples.filter(
      (sample) => sample.elapsed >= segment.start && sample.elapsed <= segment.end,
    );
    const elevation = elevationGainLoss(segmentSamples);
    return {
      index: index + 1,
      type,
      typeLabel: RUN_INTERVAL_LABELS[type] || type,
      distance,
      timer,
      pace: distance > 0 && timer > 0 ? (timer / distance) * 1000 : null,
      avgHr,
      avgCadence,
      totalCycles,
      strideLength,
      ascent: elevation.gain,
      descent: elevation.loss,
    };
  });
  return { source: 'workout', template: template?.slug || '', laps };
}

export function buildSwimWorkoutIntervals(activity, template) {
  const { samples, segments } = buildSegments(activity, template);
  return segments.map((segment, index) => {
    const type = SWIM_TYPE_MAP[String(segment.entry.type || '').toLowerCase()] || 'swim';
    const distance = segmentDistance(samples, segment.start, segment.end);
    const timer = segment.plannedDuration ?? (segment.end - segment.start);
    return {
      index: index + 1,
      type,
      typeLabel: SWIM_INTERVAL_LABELS[type] || type,
      stroke: null,
      strokeLabel: 'Workout',
      distance,
      timer,
      pace: distance > 0 && timer > 0 ? (timer / distance) * 100 : null,
      avgHr: meanMetric(samples, segment.start, segment.end, 'hr'),
      cadence: meanMetric(samples, segment.start, segment.end, 'cad', { positive: true }),
      strokes: null,
      swolf: null,
      activeLengths: null,
      numActiveLengths: null,
    };
  });
}
