// Effective cycling VO2max from power and HR for cycling efforts.
// ACSM leg-cycling oxygen cost plus heart-rate reserve, on 5-minute steady
// windows or on rolling 10-minute windows.

const DEFAULT_MIN_WINDOW_SECONDS = 300;
const DEFAULT_MAX_POWER_CV = 0.08;
const DEFAULT_MAX_POWER_DRIFT = 0.03;
const DEFAULT_MAX_HR_RANGE = 15;
const DEFAULT_MIN_POWER_W = 30;
const MIN_SAMPLES = 30;
const MAX_SAMPLE_GAP_SECONDS = 10;
const VO2_REST = 3.5;

function finite(value) {
  return Number.isFinite(value);
}

function median(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

function normalizeSamples(activity) {
  const points = [];
  for (const sample of activity?.samples || []) {
    const t = Number.isFinite(Number(sample?.t))
      ? Number(sample.t)
      : Number(sample?.elapsed);
    const power = Number(sample?.power);
    const hr = Number(sample?.hr);
    if (!finite(t) || !finite(power) || power <= 0 || !finite(hr) || hr <= 0) {
      continue;
    }
    points.push({ t, power, hr });
  }
  points.sort((a, b) => a.t - b.t);
  if (points.length > 1) {
    const gaps = [];
    for (let index = 1; index < points.length; index += 1) {
      const gap = points[index].t - points[index - 1].t;
      if (gap > 0) gaps.push(gap);
    }
    gaps.sort((a, b) => a - b);
    const medianGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 0;
    // FIT sample timestamps are commonly epoch milliseconds; the test and
    // some TCX parsers use seconds. Normalize the whole series to seconds.
    const scale = Math.abs(points[0].t) > 1e11 || medianGap >= 100 ? 1000 : 1;
    if (scale !== 1) {
      for (const point of points) point.t /= scale;
    }
  }
  return points;
}

function windowStats(points, start, end) {
  let powerSum = 0;
  let powerSquareSum = 0;
  let hrSum = 0;
  let hrMin = Infinity;
  let hrMax = -Infinity;
  let maxGap = 0;
  for (let index = start; index <= end; index += 1) {
    const point = points[index];
    powerSum += point.power;
    powerSquareSum += point.power * point.power;
    hrSum += point.hr;
    hrMin = Math.min(hrMin, point.hr);
    hrMax = Math.max(hrMax, point.hr);
    if (index > start) {
      maxGap = Math.max(maxGap, point.t - points[index - 1].t);
    }
  }
  const count = end - start + 1;
  const power = powerSum / count;
  const variance = Math.max(0, powerSquareSum / count - power * power);
  const bucket = Math.max(1, Math.min(30, Math.floor(count / 4)));
  let firstPower = 0;
  let lastPower = 0;
  for (let index = start; index < start + bucket; index += 1) {
    firstPower += points[index].power;
  }
  for (let index = end - bucket + 1; index <= end; index += 1) {
    lastPower += points[index].power;
  }
  return {
    power,
    hr: hrSum / count,
    powerCv: power > 0 ? Math.sqrt(variance) / power : Infinity,
    powerDrift: power > 0
      ? Math.abs(lastPower / bucket - firstPower / bucket) / power
      : Infinity,
    hrRange: hrMax - hrMin,
    maxGap,
    count,
  };
}

function pushEffort(efforts, effort, mergeWindow = DEFAULT_MIN_WINDOW_SECONDS) {
  const previous = efforts[efforts.length - 1];
  if (previous
    && effort.start - previous.end <= mergeWindow
    && Math.abs(effort.power - previous.power) < 10) {
    efforts[efforts.length - 1] = effort;
  } else {
    efforts.push(effort);
  }
}

export function steadyCyclingEfforts(activity, {
  minDuration = DEFAULT_MIN_WINDOW_SECONDS,
  maxPowerCv = DEFAULT_MAX_POWER_CV,
  maxPowerDrift = DEFAULT_MAX_POWER_DRIFT,
  maxHrRange = DEFAULT_MAX_HR_RANGE,
} = {}) {
  const points = normalizeSamples(activity);
  if (points.length < MIN_SAMPLES) return [];
  const efforts = [];
  let start = 0;
  let lastSteady = null;

  for (let end = 0; end < points.length; end += 1) {
    while (start < end && points[end].t - points[start].t > minDuration) {
      start += 1;
    }
    const span = points[end].t - points[start].t;
    let stats = null;
    if (span >= minDuration - 1 && end - start + 1 >= MIN_SAMPLES) {
      stats = windowStats(points, start, end);
    }
    const steady = Boolean(stats)
      && stats.power >= DEFAULT_MIN_POWER_W
      && stats.powerCv <= maxPowerCv
      && stats.powerDrift <= maxPowerDrift
      && stats.hrRange <= maxHrRange
      && stats.maxGap <= MAX_SAMPLE_GAP_SECONDS;

    if (steady) {
      lastSteady = {
        start: points[end].t - minDuration,
        end: points[end].t,
        duration: minDuration,
        power: stats.power,
        hr: stats.hr,
      };
    } else if (lastSteady) {
      pushEffort(efforts, lastSteady, minDuration);
      lastSteady = null;
    }
  }
  if (lastSteady) pushEffort(efforts, lastSteady, minDuration);
  return efforts;
}

function activityAverages(activity) {
  const stats = activity?.stats || {};
  const session = activity?.session || {};
  const power = finite(stats.avgPower) ? stats.avgPower
    : finite(session.avgPower) ? session.avgPower : null;
  const hr = finite(stats.avgHr) ? stats.avgHr
    : finite(session.avgHr) ? session.avgHr : null;
  return { power, hr };
}

export function cyclingVo2maxFromAverages({
  power,
  hr,
  weightKg,
  restingHr,
  maxHr,
  correctionFactor = 1,
} = {}) {
  if (!finite(power) || power <= 0
    || !finite(hr) || hr <= 0
    || !finite(weightKg) || weightKg <= 0
    || !finite(restingHr) || restingHr <= 0
    || !finite(maxHr) || maxHr <= restingHr) {
    return null;
  }
  const hrr = (hr - restingHr) / (maxHr - restingHr);
  if (hrr < 0.35 || hrr > 0.95) return null;
  const vo2 = 10.8 * power / weightKg + 7;
  const value = VO2_REST + (vo2 - VO2_REST) / hrr;
  if (!finite(value) || value <= 0) return null;
  const factor = finite(correctionFactor) ? correctionFactor : 1;
  return value * factor;
}

export function cyclingVo2maxWindows(activity, {
  weightKg,
  restingHr,
  maxHr,
  correctionFactor = 1,
  startAfterSeconds = 900,
  stepSeconds = 60,
  lengths = [600],
} = {}) {
  const empty = lengths.map((seconds) => ({
    seconds, count: 0, mean: null, min: null, max: null,
  }));
  const points = normalizeSamples(activity);
  if (points.length < 2
    || !finite(weightKg) || weightKg <= 0
    || !finite(restingHr) || restingHr <= 0
    || !finite(maxHr) || maxHr <= restingHr) {
    return empty;
  }
  const factor = finite(correctionFactor) ? correctionFactor : 1;
  const firstStart = points[0].t + startAfterSeconds;
  const lastTime = points[points.length - 1].t;

  return lengths.map((seconds) => {
    const values = [];
    let index = 0;
    for (let start = firstStart; start + seconds <= lastTime; start += stepSeconds) {
      while (index < points.length && points[index].t < start) index += 1;
      let end = index;
      let powerSum = 0;
      let hrSum = 0;
      let count = 0;
      while (end < points.length && points[end].t <= start + seconds) {
        powerSum += points[end].power;
        hrSum += points[end].hr;
        count += 1;
        end += 1;
      }
      if (count < 30) continue;
      const power = powerSum / count;
      const hr = hrSum / count;
      const hrr = (hr - restingHr) / (maxHr - restingHr);
      if (hrr < 0.35 || hrr > 0.95) continue;
      const vo2 = 10.8 * power / weightKg + 7;
      const value = VO2_REST + (vo2 - VO2_REST) / hrr;
      if (finite(value) && value > 0) values.push(value * factor);
    }
    if (!values.length) {
      return { seconds, count: 0, mean: null, min: null, max: null };
    }
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    return {
      seconds,
      count: values.length,
      mean,
      min: Math.min(...values),
      max: Math.max(...values),
    };
  });
}

export function estimateCyclingVo2max(activity, {
  weightKg,
  restingHr,
  maxHr,
  correctionFactor = 1,
  minDuration = DEFAULT_MIN_WINDOW_SECONDS,
  maxPowerCv = DEFAULT_MAX_POWER_CV,
  maxHrRange = DEFAULT_MAX_HR_RANGE,
} = {}) {
  const efforts = steadyCyclingEfforts(activity, {
    minDuration, maxPowerCv, maxHrRange,
  });
  const result = {
    acsm: null,
    efforts,
    acsmEfforts: [],
    average: null,
    acsmSource: null,
    reasons: {},
  };
  if (!finite(weightKg) || weightKg <= 0) {
    result.reasons.acsm = 'Add body weight in Athlete';
    return result;
  }
  if (!finite(maxHr) || maxHr <= 0) {
    result.reasons.acsm = 'Add max HR in Athlete';
    return result;
  }

  const factor = finite(correctionFactor) ? correctionFactor : 1;
  if (!efforts.length) {
    const average = activityAverages(activity);
    result.average = average;
    if (!finite(restingHr) || restingHr <= 0 || maxHr <= restingHr) {
      result.reasons.acsm = 'Add resting HR in Athlete';
    } else if (!finite(average.power) || average.power <= 0
      || !finite(average.hr) || average.hr <= 0) {
      result.reasons.acsm = 'No steady window and no session average power/HR';
    } else {
      const hrr = (average.hr - restingHr) / (maxHr - restingHr);
      if (hrr < 0.35 || hrr > 0.95) {
        result.reasons.acsm = 'Session average is outside the aerobic HR range';
      } else {
        const vo2 = 10.8 * average.power / weightKg + 7;
        const value = VO2_REST + (vo2 - VO2_REST) / hrr;
        if (finite(value) && value > 0) {
          result.acsm = value * factor;
          result.acsmSource = 'average';
        } else {
          result.reasons.acsm = 'No usable session average';
        }
      }
    }
    return result;
  }

  if (finite(restingHr) && restingHr > 0 && maxHr > restingHr) {
    const estimates = [];
    for (const effort of efforts) {
      const hrr = (effort.hr - restingHr) / (maxHr - restingHr);
      if (hrr < 0.35 || hrr > 0.95) continue;
      const vo2 = 10.8 * effort.power / weightKg + 7;
      const value = VO2_REST + (vo2 - VO2_REST) / hrr;
      if (finite(value) && value > 0) {
        estimates.push({ value, effort });
      }
    }
    if (estimates.length) {
      estimates.sort((a, b) => b.effort.power - a.effort.power);
      const used = estimates.slice(0, Math.max(1, Math.ceil(estimates.length / 2)));
      result.acsm = median(used.map((entry) => entry.value)) * factor;
      result.acsmSource = 'steady';
      result.acsmEfforts = used.map((entry) => entry.effort);
    } else {
      result.reasons.acsm = 'No steady effort in the aerobic HR range';
    }
  } else {
    result.reasons.acsm = 'Add resting HR in Athlete';
  }

  return result;
}
