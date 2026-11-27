// Self-contained run-comparison window for 2–4 activities.

import {
  activityDuration,
  buildRunLaps,
  buildRunRoute,
  RUN_INTERVAL_LABELS,
  RUN_INTERVAL_ORDER,
} from './run.js';
import {
  displayCadence,
  escapeHtml,
  fmtDate,
  fmtDistance,
  fmtDuration,
  fmtElevation,
  fmtPaceOrSpeed,
} from './format.js';
import {
  buildFocusPlots,
  focusPlotCss,
  focusPlotScript,
  intervalsWithTimes,
  numberLabel,
  paceLabel,
} from './focusplots.js';
import {
  DEFAULT_CADENCE_MIN,
  DEFAULT_HR_MIN,
  DEFAULT_PACE_MAX,
} from './plot-axis.js';
import { buildRunWorkoutLaps } from './workout-intervals.js';

const RUN_TYPE_COLORS = {
  warmup: '#38bdf8',
  run: '#22c55e',
  rest: '#94a3b8',
  cooldown: '#fb7185',
  recovery: '#a78bfa',
};

export function buildRunCompareHtml(activities, {
  dark = false,
  palette = [],
  templates = [],
  attachments = {},
} = {}) {
  const runs = activities.map((activity, index) => {
    const entry = palette.length ? palette[index % palette.length] : null;
    const activityKey = activity.sourceName || activity.name || activity.id;
    const wantedSlug = attachments[activityKey] || '';
    const template = templates.find((candidate) => candidate.slug === wantedSlug) || null;
    const workout = template ? buildRunWorkoutLaps(activity, template) : null;
    const laps = workout?.laps?.length ? workout : buildRunLaps(activity);
    return {
      activity,
      activityKey,
      templateSlug: template?.slug || '',
      templateName: template?.name || '',
      color: entry?.color || activity.color || '#4DABF7',
      dash: [...(entry?.dash || activity.dash || [])],
      laps,
      duration: activityDuration(activity) ?? activity.stats?.duration ?? 0,
      route: buildRunRoute(activity),
    };
  });
  const colors = dark ? {
    bg: '#0b0f14',
    panel: '#131a23',
    panel2: '#0f151d',
    border: '#222c38',
    text: '#e6edf3',
    muted: '#8b949e',
  } : {
    bg: '#f4f7fb',
    panel: '#ffffff',
    panel2: '#f1f5f9',
    border: '#e2e8f0',
    text: '#0f172a',
    muted: '#64748b',
  };
  const maxTime = Math.max(0, ...runs.map((run) => run.duration));
  const sliderMax = Math.max(1, Math.round(maxTime));
  const sourceLabel = (result) => {
    if (result.source === 'workout') return 'workout intervals';
    if (result.source === 'recorded') return 'recorded laps';
    return '1 km splits';
  };
  const runDistance = (run) => (
    Number.isFinite(run.activity.stats?.distance)
      ? run.activity.stats.distance
      : run.laps.laps.reduce(
        (total, lap) => total + (Number.isFinite(lap.distance) ? lap.distance : 0),
        0,
      )
  );
  const longestRun = runs.reduce((best, run) => (
    runDistance(run) > runDistance(best) ? run : best
  ), runs[0]);
  let cumulative = 0;
  const cumulativeDistances = longestRun.laps.laps.map((lap) => {
    cumulative += Number.isFinite(lap.distance) ? lap.distance : 0;
    return cumulative;
  });

  const fmtIntervalLength = (meters) => {
    if (!Number.isFinite(meters) || meters <= 0) return '—';
    if (meters < 1000) return `${Math.round(meters)} m`;
    return `${(meters / 1000).toFixed(2)} km`;
  };
  const allLaps = runs.flatMap((run) => run.laps.laps);
  const intervalCounts = new Map(RUN_INTERVAL_ORDER.map((type) => [type, 0]));
  for (const lap of allLaps) {
    intervalCounts.set(lap.type, (intervalCounts.get(lap.type) || 0) + 1);
  }
  const intervalFilters = RUN_INTERVAL_ORDER.map((type) => {
    const count = intervalCounts.get(type) || 0;
    const disabled = count === 0 ? ' disabled' : '';
    return `<label class="type-filter${count === 0 ? ' is-empty' : ''}">
      <input type="checkbox" data-interval-filter="${type}"${count ? ' checked' : ''}${disabled}>
      <span class="type-dot type-${type}"></span>
      <span>${escapeHtml(RUN_INTERVAL_LABELS[type])}</span>
      <span class="type-count">${count}</span>
    </label>`;
  }).join('');
  const fmtStride = (value) => (
    Number.isFinite(value) ? `${value.toFixed(2)} m` : '—'
  );
  const dataNumber = (value) => (Number.isFinite(value) ? value : '');
  const hasStride = runs.some((run) => run.laps.laps.some(
    (lap) => Number.isFinite(lap.strideLength),
  ));
  const intervalColumns = [
    ['cum', 'Cum. dist'],
    ['type', 'Type'],
    ['dist', 'Length'],
    ['time', 'Time'],
    ['pace', 'Pace'],
    ['hr', 'HR'],
    ['cadence', 'Cadence'],
    ...(hasStride ? [['stride', 'Stride']] : []),
  ];
  const runColumnCount = intervalColumns.length - 1;
  const columnFilters = intervalColumns.map(([key, label]) => (
    `<label class="column-filter"><input type="checkbox" data-column-filter="${key}" checked> ${label}</label>`
  )).join('');

  const lapValueCell = (lap, col, value) => {
    if (!lap) return `<td class="muted" data-col="${col}">—</td>`;
    return `<td data-col="${col}" data-lap-type="${lap.type}">
      <span class="lap-value">${escapeHtml(value)}</span><span class="lap-off">—</span></td>`;
  };
  const lapTypeCell = (lap, runIndex) => {
    if (!lap) return '<td class="muted" data-col="type">—</td>';
    return `<td data-col="type" data-lap-type="${lap.type}" data-run="${runIndex}"
      data-distance="${dataNumber(lap.distance)}" data-timer="${dataNumber(lap.timer)}"
      data-hr="${dataNumber(lap.avgHr)}" data-cadence="${dataNumber(lap.avgCadence)}"
      data-stride="${dataNumber(lap.strideLength)}">
      <span class="type-badge type-${lap.type}">${escapeHtml(lap.typeLabel)}</span></td>`;
  };
  const lapCells = (lap, runIndex) => {
    if (!lap) {
      return `${lapTypeCell(null, runIndex)}
        ${lapValueCell(null, 'dist', '—')}
        ${lapValueCell(null, 'time', '—')}
        ${lapValueCell(null, 'pace', '—')}
        ${lapValueCell(null, 'hr', '—')}
        ${lapValueCell(null, 'cadence', '—')}
        ${hasStride ? lapValueCell(null, 'stride', '—') : ''}`;
    }
    const timer = Number.isFinite(lap.timer) ? fmtDuration(lap.timer) : '—';
    const pace = lap.distance > 0 && lap.timer > 0
      ? fmtPaceOrSpeed(lap.distance / lap.timer, 'running')
      : '—';
    const hr = Number.isFinite(lap.avgHr) ? Math.round(lap.avgHr) : '—';
    const cadence = Number.isFinite(lap.avgCadence)
      ? Math.round(displayCadence(lap.avgCadence, 'running'))
      : '—';
    const stride = fmtStride(lap.strideLength);
    return `${lapTypeCell(lap, runIndex)}
      ${lapValueCell(lap, 'dist', fmtIntervalLength(lap.distance))}
      ${lapValueCell(lap, 'time', timer)}
      ${lapValueCell(lap, 'pace', pace)}
      ${lapValueCell(lap, 'hr', hr)}
      ${lapValueCell(lap, 'cadence', cadence)}
      ${hasStride ? lapValueCell(lap, 'stride', stride) : ''}`;
  };
  const maxLaps = Math.max(0, ...runs.map((run) => run.laps.laps.length));
  const lapRows = Array.from({ length: maxLaps }, (_, index) => {
    const rowLaps = runs.map((run) => run.laps.laps[index]);
    const types = [...new Set(rowLaps.filter(Boolean).map((lap) => lap.type))];
    return `<tr data-lap-types="${types.join(',')}">
      <th scope="row" class="lap-num">${index + 1}</th>
      <td data-col="cum">${Number.isFinite(cumulativeDistances[index])
        ? escapeHtml(fmtDistance(cumulativeDistances[index])) : '—'}</td>
      ${rowLaps.map((lap, runIndex) => lapCells(lap, runIndex)).join('')}
    </tr>`;
  }).join('');

  const summarizeRun = (run) => {
    let distance = 0;
    let timer = 0;
    let hrSum = 0;
    let hrTime = 0;
    let cadenceSum = 0;
    let cadenceTime = 0;
    let strideSum = 0;
    let strideDistance = 0;
    for (const lap of run.laps.laps) {
      const lapDistance = Number.isFinite(lap.distance) ? lap.distance : 0;
      const lapTimer = Number.isFinite(lap.timer) ? lap.timer : 0;
      distance += lapDistance;
      timer += lapTimer;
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
    const stats = run.activity.stats || {};
    const hr = Number.isFinite(stats.avgHr)
      ? stats.avgHr
      : (hrTime > 0 ? hrSum / hrTime : null);
    const rawCadence = Number.isFinite(stats.avgCadence)
      ? stats.avgCadence
      : (cadenceTime > 0 ? cadenceSum / cadenceTime : null);
    return {
      distance,
      timer,
      pace: distance > 0 && timer > 0 ? distance / timer : null,
      hr,
      cadence: displayCadence(rawCadence, 'running'),
      stride: strideDistance > 0 ? strideSum / strideDistance : null,
    };
  };
  const summaryCells = runs.map((run, runIndex) => {
    const summary = summarizeRun(run);
    return `<td class="muted" data-col="type">—</td>
      <td data-col="dist" data-sum-run="${runIndex}" data-sum-metric="dist">${escapeHtml(fmtIntervalLength(summary.distance))}</td>
      <td data-col="time" data-sum-run="${runIndex}" data-sum-metric="time">${escapeHtml(fmtDuration(summary.timer))}</td>
      <td data-col="pace" data-sum-run="${runIndex}" data-sum-metric="pace">${escapeHtml(fmtPaceOrSpeed(summary.pace, 'running'))}</td>
      <td data-col="hr" data-sum-run="${runIndex}" data-sum-metric="hr">${Number.isFinite(summary.hr) ? Math.round(summary.hr) : '—'}</td>
      <td data-col="cadence" data-sum-run="${runIndex}" data-sum-metric="cadence">${Number.isFinite(summary.cadence) && summary.cadence > 0
        ? Math.round(summary.cadence) : '—'}</td>
      ${hasStride ? `<td data-col="stride" data-sum-run="${runIndex}" data-sum-metric="stride">${escapeHtml(fmtStride(summary.stride))}</td>` : ''}`;
  }).join('');
  const summaryRow = `<tr class="summary-row">
    <th scope="row" class="lap-num">Summary</th>
    <td data-col="cum">—</td>
    ${summaryCells}
  </tr>`;
  const lapHeaders = runs.map((run) => (
    `<th colspan="${runColumnCount}" style="color:${run.color}">${escapeHtml(run.activity.name)}</th>`
  )).join('');
  const lapSubHeaders = runs.map(() => (
    '<th data-col="type">Type</th><th data-col="dist">Length</th>'
    + '<th data-col="time">Time</th><th data-col="pace">Pace</th>'
    + '<th data-col="hr">HR</th><th data-col="cadence" title="steps per minute">Cadence</th>'
    + (hasStride ? '<th data-col="stride" title="metres per step">Stride</th>' : '')
  )).join('');
  const lapSource = runs.map((run) => (
    `<span class="dot" style="background:${run.color}"></span>
      ${escapeHtml(run.activity.name)}: ${escapeHtml(sourceLabel(run.laps))}`
  )).join(' · ') + ` · cumulative distance from ${escapeHtml(longestRun.activity.name)}`;

  const athleteCards = runs.map((run) => {
    const templateOptions = templates.map((template) => (
      `<option value="${escapeHtml(template.slug)}"${template.slug === run.templateSlug ? ' selected' : ''}>${escapeHtml(template.name)}</option>`
    )).join('');
    return `<section class="athlete" style="--accent:${run.color}">
      <div class="athlete-title">
        <h2>${escapeHtml(run.activity.name)}</h2>
        <select class="template-select" data-activity-key="${escapeHtml(run.activityKey)}"
          data-current="${escapeHtml(run.templateSlug)}"
          aria-label="Workout for ${escapeHtml(run.activity.name)}">
          <option value="">No workout</option>${templateOptions}
        </select>
      </div>
      <p class="meta">${escapeHtml(fmtDate(run.activity.date))} · ${escapeHtml(sourceLabel(run.laps))}</p>
      <dl>
        <div><dt>Distance</dt><dd>${escapeHtml(fmtDistance(run.activity.stats?.distance))}</dd></div>
        <div><dt>Time</dt><dd>${escapeHtml(fmtDuration(run.duration))}</dd></div>
        <div><dt>Pace</dt><dd>${escapeHtml(fmtPaceOrSpeed(run.activity.stats?.avgSpeed, 'running'))}</dd></div>
        <div><dt>Avg HR</dt><dd>${Number.isFinite(run.activity.stats?.avgHr)
          ? `${Math.round(run.activity.stats.avgHr)} bpm` : '—'}</dd></div>
        <div><dt>Elev. gain</dt><dd>${escapeHtml(fmtElevation(run.activity.stats?.elevationGain))}</dd></div>
      </dl>
    </section>`;
  }).join('');

  const mapRuns = runs.filter((run) => run.route.length > 1);
  const hasMap = mapRuns.length >= 1;
  const mapData = mapRuns.map((run, index) => ({
    key: `r${index}`,
    route: run.route,
    duration: run.duration,
    color: run.color,
  }));
  const readouts = mapRuns.map((run, index) => (
    `<span><i class="dot" style="background:${run.color}"></i>
      ${escapeHtml(run.activity.name)} <b id="readout-r${index}">0:00</b></span>`
  )).join('');
  const mapSection = hasMap ? `
    <section class="panel">
      <h2>Route playback</h2>
      <p class="sub">Real elapsed time; the longest selected run sets the slider.
        A shorter run stays at its finish.</p>
      <div id="run-map" class="run-map"></div>
      <div class="playback">
        <div class="playback-head"><strong id="playback-time">0:00</strong>
          <span class="muted">longest run ${escapeHtml(fmtDuration(maxTime))}</span></div>
        <input id="time-slider" type="range" min="0" max="${sliderMax}"
          step="1" value="0" aria-label="Real elapsed time">
        <div class="readouts">${readouts}</div>
      </div>
    </section>` : `
    <section class="panel">
      <h2>Route playback</h2>
      <p class="muted">${activities.length === 1
        ? 'No GPS points in the selected run.'
        : 'No selected runs have GPS points.'}</p>
    </section>`;

  const tileUrl = dark
    ? 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}'
    : 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
  const tileAttribution = dark
    ? 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors, and the GIS user community'
    : 'Tiles &copy; Esri &mdash; Sources: Esri, HERE, Garmin, USGS, Intermap, INCREMENT P, NRCan, Esri Japan, METI, Esri China (Hong Kong), Esri Korea, Esri (Thailand), NGCC, &copy; OpenStreetMap contributors, and the GIS User Community';
  const mapScript = hasMap ? `
<script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
<script>
(() => {
  const data = ${JSON.stringify(mapData)};
  const slider = document.getElementById('time-slider');
  const clock = (seconds) => {
    const total = Math.max(0, Math.round(seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    return hours
      ? hours + ':' + String(minutes).padStart(2, '0') + ':' + String(secs).padStart(2, '0')
      : minutes + ':' + String(secs).padStart(2, '0');
  };
  const positionAt = (route, seconds) => {
    if (seconds <= route[0].t) return route[0];
    if (seconds >= route[route.length - 1].t) return route[route.length - 1];
    let low = 0;
    let high = route.length - 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (route[middle].t < seconds) low = middle + 1;
      else high = middle;
    }
    const after = route[low];
    const before = route[low - 1];
    const span = after.t - before.t;
    const fraction = span > 0 ? (seconds - before.t) / span : 0;
    return {
      lat: before.lat + fraction * (after.lat - before.lat),
      lon: before.lon + fraction * (after.lon - before.lon),
    };
  };

  let markers = null;
  if (window.L) {
    const map = L.map('run-map', { scrollWheelZoom: true });
    L.tileLayer(${JSON.stringify(tileUrl)}, {
      maxZoom: 18,
      attribution: ${JSON.stringify(tileAttribution)},
    }).addTo(map);
    for (const item of data) {
      L.polyline(item.route.map((point) => [point.lat, point.lon]), {
        color: item.color,
        weight: 4,
        opacity: 0.9,
      }).addTo(map);
    }
    const allPoints = data.flatMap((item) => item.route)
      .map((point) => [point.lat, point.lon]);
    map.fitBounds(L.latLngBounds(allPoints), { padding: [24, 24] });
    markers = data.map((item) => L.circleMarker(
      [item.route[0].lat, item.route[0].lon],
      { radius: 8, color: '#fff', weight: 2, fillColor: item.color, fillOpacity: 1 },
    ).addTo(map));
  } else {
    document.getElementById('run-map').innerHTML =
      '<p class="map-error">Map unavailable: Leaflet/Esri basemap could not load (internet required).</p>';
  }

  const update = () => {
    const seconds = Number(slider.value);
    document.getElementById('playback-time').textContent = clock(seconds);
    data.forEach((item, index) => {
      const at = Math.min(seconds, item.duration);
      document.getElementById('readout-' + item.key).textContent =
        clock(at) + (seconds >= item.duration ? ' · finished' : '');
      if (markers) {
        const point = positionAt(item.route, at);
        markers[index].setLatLng([point.lat, point.lon]);
      }
    });
    document.dispatchEvent(new CustomEvent('focus-playback', { detail: { seconds } }));
  };
  slider.addEventListener('input', update);
  update();
})();
</script>` : '';

  const runCount = activities.length;
  const runNoun = runCount === 1 ? 'run' : 'runs';
  const title = runCount === 1
    ? `Run — ${activities[0].name}`
    : `Run comparison — ${runCount} runs`;
  const plotMetrics = [
    { key: 'hr', label: 'Heart rate', short: 'HR', unit: 'bpm', plotFormat: 'integer',
      value: (sample) => sample.hr, format: numberLabel, defaultMin: DEFAULT_HR_MIN },
    { key: 'power', label: 'Power', short: 'Power', unit: 'W', plotFormat: 'integer',
      value: (sample) => sample.power, format: numberLabel, minZero: true },
    { key: 'pace', label: 'Pace', short: 'Pace', unit: '/km', plotFormat: 'pace',
      value: (sample) => (sample.speed > 0.1 ? 1000 / sample.speed : null),
      format: paceLabel, invert: true, defaultMax: DEFAULT_PACE_MAX },
    { key: 'cadence', label: 'Cadence', short: 'Cadence', unit: 'spm', plotFormat: 'integer',
      value: (sample) => (Number.isFinite(sample.cad) ? sample.cad * 2 : null),
      format: numberLabel, minZero: true, defaultMin: DEFAULT_CADENCE_MIN },
    { key: 'alt', label: 'Elevation', short: 'Elev', unit: 'm', plotFormat: 'integer',
      value: (sample) => sample.alt, format: numberLabel },
  ];
  const plotSection = buildFocusPlots({
    series: runs.map((run) => ({
      name: run.activity.name,
      color: run.color,
      dash: run.dash,
      samples: run.activity.samples || [],
      intervals: intervalsWithTimes(run.laps.laps),
    })),
    metrics: plotMetrics,
    typeColors: RUN_TYPE_COLORS,
    colors,
    sport: 'run',
  });
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
${hasMap ? '<link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css">' : ''}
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
.athletes { display:grid; grid-template-columns:repeat(auto-fit,minmax(230px,1fr));
  gap:14px; margin-bottom:22px; }
.athlete { background:${colors.panel}; border:1px solid ${colors.border};
  border-top:3px solid var(--accent); border-radius:12px; padding:16px; }
.athlete h2 { margin:0 0 3px; font-size:16px; }
.athlete-title { display:flex; align-items:flex-start; justify-content:space-between;
  gap:10px; }
.template-select { max-width:180px; padding:4px 6px; border:1px solid ${colors.border};
  border-radius:6px; background:${colors.panel2}; color:${colors.text}; font-size:11px; }
.athlete .meta { margin:0; color:${colors.muted}; font-size:11px; }
dl { display:grid; grid-template-columns:1fr 1fr; gap:10px; margin:14px 0 0; }
dt { margin:0; color:${colors.muted}; font-size:9px; text-transform:uppercase;
  letter-spacing:.06em; }
dd { margin:2px 0 0; font-size:13px; font-weight:600; font-variant-numeric:tabular-nums; }
.panel { margin-top:18px; padding:16px; background:${colors.panel};
  border:1px solid ${colors.border}; border-radius:12px; }
.panel h2 { margin:0 0 8px; color:${colors.muted}; font-size:12px;
  text-transform:uppercase; letter-spacing:.07em; }
.muted { color:${colors.muted}; }
.run-map { height:360px; margin:12px 0; border-radius:10px; overflow:hidden;
  background:${colors.panel2}; border:1px solid ${colors.border}; }
.map-error { margin:0; padding:24px; color:${colors.muted}; font-size:12px; }
.playback { display:flex; flex-direction:column; gap:8px; }
.playback-head { display:flex; justify-content:space-between; gap:12px;
  font-size:13px; }
.playback input[type="range"] { width:100%; accent-color:${runs[0]?.color || '#4DABF7'}; }
.readouts { display:flex; gap:20px; flex-wrap:wrap; color:${colors.muted};
  font-size:11px; }
.readouts b { color:${colors.text}; font-variant-numeric:tabular-nums; }
.dot { display:inline-block; width:8px; height:8px; border-radius:50%;
  margin-right:4px; vertical-align:1px; }
.table-wrap { overflow-x:auto; }
.lap-table { width:100%; min-width:900px; border-collapse:collapse;
  font-size:11px; font-variant-numeric:tabular-nums; }
.lap-table th, .lap-table td { padding:7px 8px; border-bottom:1px solid ${colors.border};
  text-align:right; white-space:nowrap; }
.lap-table th:first-child, .lap-table td:first-child { text-align:left; }
.lap-table thead th { color:${colors.muted}; font-size:9px; text-transform:uppercase;
  letter-spacing:.05em; }
.lap-table .lap-num { font-weight:600; }
.lap-table .summary-row td, .lap-table .summary-row th {
  background: rgba(148, 163, 184, 0.08);
  border-top: 1px solid ${colors.border};
  font-weight: 650;
}
.interval-controls { display:flex; align-items:flex-start; justify-content:space-between;
  gap:8px 16px; flex-wrap:wrap; margin:8px 0 10px; }
.column-filters { display:flex; gap:10px; flex-wrap:wrap; align-items:center;
  color:${colors.muted}; font-size:10px; }
.filter-label { text-transform:uppercase; letter-spacing:.05em; }
.column-filter { display:inline-flex; align-items:center; gap:4px; cursor:pointer; }
.column-filter input { accent-color:${colors.text}; }
.interval-filters { display:flex; gap:6px 12px; flex-wrap:wrap; align-items:center;
  color:${colors.muted}; font-size:10px; margin-left:auto; justify-content:flex-end; }
.type-filter { display:inline-flex; align-items:center; gap:5px; cursor:pointer; }
.type-filter.is-empty { opacity:.4; cursor:default; }
.type-filter input { accent-color:${colors.text}; }
.type-dot { width:8px; height:8px; border-radius:50%; background:currentColor; }
.type-warmup { color:#38bdf8; }
.type-run { color:#22c55e; }
.type-rest { color:#94a3b8; }
.type-cooldown { color:#fb7185; }
.type-recovery { color:#a78bfa; }
.type-count { color:${colors.muted}; }
.type-badge { display:inline-block; padding:1px 5px; border:1px solid currentColor;
  border-radius:999px; font-size:9px; font-weight:600; }
.lap-off { display:none; }
.lap-table td.is-type-off > .lap-value { display:none; }
.lap-table td.is-type-off > .lap-off { display:inline; }
.lap-table td.is-type-off .type-badge { opacity:.35; }
.selectable tbody tr { cursor:pointer; }
.selectable tbody tr.is-selected td,
.selectable tbody tr.is-selected th {
  background: rgba(77, 171, 247, 0.18);
}
${focusPlotCss(colors)}
footer { margin-top:22px; color:${colors.muted}; font-size:10px; }
@media (max-width:720px) {
  .wrap { padding:20px 14px; }
  .athletes { grid-template-columns:1fr; }
}
</style></head>
<body><div class="wrap">
<header><p class="eyebrow">FitStack · ${runCount === 1 ? 'Run view' : 'Run comparison'}</p>
<h1>${runCount === 1 ? escapeHtml(activities[0].name) : 'Run comparison'}</h1>
<p class="sub">${runCount} ${runNoun} · laps or workout intervals · real elapsed-time route playback</p></header>
<div class="athletes">${athleteCards}</div>
${mapSection}
${plotSection}
<section class="panel">
  <h2>Intervals</h2>
  <p class="sub">${lapSource}</p>
  ${maxLaps ? `<div class="interval-controls">
    <div class="column-filters"><span class="filter-label">Columns</span>${columnFilters}</div>
    <div class="interval-filters">${intervalFilters}</div>
  </div>
  <div class="table-wrap"><table class="lap-table selectable">
    <thead><tr><th>Lap</th><th data-col="cum">Cum. dist</th>${lapHeaders}</tr>
      <tr><th></th><th data-col="cum"></th>${lapSubHeaders}</tr></thead>
    <tbody>${lapRows}${summaryRow}</tbody>
  </table></div>` : '<p class="muted">No lap data.</p>'}
</section>
<footer>Generated by FitStack${hasMap ? ' · map tiles © Esri' : ''}</footer>
</div>
${mapScript}
<script>
(() => {
  const pad2 = (value) => String(Math.floor(Math.abs(value))).padStart(2, '0');
  const fmtDistance = (meters) => {
    if (!Number.isFinite(meters) || meters <= 0) return '—';
    return meters < 1000
      ? Math.round(meters) + ' m'
      : (meters / 1000).toFixed(2) + ' km';
  };
  const fmtDuration = (seconds) => {
    if (!Number.isFinite(seconds) || seconds <= 0) return '—';
    const total = Math.max(0, Math.round(seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const secs = total % 60;
    return hours > 0
      ? hours + ':' + pad2(minutes) + ':' + pad2(secs)
      : minutes + ':' + pad2(secs);
  };
  const fmtPace = (secondsPerKm) => {
    if (!Number.isFinite(secondsPerKm) || secondsPerKm <= 0) return '—';
    const total = Math.round(secondsPerKm);
    const minutes = Math.floor(total / 60);
    const secs = total % 60;
    return minutes + ':' + pad2(secs) + ' /km';
  };
  const num = (value) => (value === '' || value === undefined ? NaN : Number(value));
  const setSummary = (run, metric, text) => {
    const cell = document.querySelector(
      '.summary-row [data-sum-run="' + run + '"][data-sum-metric="' + metric + '"]',
    );
    if (cell) cell.textContent = text;
  };
  const updateRunSummary = (hidden) => {
    const runIndexes = [...new Set(
      [...document.querySelectorAll('.summary-row [data-sum-run]')]
        .map((cell) => cell.dataset.sumRun),
    )];
    for (const run of runIndexes) {
      let distance = 0;
      let timer = 0;
      let hrSum = 0;
      let hrWeight = 0;
      let cadenceSum = 0;
      let cadenceWeight = 0;
      let strideSum = 0;
      let strideDistance = 0;
      let visible = 0;
      for (const cell of document.querySelectorAll(
        '.lap-table tbody tr:not(.summary-row) [data-col="type"][data-run="' + run + '"]',
      )) {
        if (hidden.has(cell.dataset.lapType)) continue;
        visible += 1;
        const lapDistance = num(cell.dataset.distance);
        const lapTimer = num(cell.dataset.timer);
        if (Number.isFinite(lapDistance)) distance += lapDistance;
        if (Number.isFinite(lapTimer)) timer += lapTimer;
        const hr = num(cell.dataset.hr);
        if (Number.isFinite(hr) && Number.isFinite(lapTimer) && lapTimer > 0) {
          hrSum += hr * lapTimer;
          hrWeight += lapTimer;
        }
        const cadence = num(cell.dataset.cadence);
        if (Number.isFinite(cadence) && Number.isFinite(lapTimer) && lapTimer > 0) {
          cadenceSum += cadence * lapTimer;
          cadenceWeight += lapTimer;
        }
        const stride = num(cell.dataset.stride);
        if (Number.isFinite(stride) && Number.isFinite(lapDistance) && lapDistance > 0) {
          strideSum += stride * lapDistance;
          strideDistance += lapDistance;
        }
      }
      if (!visible) {
        for (const metric of ['dist', 'time', 'pace', 'hr', 'cadence', 'stride']) {
          setSummary(run, metric, '—');
        }
        continue;
      }
      setSummary(run, 'dist', fmtDistance(distance));
      setSummary(run, 'time', fmtDuration(timer));
      setSummary(run, 'pace', fmtPace(distance > 0 && timer > 0 ? (timer / distance) * 1000 : null));
      setSummary(run, 'hr', hrWeight > 0 ? String(Math.round(hrSum / hrWeight)) : '—');
      setSummary(run, 'cadence', cadenceWeight > 0
        ? String(Math.round((cadenceSum / cadenceWeight) * 2)) : '—');
      setSummary(run, 'stride', strideDistance > 0
        ? (strideSum / strideDistance).toFixed(2) + ' m' : '—');
    }
  };

  const typeFilters = [...document.querySelectorAll('[data-interval-filter]')];
  const applyTypes = () => {
    const hidden = new Set(typeFilters.filter((input) => !input.checked)
      .map((input) => input.dataset.intervalFilter));
    for (const row of document.querySelectorAll('.lap-table tbody tr')) {
      if (row.classList.contains('summary-row')) continue;
      const types = (row.dataset.lapTypes || '').split(',').filter(Boolean);
      row.hidden = types.length > 0 && types.every((type) => hidden.has(type));
      for (const cell of row.querySelectorAll('[data-lap-type]')) {
        cell.classList.toggle('is-type-off', hidden.has(cell.dataset.lapType));
      }
    }
    updateRunSummary(hidden);
  };
  typeFilters.forEach((input) => input.addEventListener('change', applyTypes));
  applyTypes();

  const columnFilters = [...document.querySelectorAll('[data-column-filter]')];
  const applyColumns = () => {
    const hidden = new Set(columnFilters.filter((input) => !input.checked)
      .map((input) => input.dataset.columnFilter));
    for (const cell of document.querySelectorAll('[data-col]')) {
      cell.hidden = hidden.has(cell.dataset.col);
    }
  };
  columnFilters.forEach((input) => input.addEventListener('change', applyColumns));
  applyColumns();

  document.querySelectorAll('table.selectable tbody tr').forEach((row) => {
    row.addEventListener('click', (event) => {
      if (row.classList.contains('summary-row')) return;
      if (event.target.closest('a, button, input, select')) return;
      row.classList.toggle('is-selected');
    });
  });

  document.querySelectorAll('.template-select').forEach((select) => {
    select.addEventListener('change', () => {
      if (window.opener && typeof window.opener.applyWorkoutTemplate === 'function') {
        window.opener.applyWorkoutTemplate(
          select.dataset.activityKey, select.value, 'run',
        );
      }
    });
  });
})();
</script>
<script>${focusPlotScript()}</script>
</body></html>`;
}
