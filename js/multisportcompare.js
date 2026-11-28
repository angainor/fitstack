// Focused multisport / triathlon window: one compact overview card per leg
// (swim, T1, bike, T2, run) and one route map with a color per leg.

import { buildRunLaps, buildRunRoute } from './run.js';
import { buildSwimMap } from './swimmap.js';
import { buildSwimIntervals, buildSwimSummary, SWIM_INTERVAL_LABELS } from './swim.js';
import { buildBikeIntervalData } from './bike.js';
import { effectiveVo2max } from './vo2max.js';
import { maxHrAt } from './athlete-profile.js';
import {
  buildFocusPlots,
  focusPlotCss,
  focusPlotScript,
  numberLabel,
  paceLabel,
} from './focusplots.js';
import { DEFAULT_HR_MIN, DEFAULT_PACE_MAX } from './plot-axis.js';
import { deviceLabel } from './device.js';
import {
  displayCadence,
  escapeHtml,
  fmtCadence,
  fmtCalories,
  fmtDate,
  fmtDistance,
  fmtDistanceValue,
  fmtDuration,
  fmtElevation,
  fmtHr,
  fmtHrValue,
  fmtPaceOrSpeed,
  fmtPaceValue,
  fmtPower,
  fmtPowerValue,
  fmtSpeed,
  fmtSpeedValue,
  fmtSwimPace,
} from './format.js';

const LEG_COLORS = {
  swimming: '#1D4ED8',
  cycling: '#047857',
  running: '#DC2626',
  other: '#7C3AED',
  transition: '#94a3b8',
};

function legColor(segment) {
  if (segment.isTransition) return LEG_COLORS.transition;
  return LEG_COLORS[segment.sport] || LEG_COLORS.other;
}

function legLabel(segment, transitionIndex) {
  if (segment.isTransition) return `T${transitionIndex}`;
  if (segment.sport === 'swimming') return 'Swim';
  if (segment.sport === 'cycling') return 'Bike';
  if (segment.sport === 'running') return 'Run';
  return segment.sportLabel || 'Leg';
}

function legSubtitle(segment) {
  if (segment.isTransition) return 'Transition';
  if (segment.sport === 'swimming') {
    const pool = Number(segment.session?.poolLength);
    if (Number(segment.subSport) === 18) return 'Open-water swim';
    return Number.isFinite(pool) ? `Pool swim · ${pool} m` : 'Pool swim';
  }
  return segment.sport === 'cycling'
    ? 'Cycling'
    : (segment.sport === 'running' ? 'Running' : (segment.sportLabel || ''));
}

function legRows(segment) {
  const timer = segment.timer ?? segment.stats?.duration;
  const distance = segment.distance ?? segment.stats?.distance;
  const rows = [['Time', fmtDuration(timer)]];
  if (Number.isFinite(distance) && distance > 0) {
    rows.push(['Distance', segment.sport === 'swimming' || segment.isTransition
      ? `${Math.round(distance)} m`
      : fmtDistance(distance)]);
  }
  if (segment.sport === 'swimming') {
    if (Number.isFinite(distance) && distance > 0 && Number.isFinite(timer) && timer > 0) {
      rows.push(['Pace', `${fmtSwimPace((timer / distance) * 100)} /100 m`]);
    }
  } else if (segment.sport === 'cycling') {
    const speed = segment.session?.avgSpeed
      ?? (Number.isFinite(distance) && distance > 0 && Number.isFinite(timer) && timer > 0
        ? distance / timer : null);
    if (Number.isFinite(speed)) rows.push(['Speed', fmtSpeed(speed)]);
    if (Number.isFinite(segment.session?.avgPower)) {
      rows.push(['Avg power', fmtPower(segment.session.avgPower)]);
    }
  } else if (segment.sport === 'running') {
    const speed = segment.session?.avgSpeed
      ?? (Number.isFinite(distance) && distance > 0 && Number.isFinite(timer) && timer > 0
        ? distance / timer : null);
    if (Number.isFinite(speed)) rows.push(['Pace', fmtPaceOrSpeed(speed, 'running')]);
  }
  if (segment.sport === 'cycling' || segment.sport === 'running') {
    const ascent = Number.isFinite(segment.session?.ascent)
      ? segment.session.ascent
      : segment.stats?.elevationGain;
    rows.push(['Elev. gain', fmtElevation(ascent)]);
  }
  if (!segment.isTransition && Number.isFinite(segment.session?.avgHr)) {
    rows.push(['Avg HR', fmtHr(segment.session.avgHr)]);
  }
  return rows.map(([label, value]) => (
    `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`
  )).join('');
}

function legCards(segments) {
  let transitionIndex = 0;
  return segments.map((segment) => {
    if (segment.isTransition) transitionIndex += 1;
    const label = legLabel(segment, transitionIndex);
    const color = legColor(segment);
    return `<section class="leg${segment.isTransition ? ' is-transition' : ''}"
      style="--accent:${color}">
      <div class="leg-head">
        <span class="leg-dot" aria-hidden="true"></span>
        <h3>${escapeHtml(label)}</h3>
        <span class="leg-sub">${escapeHtml(legSubtitle(segment))}</span>
      </div>
      <dl>${legRows(segment)}</dl>
    </section>`;
  }).join('');
}

function legRoutes(segments) {
  let transitionIndex = 0;
  return segments.map((segment) => {
    if (segment.isTransition) transitionIndex += 1;
    const route = buildRunRoute({ samples: segment.samples });
    const duration = segment.timer ?? segment.stats?.duration;
    if (route.length < 2 || !Number.isFinite(duration) || duration <= 0) return null;
    return {
      activity: { name: legLabel(segment, transitionIndex) },
      color: legColor(segment),
      route,
      duration,
    };
  }).filter(Boolean);
}

const TYPE_COLORS = {
  warmup: '#f59e0b',
  swim: '#4DABF7',
  work: '#4DABF7',
  recovery: '#22c55e',
  cooldown: '#B197FC',
  rest: '#94a3b8',
  drill: '#f59e0b',
  auto: '#22d3ee',
  lap: '#94a3b8',
};

const RACE_DASHES = [[], [7, 4], [2, 3], [10, 4, 2, 4]];

function fmtMeters(meters) {
  return Number.isFinite(meters) && meters > 0 ? String(Math.round(meters)) : '—';
}

function fmtIntervalLength(meters) {
  if (!Number.isFinite(meters) || meters <= 0) return '—';
  const km = meters / 1000;
  return km >= 10 ? km.toFixed(1) : km.toFixed(2);
}

function fmtStride(value) {
  return Number.isFinite(value) ? value.toFixed(2) : '—';
}

function typeBadge(type, label) {
  return `<span class="type-badge type-${type}" style="color:${TYPE_COLORS[type] || 'currentColor'}">${escapeHtml(label)}</span>`;
}

function asLegActivity(activity, segment) {
  return {
    ...activity,
    sport: segment.sport,
    subSport: segment.subSport,
    samples: segment.samples,
    laps: segment.laps,
    session: segment.session,
    stats: segment.stats,
    poolLength: segment.session?.poolLength ?? activity.poolLength,
  };
}

function legEntries(activities, sport) {
  const entries = [];
  activities.forEach((activity, raceIndex) => {
    const segment = (activity.segments || []).find((item) => item.sport === sport);
    if (!segment) return;
    entries.push({
      activity,
      segment,
      raceIndex,
      color: legColor(segment),
      legActivity: asLegActivity(activity, segment),
    });
  });
  return entries;
}

function buildLapRows(entries, renderCells) {
  const max = Math.max(0, ...entries.map((entry) => entry.intervals.length));
  const rows = [];
  for (let index = 0; index < max; index += 1) {
    const group = entries
      .map((entry) => ({ entry, lap: entry.intervals[index] }))
      .filter((item) => item.lap);
    group.forEach(({ entry, lap }, rowIndex) => {
      const classes = [
        'activity-row',
        index % 2 === 1 ? 'lap-alt' : '',
        rowIndex === group.length - 1 ? 'lap-end' : '',
      ].filter(Boolean).join(' ');
      rows.push(`<tr class="${classes}" data-sync-row="lap-${index}">
        ${rowIndex === 0 ? `<td class="lap-num" rowspan="${group.length}">${index + 1}</td>` : ''}
        <td class="activity-cell"><span class="dot" style="background:${entry.color}"></span>${escapeHtml(entry.activity.name)}</td>
        <td class="date-cell">${escapeHtml(fmtDate(entry.activity.date))}</td>
        ${renderCells(entry, lap, index)}
      </tr>`);
    });
  }
  return rows.join('');
}

function legSection({ title, subtitle, header, summaryHeader, rows, summaryRows }) {
  return `<section class="panel leg-panel">
    <div class="leg-panel-head">
      <h2>${escapeHtml(title)}</h2>
      <p class="sub">${escapeHtml(subtitle)}</p>
    </div>
    <div class="table-wrap"><table class="interval-table">
      <thead><tr><th>Lap</th><th class="activity-cell">Activity</th><th class="date-cell">Date</th>${header}</tr></thead>
      <tbody>${rows}</tbody></table></div>
    <div class="summary-block"><h3>Summary</h3>
      <div class="table-wrap"><table class="summary-table">
        <thead><tr>${summaryHeader}</tr></thead>
        <tbody>${summaryRows}</tbody></table></div>
    </div>
  </section>`;
}

function buildSwimLegSection(activities) {
  const entries = legEntries(activities, 'swimming').map((entry) => {
    const intervals = buildSwimIntervals(entry.legActivity);
    return { ...entry, intervals, summary: buildSwimSummary(entry.legActivity) };
  }).filter((entry) => entry.intervals.length);
  if (!entries.length) return '';
  const hasPoolSwim = entries.some((entry) => !entry.summary?.isOpenWater);
  const swolfHeader = hasPoolSwim ? '<th data-col="swolf">SWOLF</th>' : '';
  const rows = buildLapRows(entries, (entry, lap) => {
    const stroke = lap.strokeLabel !== lap.typeLabel && lap.strokeLabel !== '—'
      ? `<span class="stroke">${escapeHtml(lap.strokeLabel)}</span>` : '';
    const strokes = lap.type === 'rest' ? '—'
      : (Number.isFinite(lap.strokes) ? Math.round(lap.strokes) : '—');
    return `<td data-col="type">${typeBadge(lap.type, SWIM_INTERVAL_LABELS[lap.type] || lap.type)}${stroke}</td>
      <td data-col="dist">${escapeHtml(fmtMeters(lap.distance))}</td>
      <td data-col="time">${escapeHtml(fmtDuration(lap.timer))}</td>
      <td data-col="pace">${escapeHtml(fmtSwimPace(lap.pace))}</td>
      <td data-col="strokes">${strokes}</td>
      ${hasPoolSwim ? `<td data-col="swolf">${entry.summary?.isOpenWater ? '—' : (Number.isFinite(lap.swolf) ? Math.round(lap.swolf) : '—')}</td>` : ''}
      <td data-col="hr">${escapeHtml(fmtHrValue(lap.avgHr))}</td>
      <td data-col="cadence">${Number.isFinite(lap.cadence)
        ? Math.round(displayCadence(lap.cadence, 'swimming')) : '—'}</td>`;
  });
  const summaryRows = entries.map((entry) => {
    const summary = entry.summary || {};
    const hr = entry.legActivity.stats?.avgHr ?? entry.legActivity.session?.avgHr;
    return `<tr class="summary-row">
      <td class="activity-cell"><span class="dot" style="background:${entry.color}"></span>${escapeHtml(entry.activity.name)}</td>
      <td class="date-cell">${escapeHtml(fmtDate(entry.activity.date))}</td>
      <td data-col="dist">${escapeHtml(fmtMeters(summary.distance))}</td>
      <td data-col="time">${escapeHtml(fmtDuration(summary.timer))}</td>
      <td data-col="pace">${escapeHtml(fmtSwimPace(summary.avgPace))}</td>
      <td data-col="strokes">${Number.isFinite(summary.totalStrokes) ? Math.round(summary.totalStrokes) : '—'}</td>
      ${hasPoolSwim ? `<td data-col="swolf">${summary.isOpenWater ? '—' : (Number.isFinite(summary.swolf) ? Math.round(summary.swolf) : '—')}</td>` : ''}
      <td data-col="hr">${escapeHtml(fmtHrValue(hr))}</td>
      <td data-col="cadence">${Number.isFinite(summary.avgCadence)
        ? Math.round(displayCadence(summary.avgCadence, 'swimming')) : '—'}</td>
    </tr>`;
  }).join('');
  return legSection({
    title: 'Swim intervals',
    subtitle: `Recorded laps · ${entries.length} ${entries.length === 1 ? 'race' : 'races'} · one row per race per lap`,
    header: '<th data-col="type">Type</th><th data-col="dist">Dist <span class="th-unit">[m]</span></th><th data-col="time">Time</th>'
      + '<th data-col="pace">Pace <span class="th-unit">[/100 m]</span></th><th data-col="strokes">Strokes</th>'
      + swolfHeader
      + '<th data-col="hr">HR <span class="th-unit">[bpm]</span></th><th data-col="cadence">Cadence <span class="th-unit">[spm]</span></th>',
    summaryHeader: '<th class="activity-cell">Activity</th><th class="date-cell">Date</th>'
      + '<th data-col="dist">Distance <span class="th-unit">[m]</span></th><th data-col="time">Time</th><th data-col="pace">Pace <span class="th-unit">[/100 m]</span></th>'
      + '<th data-col="strokes">Strokes</th>'
      + swolfHeader
      + '<th data-col="hr">HR <span class="th-unit">[bpm]</span></th>'
      + '<th data-col="cadence">Cadence <span class="th-unit">[spm]</span></th>',
    rows,
    summaryRows,
  });
}

function summarizeBikeIntervals(intervals) {
  let distance = 0;
  let distanceSeen = false;
  let timer = 0;
  let powerSum = 0;
  let powerTime = 0;
  let hrSum = 0;
  let hrTime = 0;
  let cadenceSum = 0;
  let cadenceTime = 0;
  for (const lap of intervals) {
    const lapDistance = Number.isFinite(lap.distance) ? lap.distance : null;
    const lapTimer = Number.isFinite(lap.timer) ? lap.timer : 0;
    if (Number.isFinite(lapDistance)) {
      distance += lapDistance;
      distanceSeen = true;
    }
    timer += lapTimer;
    if (Number.isFinite(lap.power) && lapTimer > 0) {
      powerSum += lap.power * lapTimer;
      powerTime += lapTimer;
    }
    if (Number.isFinite(lap.hr) && lapTimer > 0) {
      hrSum += lap.hr * lapTimer;
      hrTime += lapTimer;
    }
    if (Number.isFinite(lap.cadence) && lapTimer > 0) {
      cadenceSum += lap.cadence * lapTimer;
      cadenceTime += lapTimer;
    }
  }
  return {
    distance: distanceSeen ? distance : null,
    timer,
    speed: distance > 0 && timer > 0 ? distance / timer : null,
    power: powerTime > 0 ? powerSum / powerTime : null,
    hr: hrTime > 0 ? hrSum / hrTime : null,
    cadence: cadenceTime > 0 ? cadenceSum / cadenceTime : null,
  };
}

function buildBikeLegSection(activities) {
  const entries = legEntries(activities, 'cycling').map((entry) => {
    const data = buildBikeIntervalData(entry.legActivity);
    const intervals = Array.isArray(data.intervals) ? data.intervals : [];
    let total = 0;
    let seen = false;
    const cumulative = intervals.map((lap) => {
      if (Number.isFinite(lap.distance)) {
        total += lap.distance;
        seen = true;
      }
      return seen ? total : null;
    });
    return {
      ...entry,
      intervals,
      source: data.source,
      cumulative,
      summary: summarizeBikeIntervals(intervals),
    };
  }).filter((entry) => entry.intervals.length);
  if (!entries.length) return '';
  const sourceLabels = {
    auto: 'Auto-detected power intervals',
    recorded: 'Recorded laps',
    template: 'Workout intervals',
  };
  const sources = new Set(entries.map((entry) => entry.source));
  const source = sources.size === 1
    ? (sourceLabels[entries[0].source] || 'Intervals')
    : 'Recorded / auto intervals';
  const rows = buildLapRows(entries, (entry, lap, index) => {
    const speed = Number.isFinite(lap.distance) && lap.distance > 0
      && Number.isFinite(lap.timer) && lap.timer > 0
      ? lap.distance / lap.timer : null;
    return `<td data-col="cum">${escapeHtml(fmtDistanceValue(entry.cumulative[index]))}</td>
      <td data-col="type">${typeBadge(lap.type, lap.typeLabel || lap.type)}</td>
      <td data-col="time">${escapeHtml(fmtDuration(lap.timer))}</td>
      <td data-col="speed">${escapeHtml(fmtSpeedValue(speed))}</td>
      <td data-col="power">${escapeHtml(fmtPowerValue(lap.power))}</td>
      <td data-col="hr">${escapeHtml(fmtHrValue(lap.hr))}</td>
      <td data-col="cadence">${Number.isFinite(lap.cadence) ? Math.round(lap.cadence) : '—'}</td>`;
  });
  const summaryRows = entries.map((entry) => {
    const summary = entry.summary;
    return `<tr class="summary-row">
      <td class="activity-cell"><span class="dot" style="background:${entry.color}"></span>${escapeHtml(entry.activity.name)}</td>
      <td class="date-cell">${escapeHtml(fmtDate(entry.activity.date))}</td>
      <td data-col="cum">${escapeHtml(fmtDistanceValue(summary.distance))}</td>
      <td data-col="time">${escapeHtml(fmtDuration(summary.timer))}</td>
      <td data-col="speed">${escapeHtml(fmtSpeedValue(summary.speed))}</td>
      <td data-col="power">${escapeHtml(fmtPowerValue(summary.power))}</td>
      <td data-col="hr">${escapeHtml(fmtHrValue(summary.hr))}</td>
      <td data-col="cadence">${Number.isFinite(summary.cadence) ? Math.round(summary.cadence) : '—'}</td>
    </tr>`;
  }).join('');
  return legSection({
    title: 'Bike intervals',
    subtitle: `${source} · ${entries.length} ${entries.length === 1 ? 'race' : 'races'} · one row per race per lap`,
    header: '<th data-col="cum">Cum. dist <span class="th-unit">[km]</span></th><th data-col="type">Type</th><th data-col="time">Time</th>'
      + '<th data-col="speed">Speed <span class="th-unit">[km/h]</span></th><th data-col="power">Power <span class="th-unit">[W]</span></th>'
      + '<th data-col="hr">HR <span class="th-unit">[bpm]</span></th>'
      + '<th data-col="cadence">Cadence <span class="th-unit">[rpm]</span></th>',
    summaryHeader: '<th class="activity-cell">Activity</th><th class="date-cell">Date</th>'
      + '<th data-col="cum">Distance <span class="th-unit">[km]</span></th><th data-col="time">Time</th>'
      + '<th data-col="speed">Speed <span class="th-unit">[km/h]</span></th>'
      + '<th data-col="power">Power <span class="th-unit">[W]</span></th>'
      + '<th data-col="hr">HR <span class="th-unit">[bpm]</span></th>'
      + '<th data-col="cadence">Cadence <span class="th-unit">[rpm]</span></th>',
    rows,
    summaryRows,
  });
}

function summarizeRunIntervals(intervals, maxHr, vo2maxSettings) {
  let distance = 0;
  let timer = 0;
  let ascent = 0;
  let descent = 0;
  let hrSum = 0;
  let hrTime = 0;
  let cadenceSum = 0;
  let cadenceTime = 0;
  let strideSum = 0;
  let strideDistance = 0;
  for (const lap of intervals) {
    const lapDistance = Number.isFinite(lap.distance) ? lap.distance : 0;
    const lapTimer = Number.isFinite(lap.timer) ? lap.timer : 0;
    distance += lapDistance;
    timer += lapTimer;
    if (Number.isFinite(lap.ascent)) ascent += lap.ascent;
    if (Number.isFinite(lap.descent)) descent += lap.descent;
    if (Number.isFinite(lap.avgHr) && lapTimer > 0) {
      hrSum += lap.avgHr * lapTimer;
      hrTime += lapTimer;
    }
    if (Number.isFinite(lap.avgCadence) && lapTimer > 0) {
      cadenceSum += lap.avgCadence * lapTimer;
      cadenceTime += lapTimer;
    }
    if (Number.isFinite(lap.strideLength) && lapDistance > 0) {
      strideSum += lap.strideLength * lapDistance;
      strideDistance += lapDistance;
    }
  }
  const hr = hrTime > 0 ? hrSum / hrTime : null;
  const rawCadence = cadenceTime > 0 ? cadenceSum / cadenceTime : null;
  return {
    distance,
    timer,
    pace: distance > 0 && timer > 0 ? distance / timer : null,
    hr,
    cadence: displayCadence(rawCadence, 'running'),
    stride: strideDistance > 0 ? strideSum / strideDistance : null,
    vo2max: effectiveVo2max({
      distanceMeters: distance,
      durationSeconds: timer,
      avgHr: hr,
      maxHr,
      ascentM: ascent,
      descentM: descent,
      ...(vo2maxSettings || {}),
    }),
  };
}

function buildRunLegSection(activities, athleteProfile, vo2maxSettings) {
  const entries = legEntries(activities, 'running').map((entry) => {
    const result = buildRunLaps(entry.legActivity);
    const maxHr = maxHrAt(athleteProfile, entry.activity.date);
    const intervals = result.laps.map((lap) => ({
      ...lap,
      vo2max: effectiveVo2max({
        distanceMeters: lap.distance,
        durationSeconds: lap.timer,
        avgHr: lap.avgHr,
        maxHr,
        ascentM: lap.ascent,
        descentM: lap.descent,
        ...(vo2maxSettings || {}),
      }),
    }));
    let total = 0;
    let seen = false;
    const cumulative = intervals.map((lap) => {
      if (Number.isFinite(lap.distance)) {
        total += lap.distance;
        seen = true;
      }
      return seen ? total : null;
    });
    return {
      ...entry,
      intervals,
      source: result.source,
      cumulative,
      summary: summarizeRunIntervals(intervals, maxHr, vo2maxSettings),
    };
  }).filter((entry) => entry.intervals.length);
  if (!entries.length) return '';
  const hasStride = entries.some((entry) => entry.intervals.some(
    (lap) => Number.isFinite(lap.strideLength),
  ));
  const sourceLabels = { recorded: 'Recorded laps', splits: '1 km splits' };
  const sources = new Set(entries.map((entry) => entry.source));
  const source = sources.size === 1
    ? (sourceLabels[entries[0].source] || 'Intervals')
    : 'Recorded laps / splits';
  const rows = buildLapRows(entries, (entry, lap, index) => {
    const pace = Number.isFinite(lap.distance) && lap.distance > 0
      && Number.isFinite(lap.timer) && lap.timer > 0
      ? lap.distance / lap.timer : null;
    return `<td data-col="cum">${escapeHtml(fmtDistanceValue(entry.cumulative[index]))}</td>
      <td data-col="type">${typeBadge(lap.type, lap.typeLabel)}</td>
      <td data-col="dist">${escapeHtml(fmtIntervalLength(lap.distance))}</td>
      <td data-col="time">${escapeHtml(fmtDuration(lap.timer))}</td>
      <td data-col="pace">${escapeHtml(fmtPaceValue(pace))}</td>
      <td data-col="vo2max">${Number.isFinite(lap.vo2max) ? lap.vo2max.toFixed(1) : '—'}</td>
      <td data-col="hr">${Number.isFinite(lap.avgHr) ? Math.round(lap.avgHr) : '—'}</td>
      <td data-col="cadence">${Number.isFinite(lap.avgCadence) ? Math.round(displayCadence(lap.avgCadence, 'running')) : '—'}</td>
      ${hasStride ? `<td data-col="stride">${escapeHtml(fmtStride(lap.strideLength))}</td>` : ''}`;
  });
  const summaryRows = entries.map((entry) => {
    const summary = entry.summary;
    return `<tr class="summary-row">
      <td class="activity-cell"><span class="dot" style="background:${entry.color}"></span>${escapeHtml(entry.activity.name)}</td>
      <td class="date-cell">${escapeHtml(fmtDate(entry.activity.date))}</td>
      <td data-col="dist">${escapeHtml(fmtIntervalLength(summary.distance))}</td>
      <td data-col="time">${escapeHtml(fmtDuration(summary.timer))}</td>
      <td data-col="pace">${escapeHtml(fmtPaceValue(summary.pace))}</td>
      <td data-col="vo2max">${Number.isFinite(summary.vo2max) ? summary.vo2max.toFixed(1) : '—'}</td>
      <td data-col="hr">${Number.isFinite(summary.hr) ? Math.round(summary.hr) : '—'}</td>
      <td data-col="cadence">${Number.isFinite(summary.cadence) ? Math.round(summary.cadence) : '—'}</td>
      ${hasStride ? `<td data-col="stride">${escapeHtml(fmtStride(summary.stride))}</td>` : ''}
    </tr>`;
  }).join('');
  return legSection({
    title: 'Run intervals',
    subtitle: `${source} · ${entries.length} ${entries.length === 1 ? 'race' : 'races'} · one row per race per lap`,
    header: '<th data-col="cum">Cum. dist <span class="th-unit">[km]</span></th><th data-col="type">Type</th><th data-col="dist">Length <span class="th-unit">[km]</span></th>'
      + '<th data-col="time">Time</th><th data-col="pace">Pace <span class="th-unit">[/km]</span></th><th data-col="vo2max">VO2max <span class="th-unit">[mL/kg/min]</span></th>'
      + '<th data-col="hr">HR <span class="th-unit">[bpm]</span></th><th data-col="cadence">Cadence <span class="th-unit">[spm]</span></th>'
      + (hasStride ? '<th data-col="stride">Stride <span class="th-unit">[m]</span></th>' : ''),
    summaryHeader: '<th class="activity-cell">Activity</th><th class="date-cell">Date</th>'
      + '<th data-col="dist">Distance <span class="th-unit">[km]</span></th><th data-col="time">Time</th><th data-col="pace">Pace <span class="th-unit">[/km]</span></th>'
      + '<th data-col="vo2max">VO2max <span class="th-unit">[mL/kg/min]</span></th>'
      + '<th data-col="hr">HR <span class="th-unit">[bpm]</span></th><th data-col="cadence">Cadence <span class="th-unit">[spm]</span></th>'
      + (hasStride ? '<th data-col="stride">Stride <span class="th-unit">[m]</span></th>' : ''),
    rows,
    summaryRows,
  });
}

function buildJointPlots(activities, colors) {
  const series = [];
  activities.forEach((activity, raceIndex) => {
    const segments = activity.segments || [];
    const offsets = new Map();
    let raceDistance = 0;
    for (const segment of segments) {
      offsets.set(segment, raceDistance);
      const first = segment.samples?.[0];
      const last = segment.samples?.[segment.samples.length - 1];
      const span = Number.isFinite(segment.distance)
        ? segment.distance
        : (Number.isFinite(last?.dist) && Number.isFinite(first?.dist)
          ? Math.max(0, last.dist - first.dist) : 0);
      if (Number.isFinite(span) && span > 0) raceDistance += span;
    }
    for (const segment of segments) {
      if (!['swimming', 'cycling', 'running'].includes(segment.sport)) continue;
      const samples = (segment.samples || []).filter((sample) => (
        Number.isFinite(sample.t) || Number.isFinite(sample.elapsed)
      ));
      if (samples.length < 2) continue;
      const firstSample = samples[0];
      const firstElapsed = Number.isFinite(firstSample.elapsed) ? firstSample.elapsed : 0;
      const firstDist = samples.find((sample) => Number.isFinite(sample.dist))?.dist;
      const offset = offsets.get(segment) || 0;
      const plotSamples = samples.map((sample) => {
        const globalElapsed = Number.isFinite(sample.elapsed)
          ? sample.elapsed
          : (Number.isFinite(sample.t) && Number.isFinite(activity.samples?.[0]?.t)
            ? (sample.t - activity.samples[0].t) / 1000 : null);
        const localElapsed = Number.isFinite(globalElapsed)
          ? globalElapsed - firstElapsed : null;
        const localDist = Number.isFinite(sample.dist) && Number.isFinite(firstDist)
          ? Math.max(0, sample.dist - firstDist) : null;
        const globalDist = Number.isFinite(localDist) ? offset + localDist : null;
        const speed = sample.speed;
        return {
          ...sample,
          elapsed: globalElapsed,
          dist: globalDist,
          localElapsed,
          localDist,
          cadencePlot: displayCadence(sample.cad, segment.sport),
          swimPace: segment.sport === 'swimming' && Number.isFinite(speed) && speed > 0.05
            ? 100 / speed : null,
          bikeSpeed: segment.sport === 'cycling' && Number.isFinite(speed)
            ? speed * 3.6 : null,
          runPace: segment.sport === 'running' && Number.isFinite(speed) && speed > 0.05
            ? 1000 / speed : null,
        };
      });
      series.push({
        name: `${activity.name} · ${legLabel(segment, 0)}`,
        date: fmtDate(activity.date),
        color: legColor(segment),
        dash: RACE_DASHES[raceIndex % RACE_DASHES.length],
        samples: plotSamples,
        intervals: [],
      });
    }
  });
  if (!series.length) return { section: '', css: '', script: '' };
  const metrics = [
    { key: 'hr', label: 'Heart rate', short: 'HR', unit: 'bpm', plotFormat: 'integer',
      value: (sample) => sample.hr, format: numberLabel, defaultMin: DEFAULT_HR_MIN },
    { key: 'cadence', label: 'Cadence / stroke rate', short: 'Cadence', unit: '',
      plotFormat: 'integer', value: (sample) => sample.cadencePlot,
      format: numberLabel, minZero: true },
    { key: 'alt', label: 'Elevation', short: 'Elev', unit: 'm', plotFormat: 'integer',
      value: (sample) => sample.alt, format: numberLabel },
    { key: 'swimPace', label: 'Swim pace', short: 'Swim pace', unit: '/100 m',
      plotFormat: 'pace', value: (sample) => sample.swimPace,
      format: paceLabel, invert: true, defaultMax: DEFAULT_PACE_MAX,
      xTime: 'localElapsed', xDist: 'localDist' },
    { key: 'bikeSpeed', label: 'Bike speed', short: 'Bike speed', unit: 'km/h',
      plotFormat: 'decimal', value: (sample) => sample.bikeSpeed,
      format: (value) => value.toFixed(1), minZero: true,
      xTime: 'localElapsed', xDist: 'localDist' },
    { key: 'runPace', label: 'Run pace', short: 'Run pace', unit: '/km',
      plotFormat: 'pace', value: (sample) => sample.runPace,
      format: paceLabel, invert: true, defaultMax: DEFAULT_PACE_MAX,
      xTime: 'localElapsed', xDist: 'localDist' },
  ];
  return {
    section: buildFocusPlots({
      series,
      metrics,
      typeColors: {},
      colors,
      sport: 'generic',
    }),
    css: focusPlotCss(colors),
    script: focusPlotScript(),
  };
}

export function buildMultisportFocusHtml(activities, {
  dark = false,
  athleteProfile = null,
  vo2maxSettings = null,
} = {}) {
  const colors = dark ? {
    bg: '#0b0f14', panel: '#131a23', panel2: '#0f151d', border: '#222c38',
    text: '#e6edf3', muted: '#8b949e',
  } : {
    bg: '#f4f7fb', panel: '#ffffff', panel2: '#f1f5f9', border: '#e2e8f0',
    text: '#0f172a', muted: '#64748b',
  };
  const count = activities.length;
  const mapRoutes = [];
  const raceSections = activities.map((activity) => {
    const segments = Array.isArray(activity.segments) ? activity.segments : [];
    const device = deviceLabel(activity.fileId);
    const calories = fmtCalories(activity.stats?.calories);
    const race = activities.length > 1
      ? `<h2 class="race-title">${escapeHtml(activity.name)}</h2>`
      : '';
    const meta = [
      fmtDate(activity.date),
      `Total ${fmtDuration(activity.stats?.duration)}`,
      fmtDistance(activity.stats?.distance),
      calories !== '—' ? calories : null,
      device !== '—' ? device : null,
    ].filter(Boolean).join(' · ');
    mapRoutes.push(...legRoutes(segments));
    return `<section class="race">
      ${race}
      <p class="race-meta">${escapeHtml(meta)}</p>
      <div class="legs">${segments.length
        ? legCards(segments)
        : '<p class="muted">No leg sessions in this file.</p>'}</div>
    </section>`;
  }).join('');
  const map = mapRoutes.length
    ? buildSwimMap({
      swims: mapRoutes,
      dark,
      colors,
      mapId: 'multisport-map',
      title: 'Route map',
      subtitle: count === 1
        ? 'All legs on one map; colors match the overview cards.'
        : 'All routes from the selected races; colors follow the leg.',
      playback: false,
    })
    : null;
  const mapHead = map?.head || '';
  const mapCss = map?.css || '';
  const mapScript = map?.script || '';
  const mapSection = map?.section || '';
  const plot = buildJointPlots(activities, colors);
  const legSections = [
    buildSwimLegSection(activities),
    buildBikeLegSection(activities),
    buildRunLegSection(activities, athleteProfile, vo2maxSettings),
  ].filter(Boolean).join('');
  const title = count === 1
    ? `${activities[0].name} — multisport`
    : `Multisport comparison — ${count} races`;
  const heading = count === 1 ? activities[0].name : 'Multisport comparison';
  const noun = count === 1 ? 'race' : 'races';

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
${mapHead}
<style>
:root { color-scheme: ${dark ? 'dark' : 'light'}; }
* { box-sizing: border-box; }
body { margin:0; background:${colors.bg}; color:${colors.text};
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  line-height:1.45; }
.wrap { max-width:1480px; margin:0 auto; padding:32px 24px 48px; }
header { padding-bottom:18px; border-bottom:1px solid ${colors.border}; margin-bottom:22px; }
.eyebrow { margin:0; color:${colors.muted}; font-size:10px; font-weight:650;
  letter-spacing:.12em; text-transform:uppercase; }
h1 { margin:6px 0 4px; font-size:26px; letter-spacing:-.02em; }
.sub { margin:0; color:${colors.muted}; font-size:12px; }
.race { margin-bottom:26px; }
.race-title { margin:0 0 3px; font-size:18px; }
.race-meta { margin:0 0 10px; color:${colors.muted}; font-size:11px;
  font-variant-numeric:tabular-nums; }
.legs { display:grid; grid-template-columns:repeat(5,minmax(0,1fr));
  gap:10px; }
.leg { background:${colors.panel}; border:1px solid ${colors.border};
  border-left:3px solid var(--accent); border-radius:10px; padding:12px 14px; }
.leg.is-transition { background:${colors.panel2}; }
.leg-head { display:flex; align-items:baseline; gap:6px; flex-wrap:wrap; }
.leg-dot { width:8px; height:8px; border-radius:50%; background:var(--accent);
  flex:0 0 auto; }
.leg h3 { margin:0; font-size:14px; }
.leg-sub { color:${colors.muted}; font-size:9px; text-transform:uppercase;
  letter-spacing:.05em; }
.leg dl { display:grid; grid-template-columns:1fr 1fr; gap:6px 10px;
  margin:10px 0 0; }
.leg dt { color:${colors.muted}; font-size:9px; text-transform:uppercase;
  letter-spacing:.05em; }
.leg dd { margin:1px 0 0; font-size:12px; font-weight:600;
  font-variant-numeric:tabular-nums; }
.panel { margin-top:18px; padding:16px; background:${colors.panel};
  border:1px solid ${colors.border}; border-radius:12px; }
.panel h2 { margin:0 0 8px; color:${colors.muted}; font-size:12px;
  text-transform:uppercase; letter-spacing:.07em; }
.panel .sub { margin:0 0 10px; }
.swim-legend { margin-top:12px; }
.leg-panel { margin-top:22px; }
.leg-panel-head h2 { margin:0 0 3px; color:${colors.text}; font-size:17px;
  text-transform:none; letter-spacing:0; }
.leg-panel-head .sub { margin:0 0 10px; color:${colors.muted}; font-size:11px; }
.leg-panel .interval-table, .leg-panel .summary-table {
  margin-left:auto; margin-right:auto; }
.table-wrap { overflow-x:auto; }
.interval-table, .summary-table { width:max-content; border-collapse:collapse;
  font-size:11px; }
.interval-table th, .interval-table td, .summary-table th, .summary-table td {
  padding:6px 8px; text-align:right; white-space:nowrap; border-bottom:0; }
.interval-table thead th, .summary-table thead th { color:${colors.muted};
  font-size:9px; text-transform:uppercase; letter-spacing:.05em;
  border-bottom:1px solid ${colors.border}; vertical-align:top; }
.interval-table .th-unit, .summary-table .th-unit {
  display:block; margin-top:2px; color:${colors.muted}; font-size:9px;
  font-weight:400; text-transform:none; letter-spacing:0;
}
.interval-table th:first-child { text-align:center; }
.interval-table .lap-num { width:1%; text-align:center; vertical-align:middle;
  font-weight:650; border-bottom:1px solid ${colors.border}; }
.interval-table .activity-cell, .summary-table .activity-cell {
  width:1%; text-align:left; }
.interval-table .date-cell, .summary-table .date-cell { width:1%;
  text-align:left; color:${colors.muted}; }
.interval-table tbody tr.lap-alt td { background:${dark
  ? 'rgba(148,163,184,0.10)' : 'rgba(148,163,184,0.12)'}; }
.interval-table tbody tr.lap-end td { border-bottom:1px solid ${colors.border}; }
.interval-table .dot, .summary-table .dot { display:inline-block; width:8px;
  height:8px; border-radius:50%; margin-right:5px; vertical-align:1px; }
.type-badge { display:inline-block; padding:1px 5px; border:1px solid currentColor;
  border-radius:999px; font-size:9px; font-weight:600; line-height:1.5;
  white-space:nowrap; }
.stroke { display:block; margin-top:1px; color:${colors.muted}; font-size:9px; }
.summary-block { margin-top:14px; }
.summary-block h3 { margin:0 0 6px; color:${colors.muted}; font-size:12px;
  text-transform:uppercase; letter-spacing:.07em; }
.summary-table .summary-row td { background:${dark
  ? 'rgba(148,163,184,0.08)' : 'rgba(148,163,184,0.06)'}; }
.muted { color:${colors.muted}; }
${plot.css}
${mapCss}
footer { margin-top:22px; color:${colors.muted}; font-size:10px; }
@media (max-width:720px) {
  .wrap { padding:20px 14px; }
  .legs { grid-template-columns:1fr 1fr; }
}
</style></head>
<body><div class="wrap">
<header><p class="eyebrow">FitStack · Multisport</p>
<h1>${escapeHtml(heading)}</h1>
<p class="sub">${count} ${noun} · swim, T1, bike, T2, run · one route map · joint plots</p></header>
${mapSection}
${raceSections}
${plot.section}
${legSections}
<footer>Generated by FitStack · compact leg overview, joint plots and per-leg lap tables; transitions keep their times.</footer>
</div>
${mapScript}
${plot.section ? `<script>${plot.script}</script>` : ''}
</body></html>`;
}
