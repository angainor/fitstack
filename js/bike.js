// Bike comparison helpers: recorded workout intervals and auto-detected
// power intervals for indoor SMART sessions.

const AUTO_BIN_SECONDS = 5;
const AUTO_SMOOTH_RADIUS = 3; // 30 s
const AUTO_CHANGE_WINDOW = 12; // 60 s before/after
const AUTO_MIN_CHANGE_W = 15;
const AUTO_MIN_SEPARATION = 18; // 90 s
const AUTO_MIN_INTERVAL = 45; // seconds
const AUTO_MERGE_W = 12;

export function isBikeActivity(activity) {
  return activity?.sport === 'cycling' || activity?.sport === 'e_biking';
}

function recordedIntervals(activity) {
  return (activity?.laps || [])
    .filter((lap) => Number.isFinite(lap.timer) && lap.timer > 0)
    .map((lap, index) => ({
      index: index + 1,
      type: 'lap',
      typeLabel: 'Lap',
      source: 'recorded',
      timer: lap.timer,
      distance: Number.isFinite(lap.distance) ? lap.distance : null,
      power: Number.isFinite(lap.avgPower) ? lap.avgPower : null,
      hr: Number.isFinite(lap.avgHr) ? lap.avgHr : null,
      cadence: Number.isFinite(lap.avgCadence) ? lap.avgCadence : null,
    }));
}

function powerSamples(activity) {
  return (activity?.samples || [])
    .filter((sample) => Number.isFinite(sample.elapsed) && Number.isFinite(sample.power))
    .sort((a, b) => a.elapsed - b.elapsed);
}

function buildBins(samples, duration) {
  const count = Math.max(0, Math.ceil(duration / AUTO_BIN_SECONDS));
  if (!count) return [];
  const sums = new Float64Array(count);
  const counts = new Uint32Array(count);
  for (const sample of samples) {
    const index = Math.min(count - 1, Math.floor(sample.elapsed / AUTO_BIN_SECONDS));
    if (index < 0) continue;
    sums[index] += sample.power;
    counts[index] += 1;
  }
  const bins = new Array(count).fill(null);
  for (let i = 0; i < count; i += 1) {
    if (counts[i]) bins[i] = sums[i] / counts[i];
  }
  for (let i = 1; i < count; i += 1) {
    if (bins[i] === null && bins[i - 1] !== null) bins[i] = bins[i - 1];
  }
  for (let i = count - 2; i >= 0; i -= 1) {
    if (bins[i] === null && bins[i + 1] !== null) bins[i] = bins[i + 1];
  }
  return bins;
}

function smoothBins(bins) {
  return bins.map((_, index) => {
    const from = Math.max(0, index - AUTO_SMOOTH_RADIUS);
    const to = Math.min(bins.length, index + AUTO_SMOOTH_RADIUS + 1);
    let sum = 0;
    let count = 0;
    for (let i = from; i < to; i += 1) {
      if (bins[i] === null) continue;
      sum += bins[i];
      count += 1;
    }
    return count ? sum / count : null;
  });
}

function summarizeSegment(samples, start, end, index) {
  let powerSum = 0;
  let powerCount = 0;
  let hrSum = 0;
  let hrCount = 0;
  let cadenceSum = 0;
  let cadenceCount = 0;
  let minDistance = Infinity;
  let maxDistance = -Infinity;

  for (const sample of samples) {
    if (sample.elapsed < start || sample.elapsed >= end) continue;
    if (Number.isFinite(sample.power)) {
      powerSum += sample.power;
      powerCount += 1;
    }
    if (Number.isFinite(sample.hr)) {
      hrSum += sample.hr;
      hrCount += 1;
    }
    if (Number.isFinite(sample.cad)) {
      cadenceSum += sample.cad;
      cadenceCount += 1;
    }
    if (Number.isFinite(sample.dist)) {
      minDistance = Math.min(minDistance, sample.dist);
      maxDistance = Math.max(maxDistance, sample.dist);
    }
  }

  if (!powerCount) return null;
  return {
    index,
    type: 'auto',
    typeLabel: 'Auto',
    source: 'auto',
    start,
    end,
    timer: end - start,
    distance: maxDistance >= minDistance ? maxDistance - minDistance : null,
    power: powerSum / powerCount,
    hr: hrCount ? hrSum / hrCount : null,
    cadence: cadenceCount ? cadenceSum / cadenceCount : null,
  };
}

/**
 * Detect indoor workout intervals from power. The detector smooths 5 s bins,
 * looks for changes in the 60 s mean before/after each point, and keeps local
 * maxima separated by at least 90 s. Adjacent segments with nearly the same
 * power are merged so pedal noise does not create micro-intervals.
 */
export function detectPowerIntervals(activity) {
  const samples = powerSamples(activity);
  if (samples.length < 120) return [];
  const duration = samples[samples.length - 1].elapsed;
  if (!(duration >= 300)) return [];

  const bins = buildBins(samples, duration);
  if (bins.length < AUTO_CHANGE_WINDOW * 2 + 2) return [];
  const smooth = smoothBins(bins);

  const scores = new Array(smooth.length).fill(0);
  for (let i = AUTO_CHANGE_WINDOW; i < smooth.length - AUTO_CHANGE_WINDOW; i += 1) {
    let left = 0;
    let right = 0;
    for (let j = i - AUTO_CHANGE_WINDOW; j < i; j += 1) left += smooth[j];
    for (let j = i; j < i + AUTO_CHANGE_WINDOW; j += 1) right += smooth[j];
    scores[i] = Math.abs(right - left) / AUTO_CHANGE_WINDOW;
  }

  const candidates = [];
  for (let i = 2; i < scores.length - 2; i += 1) {
    if (scores[i] >= scores[i - 1] && scores[i] >= scores[i + 1]
      && scores[i] > AUTO_MIN_CHANGE_W) {
      candidates.push({ index: i, score: scores[i] });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const candidate of candidates) {
    if (picked.every((entry) => Math.abs(entry.index - candidate.index) >= AUTO_MIN_SEPARATION)) {
      picked.push(candidate);
    }
  }
  if (!picked.length) return [];
  picked.sort((a, b) => a.index - b.index);

  const boundaries = [0, ...picked.map((entry) => entry.index * AUTO_BIN_SECONDS), duration];
  const ranges = [];
  for (let i = 0; i < boundaries.length - 1; i += 1) {
    const start = boundaries[i];
    const end = boundaries[i + 1];
    if (end - start < 1) continue;
    ranges.push({ start, end });
  }

  let intervals = ranges
    .map((range, index) => summarizeSegment(samples, range.start, range.end, index + 1))
    .filter(Boolean);

  // Merge neighboring runs that differ by less than ~12 W.
  const merged = [];
  for (const interval of intervals) {
    const previous = merged[merged.length - 1];
    if (previous && Math.abs(previous.power - interval.power) < AUTO_MERGE_W) {
      const combined = summarizeSegment(
        samples,
        previous.start,
        interval.end,
        merged.length,
      );
      if (combined) merged[merged.length - 1] = combined;
    } else {
      merged.push(interval);
    }
  }

  // Merge a too-short first/last segment into its neighbor.
  while (merged.length > 1 && merged[0].timer < AUTO_MIN_INTERVAL) {
    const tail = merged.shift();
    const combined = summarizeSegment(samples, tail.start, merged[0].end, 1);
    if (combined) merged[0] = combined;
  }
  while (merged.length > 1 && merged[merged.length - 1].timer < AUTO_MIN_INTERVAL) {
    const tail = merged.pop();
    const combined = summarizeSegment(
      samples,
      merged[merged.length - 1].start,
      tail.end,
      merged.length,
    );
    if (combined) merged[merged.length - 1] = combined;
  }

  if (merged.length < 2) return [];
  return merged.map((interval, index) => ({ ...interval, index: index + 1 }));
}

const TEMPLATE_TYPE_LABELS = {
  warmup: 'Warmup',
  work: 'Work',
  recovery: 'Recovery',
  cooldown: 'Cooldown',
  rest: 'Rest',
};

function summarizeTemplateInterval(samples, start, end, entry, index, template) {
  let powerSum = 0;
  let powerCount = 0;
  let hrSum = 0;
  let hrCount = 0;
  let cadenceSum = 0;
  let cadenceCount = 0;
  let minDistance = Infinity;
  let maxDistance = -Infinity;
  for (const sample of samples) {
    if (sample.elapsed < start || sample.elapsed >= end) continue;
    if (Number.isFinite(sample.power)) {
      powerSum += sample.power;
      powerCount += 1;
    }
    if (Number.isFinite(sample.hr)) {
      hrSum += sample.hr;
      hrCount += 1;
    }
    if (Number.isFinite(sample.cad)) {
      cadenceSum += sample.cad;
      cadenceCount += 1;
    }
    if (Number.isFinite(sample.dist)) {
      minDistance = Math.min(minDistance, sample.dist);
      maxDistance = Math.max(maxDistance, sample.dist);
    }
  }
  return {
    index: index + 1,
    type: entry.type,
    typeLabel: TEMPLATE_TYPE_LABELS[entry.type] || 'Work',
    source: 'template',
    templateSlug: template.slug,
    templateName: template.name,
    start,
    end,
    timer: Number(entry.duration) > 0 ? Number(entry.duration) : end - start,
    distance: maxDistance >= minDistance ? maxDistance - minDistance : null,
    power: powerCount ? powerSum / powerCount : null,
    hr: hrCount ? hrSum / hrCount : null,
    cadence: cadenceCount ? cadenceSum / cadenceCount : null,
  };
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

function expandTemplateEntries(entries, output = []) {
  for (const entry of entries) {
    if (entry?.type === 'repeat') {
      const repeat = Number(entry.repeat);
      const nested = Array.isArray(entry.intervals) ? entry.intervals : [];
      if (!(repeat > 0)) continue;
      for (let i = 0; i < repeat; i += 1) {
        expandTemplateEntries(nested, output);
      }
    } else {
      output.push(entry);
    }
  }
  return output;
}

export function buildTemplateIntervals(activity, template) {
  const entries = Array.isArray(template?.intervals) ? template.intervals : [];
  const expanded = expandTemplateEntries(entries);
  if (!expanded.length) return [];
  const samples = (activity?.samples || [])
    .filter((sample) => Number.isFinite(sample.elapsed))
    .sort((a, b) => a.elapsed - b.elapsed);
  const intervals = [];
  const lastElapsed = samples.length ? samples[samples.length - 1].elapsed : 0;
  let start = 0;
  for (const entry of expanded) {
    const duration = Number(entry?.duration);
    if (duration > 0) {
      intervals.push(summarizeTemplateInterval(
        samples, start, start + duration, entry, intervals.length, template,
      ));
      start += duration;
      continue;
    }
    const distance = Number(entry?.distance);
    if (!(distance > 0)) continue;
    const from = distanceAtTime(samples, start);
    if (!Number.isFinite(from)) break;
    const reached = timeAtDistance(samples, from + distance);
    const end = reached === null ? lastElapsed : reached;
    if (!(end > start)) break;
    intervals.push(summarizeTemplateInterval(
      samples, start, end, entry, intervals.length, template,
    ));
    start = end;
    if (reached === null) break;
  }
  return intervals;
}

export function buildBikeIntervalData(activity, { template = null } = {}) {
  const templateIntervals = buildTemplateIntervals(activity, template);
  if (templateIntervals.length) {
    return {
      source: 'template',
      template: template.slug,
      intervals: templateIntervals,
    };
  }

  const recorded = recordedIntervals(activity);
  const name = `${activity?.name || ''} ${activity?.sourceName || ''}`;
  const smart = /smart/i.test(name);
  const canDetect = smart || recorded.length <= 1;
  if (canDetect) {
    const auto = detectPowerIntervals(activity);
    if (auto.length >= 2) return { source: 'auto', intervals: auto };
  }
  return {
    source: recorded.length ? 'recorded' : 'none',
    intervals: recorded,
  };
}

/** Backwards-compatible array accessor used by the main app. */
export function buildBikeIntervals(activity) {
  return buildBikeIntervalData(activity).intervals;
}
