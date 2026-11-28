// Number, date and unit formatting shared by the UI and the chart.

import { isRunLike } from './model.js';

function pad(value) {
  return String(Math.floor(Math.abs(value))).padStart(2, '0');
}

export function fmtDuration(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) return `${hours}:${pad(minutes)}:${pad(secs)}`;
  return `${minutes}:${pad(secs)}`;
}

export function fmtDurationLong(seconds) {
  if (!Number.isFinite(seconds)) return '—';
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours > 0) return `${hours} h ${pad(minutes)} min`;
  return `${minutes} min ${pad(total % 60)} s`;
}

export function fmtDistance(meters) {
  if (!Number.isFinite(meters)) return '—';
  const km = meters / 1000;
  if (km >= 100) return `${km.toFixed(0)} km`;
  if (km >= 10) return `${km.toFixed(1)} km`;
  return `${km.toFixed(2)} km`;
}

/** Distance in km without the unit, for table cells. */
export function fmtDistanceValue(meters) {
  if (!Number.isFinite(meters)) return '—';
  const km = meters / 1000;
  if (km >= 100) return km.toFixed(0);
  if (km >= 10) return km.toFixed(1);
  return km.toFixed(2);
}

/** Pace in m:ss without the /km suffix, for table cells. */
export function fmtPaceValue(metersPerSecond) {
  if (!Number.isFinite(metersPerSecond) || metersPerSecond <= 0.1) return '—';
  let seconds = Math.round(1000 / metersPerSecond);
  const minutes = Math.floor(seconds / 60);
  seconds %= 60;
  return `${minutes}:${pad(seconds)}`;
}

/** Speed in km/h without the unit, for table cells. */
export function fmtSpeedValue(metersPerSecond) {
  return Number.isFinite(metersPerSecond) ? (metersPerSecond * 3.6).toFixed(1) : '—';
}

export function fmtHrValue(value) {
  return Number.isFinite(value) ? String(Math.round(value)) : '—';
}

export function fmtPowerValue(value) {
  return Number.isFinite(value) ? String(Math.round(value)) : '—';
}

export function fmtElevationValue(value) {
  return Number.isFinite(value) ? String(Math.round(value)) : '—';
}

export function fmtDistanceShort(meters) {
  if (!Number.isFinite(meters)) return '—';
  return `${(meters / 1000).toFixed(meters / 1000 >= 10 ? 1 : 2)} km`;
}

export function fmtSpeed(metersPerSecond) {
  if (!Number.isFinite(metersPerSecond)) return '—';
  return `${(metersPerSecond * 3.6).toFixed(1)} km/h`;
}

export function fmtPace(metersPerSecond) {
  if (!Number.isFinite(metersPerSecond) || metersPerSecond <= 0.1) return '—';
  let seconds = Math.round(1000 / metersPerSecond);
  const minutes = Math.floor(seconds / 60);
  seconds %= 60;
  return `${minutes}:${pad(seconds)} /km`;
}

export function fmtPaceOrSpeed(metersPerSecond, sport) {
  return isRunLike(sport) ? fmtPace(metersPerSecond) : fmtSpeed(metersPerSecond);
}

export function fmtSwimPace(secondsPer100) {
  if (!Number.isFinite(secondsPer100)) return '—';
  const total = Math.max(0, Math.round(secondsPer100));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${pad(seconds)}`;
}

export function fmtHr(value) {
  return Number.isFinite(value) ? `${Math.round(value)} bpm` : '—';
}

export function fmtPower(value) {
  return Number.isFinite(value) ? `${Math.round(value)} W` : '—';
}

export function fmtCadence(value) {
  return Number.isFinite(value) ? `${Math.round(value)} rpm` : '—';
}

/**
 * Garmin records running cadence as cycles per minute for one leg and swim
 * cadence the same way for one arm; display both as total steps/strokes per
 * minute. Cycling cadence stays in rpm.
 */
export function displayCadence(value, sport) {
  if (!Number.isFinite(value)) return value;
  return isRunLike(sport) || sport === 'swimming' ? value * 2 : value;
}

export function fmtElevation(value) {
  return Number.isFinite(value) ? `${Math.round(value)} m` : '—';
}

export function fmtTemperature(value) {
  return Number.isFinite(value) ? `${value.toFixed(1)} °C` : '—';
}

export function fmtCalories(value) {
  return Number.isFinite(value) ? `${Math.round(value)} kcal` : '—';
}

export function fmtNumber(value, digits = 0) {
  if (!Number.isFinite(value)) return '—';
  return value.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function fmtDate(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, {
    day: 'numeric', month: 'short', year: 'numeric',
  });
}

export function fmtDateShort(iso) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function fmtDelta(current, baseline, { digits = 1 } = {}) {
  if (!Number.isFinite(current) || !Number.isFinite(baseline) || baseline === 0) return null;
  const percent = ((current - baseline) / Math.abs(baseline)) * 100;
  if (Math.abs(percent) < 0.05) return '±0%';
  return `${percent > 0 ? '+' : ''}${percent.toFixed(digits)}%`;
}

export function fmtTimeTick(seconds) {
  if (!Number.isFinite(seconds)) return '';
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return secs === 0 ? `${hours}:${pad(minutes)}` : `${hours}:${pad(minutes)}:${pad(secs)}`;
  }
  return `${minutes}:${pad(secs)}`;
}

export function fmtDistanceTick(km) {
  if (!Number.isFinite(km)) return '';
  if (km >= 100) return km.toFixed(0);
  if (km >= 10) return km.toFixed(0);
  if (km >= 1) return km.toFixed(1).replace(/\.0$/, '');
  return km.toFixed(2).replace(/0$/, '');
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
