// Swim-set analysis: use FIT laps, drop rest and drill laps, and group the
// remaining laps by distance and stroke.

export const SWIM_STROKE_LABELS = {
  0: 'Freestyle',
  1: 'Backstroke',
  2: 'Breaststroke',
  3: 'Butterfly',
  4: 'Drill',
  5: 'Mixed',
  6: 'IM',
};

export const SWIM_STROKE_OPTIONS = [
  { value: '0', label: 'Freestyle' },
  { value: '1', label: 'Backstroke' },
  { value: '2', label: 'Breaststroke' },
  { value: '3', label: 'Butterfly' },
  { value: '5', label: 'Mixed' },
  { value: '6', label: 'IM' },
];

export const SWIM_INTERVAL_LABELS = {
  warmup: 'Warmup',
  swim: 'Swim',
  drill: 'Drill',
  recovery: 'Recovery',
  rest: 'Rest',
  cooldown: 'Cooldown',
};

export const SWIM_INTERVAL_ORDER = [
  'warmup', 'swim', 'drill', 'recovery', 'rest', 'cooldown',
];

export function isSwimActivity(activity) {
  if (activity?.sport === 'multisport') return false;
  return activity?.sport === 'swimming'
    || (activity?.laps || []).some((lap) => Number.isFinite(lap.swimStroke));
}

/** Classify one FIT lap for the focus window's all-intervals table. */
export function swimIntervalType(lap) {
  const intensity = Number.isFinite(lap?.intensity) ? lap.intensity : null;
  if (!Number.isFinite(lap?.distance) || lap.distance <= 0 || intensity === 1) {
    return 'rest';
  }
  if (lap.swimStroke === 4) return 'drill';
  if (intensity === 2) return 'warmup';
  if (intensity === 3) return 'cooldown';
  if (intensity === 4) return 'recovery';
  return 'swim';
}

/**
 * One entry per FIT lap, including rest and drill, for the side-by-side
 * all-intervals table. Paces are seconds per 100 m.
 */
export function buildSwimIntervals(activity) {
  return (activity?.laps || []).map((lap, index) => {
    const type = swimIntervalType(lap);
    const distance = Number.isFinite(lap.distance) ? lap.distance : null;
    const timer = Number.isFinite(lap.timer)
      ? lap.timer
      : (Number.isFinite(lap.elapsed) ? lap.elapsed : null);
    const strokes = Number.isFinite(lap.totalCycles) ? lap.totalCycles : null;
    const activeLengths = Number.isFinite(lap.numActiveLengths)
      ? lap.numActiveLengths
      : null;
    const pace = distance > 0 && timer > 0 ? (timer / distance) * 100 : null;
    const swolf = type !== 'rest' && type !== 'drill'
      && activeLengths > 0 && timer > 0
      ? (timer + (strokes || 0)) / activeLengths
      : null;
    const cadence = timer > 0
      ? (Number.isFinite(lap.avgCadence) && lap.avgCadence > 0
        ? lap.avgCadence
        : (Number.isFinite(lap.totalCycles) && lap.totalCycles > 0
          ? (lap.totalCycles / timer) * 60
          : null))
      : null;
    const stroke = Number.isFinite(lap.swimStroke) ? lap.swimStroke : null;
    const strokeLabel = SWIM_STROKE_LABELS[stroke]
      || (type === 'rest' ? 'Rest' : '—');

    return {
      index: index + 1,
      type,
      typeLabel: SWIM_INTERVAL_LABELS[type],
      stroke,
      strokeLabel,
      distance,
      timer,
      pace,
      strokes,
      activeLengths,
      swolf,
      cadence,
      avgHr: Number.isFinite(lap.avgHr) ? lap.avgHr : null,
    };
  });
}

function mean(values) {
  if (!values.length) return null;
  return values.reduce((total, value) => total + value, 0) / values.length;
}

/**
 * Whole-activity swim metrics for the main table.
 *
 * Pool distance is the sum of the laps; open-water distance falls back to the
 * recorded/GPS distance. Stroke, SWOLF and strokes-per-length use non-drill
 * laps so drills do not make the averages look artificially efficient. Average
 * pace uses the non-drill intervals, not total session time, so rest and drill
 * time do not inflate it.
 */
export function buildSwimSummary(activity) {
  if (activity?.summaryOnly && activity.swimSummary) return activity.swimSummary;
  const laps = activity?.laps || [];
  const distanceLaps = laps.filter(
    (lap) => Number.isFinite(lap.distance) && lap.distance > 0,
  );
  const nonDrill = distanceLaps.filter(
    (lap) => lap.swimStroke !== 4 && Number.isFinite(lap.timer) && lap.timer > 0,
  );
  const poolLaps = distanceLaps.some(
    (lap) => Number.isFinite(lap.swimStroke) || Number.isFinite(lap.numActiveLengths),
  );
  const recordedDistance = Number.isFinite(activity?.stats?.distance)
    ? activity.stats.distance
    : null;
  const lapDistance = distanceLaps.length
    ? distanceLaps.reduce((total, lap) => total + lap.distance, 0)
    : null;
  const session = activity?.session || {};
  const isOpenWater = Number(session.subSport) === 18 || Number(activity?.subSport) === 18;
  const distance = isOpenWater
    ? (recordedDistance ?? lapDistance)
    : ((Number.isFinite(activity?.poolLength) || poolLaps)
      ? (lapDistance ?? recordedDistance)
      : (recordedDistance ?? lapDistance));

  const timer = Number.isFinite(session.timer)
    ? session.timer
    : (Number.isFinite(activity?.stats?.duration) ? activity.stats.duration : null);

  const lapStrokes = nonDrill.reduce(
    (total, lap) => total + (Number.isFinite(lap.totalCycles) ? lap.totalCycles : 0),
    0,
  );
  const totalStrokes = Number.isFinite(session.totalCycles)
    ? session.totalCycles
    : (lapStrokes || null);
  const lapActiveLengths = nonDrill.reduce(
    (total, lap) => total + (Number.isFinite(lap.numActiveLengths) ? lap.numActiveLengths : 0),
    0,
  );
  const activeLengths = lapActiveLengths
    || (Number.isFinite(session.numActiveLengths) ? session.numActiveLengths : null);
  const strokesForLengths = lapStrokes || totalStrokes;
  const lapTimer = nonDrill.reduce(
    (total, lap) => total + (Number.isFinite(lap.timer) ? lap.timer : 0),
    0,
  );
  const avgStrokePerLength = activeLengths && strokesForLengths
    ? strokesForLengths / activeLengths
    : null;
  const swolf = activeLengths && lapActiveLengths
    ? (lapTimer + (strokesForLengths || 0)) / activeLengths
    : (activeLengths && timer && strokesForLengths
      ? (timer + strokesForLengths) / activeLengths
      : null);
  const intervalDistance = nonDrill.reduce(
    (total, lap) => total + lap.distance,
    0,
  );
  const intervalTimer = nonDrill.reduce(
    (total, lap) => total + lap.timer,
    0,
  );
  const avgPace = !isOpenWater && intervalDistance > 0 && intervalTimer > 0
    ? (intervalTimer / intervalDistance) * 100
    : (distance > 0 && timer > 0 ? (timer / distance) * 100 : null);
  const avgCadence = lapTimer > 0 && lapStrokes > 0
    ? (lapStrokes / lapTimer) * 60
    : null;

  return {
    distance,
    timer,
    totalStrokes,
    activeLengths,
    avgPace,
    avgCadence,
    avgStrokePerLength,
    swolf: isOpenWater ? null : swolf,
    isOpenWater,
  };
}

/**
 * Return one entry per distance/stroke group.
 * `stroke` filters to a single stroke (string or number); null means all.
 * Paces are seconds per 100 m.
 */
export function buildSwimGroups(activity, stroke = null) {
  const groups = new Map();

  for (const lap of activity?.laps || []) {
    const distance = lap.distance;
    const timer = lap.timer;
    const strokeValue = lap.swimStroke;

    if (!Number.isFinite(distance) || distance <= 0) continue;
    if (!Number.isFinite(timer) || timer <= 0) continue;
    if (strokeValue === 4) continue; // drill
    if (stroke !== null && stroke !== undefined) {
      if (!Number.isFinite(strokeValue) || strokeValue !== Number(stroke)) continue;
    }

    const roundedDistance = Math.round(distance);
    const key = `${roundedDistance}|${Number.isFinite(strokeValue) ? strokeValue : 'unknown'}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        distance: roundedDistance,
        stroke: Number.isFinite(strokeValue) ? strokeValue : null,
        strokeLabel: SWIM_STROKE_LABELS[strokeValue] || 'Unknown',
        paces: [],
        heartRates: [],
      };
      groups.set(key, group);
    }
    group.paces.push((timer / distance) * 100);
    if (Number.isFinite(lap.avgHr) && lap.avgHr > 0) {
      group.heartRates.push(lap.avgHr);
    }
  }

  return [...groups.values()].map((group) => {
    const paces = [...group.paces].sort((a, b) => a - b);
    const middle = Math.floor(paces.length / 2);
    const median = paces.length % 2 === 0
      ? (paces[middle - 1] + paces[middle]) / 2
      : paces[middle];
    return {
      distance: group.distance,
      stroke: group.stroke,
      strokeLabel: group.strokeLabel,
      count: paces.length,
      best: paces[0],
      median,
      average: mean(paces),
      avgHr: mean(group.heartRates),
    };
  }).sort((a, b) => (
    a.distance - b.distance || a.strokeLabel.localeCompare(b.strokeLabel)
  ));
}
