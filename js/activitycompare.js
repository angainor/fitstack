import {
  activityDuration,
  buildRunRoute,
} from './run.js';
import { buildSwimMap } from './swimmap.js';
import { deviceLabel } from './device.js';
import {
  displayCadence,
  escapeHtml,
  fmtCalories,
  fmtDate,
  fmtDistance,
  fmtDuration,
  fmtElevation,
  fmtHr,
  fmtPaceOrSpeed,
} from './format.js';
import {
  buildFocusPlots,
  focusPlotCss,
  focusPlotScript,
  numberLabel,
  paceLabel,
} from './focusplots.js';
import {
  DEFAULT_HR_MIN,
  DEFAULT_PACE_MAX,
} from './plot-axis.js';

function speedText(speed) {
  return Number.isFinite(speed) ? `${(speed * 3.6).toFixed(1)} km/h` : '—';
}

function paceText(speed) {
  if (!Number.isFinite(speed) || speed <= 0) return '—';
  const total = Math.round(1000 / speed);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')} /km`;
}

export function buildActivityCompareHtml(activities, { dark = false, palette = [] } = {}) {
  const colors = dark ? {
    bg: '#0b0f14', panel: '#131a23', panel2: '#0f151d', border: '#222c38',
    text: '#e6edf3', muted: '#8b949e',
  } : {
    bg: '#f4f7fb', panel: '#ffffff', panel2: '#f1f5f9', border: '#e2e8f0',
    text: '#0f172a', muted: '#64748b',
  };
  const items = activities.map((activity, index) => {
    const paletteEntry = palette[index % Math.max(1, palette.length)] || {};
    return {
      activity,
      color: activity.color || paletteEntry.color || '#4DABF7',
      dash: [...(activity.dash || paletteEntry.dash || [])],
      route: buildRunRoute(activity),
      duration: activityDuration(activity) ?? activity.stats?.duration ?? 0,
    };
  });
  const count = items.length;
  const noun = count === 1 ? 'activity' : 'activities';
  const title = count === 1
    ? `${items[0].activity.name} — activity`
    : `Activity comparison — ${count} activities`;
  const map = buildSwimMap({
    swims: items.map((item) => ({
      activity: item.activity,
      color: item.color,
      route: item.route,
      duration: item.duration,
    })),
    dark,
    colors,
    mapId: 'activity-map',
    subtitle: 'Real elapsed time; the longest activity sets the slider. A shorter activity stays at its finish.',
    longestLabel: 'longest activity',
  });
  const hasMap = Boolean(map.section);

  const metrics = [
    { key: 'hr', label: 'Heart rate', short: 'HR', unit: 'bpm', plotFormat: 'integer',
      value: (sample) => sample.hr, format: numberLabel, defaultMin: DEFAULT_HR_MIN },
    { key: 'speed', label: 'Speed', short: 'Speed', unit: 'km/h', plotFormat: 'decimal',
      value: (sample) => (Number.isFinite(sample.speed) ? sample.speed * 3.6 : null),
      format: (value) => value.toFixed(1), minZero: true },
    { key: 'pace', label: 'Pace', short: 'Pace', unit: '/km', plotFormat: 'pace',
      value: (sample) => (Number.isFinite(sample.speed) && sample.speed > 0.1
        ? 1000 / sample.speed : null),
      format: paceLabel, invert: true, defaultMax: DEFAULT_PACE_MAX },
    { key: 'alt', label: 'Elevation', short: 'Elev', unit: 'm', plotFormat: 'integer',
      value: (sample) => sample.alt, format: numberLabel },
    { key: 'cadence', label: 'Cadence', short: 'Cadence', unit: '',
      plotFormat: 'integer',
      value: (sample) => sample.cad, format: numberLabel, minZero: true },
  ];
  const plotSection = buildFocusPlots({
    series: items.map((item) => ({
      name: item.activity.name,
      date: fmtDate(item.activity.date),
      color: item.color,
      dash: item.dash,
      samples: item.activity.samples || [],
      intervals: [],
    })),
    metrics,
    typeColors: {},
    colors,
    sport: 'activity',
  });

  const cards = items.map((item) => {
    const stats = item.activity.stats || {};
    const cadence = displayCadence(stats.avgCadence, item.activity.sport);
    return `<section class="athlete" style="--accent:${item.color}">
      <h2>${escapeHtml(item.activity.name)}</h2>
      <p class="meta">${escapeHtml(fmtDate(item.activity.date))} · ${escapeHtml(item.activity.sportLabel || item.activity.sport || '')}</p>
      <dl>
        <div><dt>Distance</dt><dd>${escapeHtml(fmtDistance(stats.distance))}</dd></div>
        <div><dt>Time</dt><dd>${escapeHtml(fmtDuration(stats.duration))}</dd></div>
        <div><dt>Avg speed</dt><dd>${escapeHtml(speedText(stats.avgSpeed))}</dd></div>
        <div><dt>Max speed</dt><dd>${escapeHtml(speedText(stats.maxSpeed))}</dd></div>
        <div><dt>Avg pace</dt><dd>${escapeHtml(paceText(stats.avgSpeed))}</dd></div>
        <div><dt>Avg HR</dt><dd>${escapeHtml(fmtHr(stats.avgHr))}</dd></div>
        <div><dt>Elev. gain</dt><dd>${escapeHtml(fmtElevation(stats.elevationGain))}</dd></div>
        <div><dt>Cadence</dt><dd>${Number.isFinite(cadence) ? Math.round(cadence) : '—'}</dd></div>
        <div><dt>Calories</dt><dd>${escapeHtml(fmtCalories(stats.calories))}</dd></div>
        <div><dt>Device</dt><dd>${escapeHtml(deviceLabel(item.activity.fileId))}</dd></div>
      </dl>
    </section>`;
  }).join('');

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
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
  gap:14px; margin-bottom:18px; }
.athlete { background:${colors.panel}; border:1px solid ${colors.border};
  border-top:3px solid var(--accent); border-radius:10px; padding:16px; }
.athlete h2 { margin:0 0 3px; font-size:17px; }
.meta { margin:0 0 10px; color:${colors.muted}; font-size:11px; }
dl { display:grid; grid-template-columns:1fr 1fr; gap:8px 14px; margin:0; }
dt { color:${colors.muted}; font-size:9px; text-transform:uppercase;
  letter-spacing:.05em; }
dd { margin:2px 0 0; font-size:12px; font-variant-numeric:tabular-nums; }
.panel { background:${colors.panel}; border:1px solid ${colors.border};
  border-radius:10px; padding:16px 18px; margin-bottom:16px; }
${focusPlotCss(colors)}
${map.css}
footer { margin-top:22px; color:${colors.muted}; font-size:10px; }
@media (max-width:720px) { .wrap { padding:20px 14px; } .athletes { grid-template-columns:1fr; } }
</style></head>
<body><div class="wrap">
<header><p class="eyebrow">FitStack · Activity ${count === 1 ? 'view' : 'comparison'}</p>
<h1>${count === 1 ? escapeHtml(items[0].activity.name) : 'Activity comparison'}</h1>
<p class="sub">${count} ${noun} · map playback · HR, speed, pace, elevation and cadence</p></header>
<div class="athletes">${cards}</div>
${map.section}
${plotSection}
<footer>Generated by FitStack · route playback uses real elapsed time.</footer>
</div>
${map.script}
<script>${focusPlotScript()}</script>
</body></html>`;
}
