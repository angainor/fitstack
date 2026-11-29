// Canvas chart engine: stacked, x-synchronized metric panels.

import {
  fmtTimeTick,
  fmtDistanceTick,
  displayCadence,
  escapeHtml,
} from './format.js';
import { isRunLike } from './model.js';
import {
  applyDefaultAxisBounds,
  DEFAULT_CADENCE_MIN,
  DEFAULT_HR_MIN,
  DEFAULT_PACE_MAX,
} from './plot-axis.js';

const PANEL_HEIGHT = 220;

export const METRICS = [
  {
    key: 'hr', label: 'Heart rate', short: 'HR', unit: 'bpm', height: PANEL_HEIGHT, minZero: false,
    defaultMin: DEFAULT_HR_MIN,
    value: (sample) => sample.hr,
  },
  {
    key: 'power', label: 'Power', short: 'PWR', unit: 'W', height: PANEL_HEIGHT, minZero: true,
    value: (sample) => sample.power,
  },
  {
    key: 'speed', label: 'Speed', short: 'SPD', unit: 'km/h', height: PANEL_HEIGHT, minZero: true,
    value: (sample) => (Number.isFinite(sample.speed) ? sample.speed * 3.6 : null),
  },
  {
    key: 'cadence', label: 'Cadence', short: 'CAD', unit: 'rpm', height: PANEL_HEIGHT, minZero: true,
    defaultMin: DEFAULT_CADENCE_MIN,
    value: (sample) => sample.cad,
  },
  {
    key: 'alt', label: 'Elevation', short: 'ELE', unit: 'm', height: PANEL_HEIGHT, minZero: false,
    value: (sample) => sample.alt,
  },
  {
    key: 'temp', label: 'Temperature', short: 'TMP', unit: '°C', height: PANEL_HEIGHT, minZero: false,
    value: (sample) => sample.temp,
  },
];

const FONT = '10px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const GAP_SECONDS = 30;
const speedMetric = METRICS.find((metric) => metric.key === 'speed');
const SPEED_VIEW = {
  label: 'Speed',
  short: 'SPD',
  unit: 'km/h',
  minZero: true,
  pace: false,
  defaultMax: null,
  value: (sample) => (Number.isFinite(sample.speed) ? sample.speed * 3.6 : null),
};
const PACE_VIEW = {
  label: 'Pace',
  short: 'PACE',
  unit: '/km',
  minZero: false,
  pace: true,
  defaultMax: DEFAULT_PACE_MAX,
  value: (sample) => (
    Number.isFinite(sample.speed) && sample.speed > 0.1 ? 1000 / sample.speed : null
  ),
};
const SWIM_PACE_VIEW = {
  label: 'Pace',
  short: 'PACE',
  unit: '/100 m',
  minZero: false,
  pace: true,
  defaultMax: DEFAULT_PACE_MAX,
  value: (sample) => (
    Number.isFinite(sample.speed) && sample.speed > 0.05 ? 100 / sample.speed : null
  ),
};
Object.assign(speedMetric, SPEED_VIEW);

function themeColors() {
  const styles = getComputedStyle(document.documentElement);
  const value = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;
  return {
    axis: value('--chart-axis', '#7d8590'),
    grid: value('--chart-grid', 'rgba(148, 163, 184, 0.12)'),
    crosshair: value('--chart-crosshair', 'rgba(226, 232, 240, 0.28)'),
    dotStroke: value('--chart-dot-stroke', '#0b0f14'),
    selection: value('--chart-selection', 'rgba(77, 171, 247, 0.7)'),
    selectionFill: value('--chart-selection-fill', 'rgba(77, 171, 247, 0.14)'),
  };
}

function niceTicks(min, max, count) {
  const span = max - min;
  if (!(span > 0)) return [min];
  const raw = span / Math.max(1, count);
  const magnitude = 10 ** Math.floor(Math.log10(raw));
  const normalized = raw / magnitude;
  let step;
  if (normalized <= 1) step = 1;
  else if (normalized <= 2) step = 2;
  else if (normalized <= 2.5) step = 2.5;
  else if (normalized <= 5) step = 5;
  else step = 10;
  step *= magnitude;

  const ticks = [];
  const start = Math.ceil(min / step) * step;
  for (let value = start; value <= max + step * 1e-6; value += step) {
    ticks.push(Math.abs(value) < step * 1e-9 ? 0 : value);
  }
  return ticks;
}

function chooseStep(raw, candidates) {
  for (const candidate of candidates) {
    if (candidate >= raw) return candidate;
  }
  return candidates[candidates.length - 1];
}

function fmtPaceValue(value) {
  if (!Number.isFinite(value)) return '—';
  const total = Math.max(0, Math.round(value));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

function parseYLimit(text, metric) {
  const raw = String(text ?? '').trim();
  if (!raw) return null;
  if (metric.pace && raw.includes(':')) {
    const parts = raw.split(':');
    if (parts.length < 2 || parts.length > 3
      || !parts.every((part) => /^\d+(?:\.\d+)?$/.test(part))) {
      return null;
    }
    return parts.reduce((total, part) => total * 60 + Number(part), 0);
  }
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function formatYLimit(metric, value) {
  if (metric.pace) return fmtPaceValue(value);
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

function fmtYTick(metric, value) {
  if (metric.pace) return fmtPaceValue(value);
  if (metric.key === 'temp') return value.toFixed(1);
  if (Math.abs(value) >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return String(Math.round(value));
}

function shortMetricValue(metric, value) {
  if (!Number.isFinite(value)) return '—';
  if (metric.pace) return fmtPaceValue(value);
  switch (metric.key) {
    case 'speed':
    case 'temp':
      return value.toFixed(1);
    default:
      return String(Math.round(value));
  }
}

export class OverlayChart {
  constructor(container, { tooltip = null } = {}) {
    this.container = container;
    this.tooltip = tooltip;
    this.activities = [];
    this.visibleIds = new Set();
    this.options = {
      xMode: 'distance',
      smoothing: 15,
      metrics: new Set(METRICS.map((metric) => metric.key)),
    };
    this.paceMode = false;
    this.paceKind = 'speed';
    this.speedUnit = SPEED_VIEW.unit;
    this.cadenceUnit = 'rpm';
    this.yLimits = new Map();
    this.view = null;
    this.hover = null;
    this._drag = null;
    this._raf = null;
    this._cache = new Map();
    this._dtCache = new Map();
    this._panels = new Map();

    this._buildPanels();
    this._observeResize();
    requestAnimationFrame(() => this.resize());
  }

  _buildPanels() {
    for (const metric of METRICS) {
      const panel = document.createElement('section');
      panel.className = 'chart-panel';
      panel.dataset.metric = metric.key;
      panel.style.height = `${metric.height}px`;

      const head = document.createElement('div');
      head.className = 'chart-panel-head';
      head.innerHTML = `<span class="chart-panel-title">${metric.label}</span>`
        + `<span class="chart-panel-unit">${metric.unit}</span>`;

      const yControls = document.createElement('span');
      yControls.className = 'chart-y-controls';
      yControls.title = 'Blank values use automatic Y scaling';
      yControls.innerHTML = `<span class="chart-y-label">Y</span>
        <input class="chart-y-min" type="text" inputmode="decimal"
          placeholder="min" aria-label="${metric.label} minimum"
          autocomplete="off" spellcheck="false">
        <span class="chart-y-dash">–</span>
        <input class="chart-y-max" type="text" inputmode="decimal"
          placeholder="max" aria-label="${metric.label} maximum"
          autocomplete="off" spellcheck="false">`;
      head.prepend(yControls);

      const canvas = document.createElement('canvas');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `${metric.label} comparison chart`);
      canvas.title = 'Drag to zoom · Shift-drag to pan · Scroll to zoom · Double-click to reset';
      canvas.style.touchAction = 'none';

      panel.append(head, canvas);
      this.container.append(panel);
      const minInput = yControls.querySelector('.chart-y-min');
      const maxInput = yControls.querySelector('.chart-y-max');
      this._panels.set(metric.key, {
        metric, el: panel, canvas, yControls, minInput, maxInput,
      });
      const applyY = () => this._applyYInputs(metric.key);
      minInput.addEventListener('change', applyY);
      maxInput.addEventListener('change', applyY);
      minInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          minInput.blur();
        }
      });
      maxInput.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          maxInput.blur();
        }
      });
      this._bindPanel(metric.key, canvas);
    }

    this.emptyEl = document.createElement('div');
    this.emptyEl.className = 'chart-empty';
    this.emptyEl.hidden = true;
    this.container.append(this.emptyEl);
  }

  _observeResize() {
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => this._scheduleResize());
      this._resizeObserver.observe(this.container);
    }
    window.addEventListener('resize', () => this._scheduleResize());
  }

  setActivities(activities) {
    this.activities = activities;
    this._cache.clear();
    this._dtCache.clear();

    const ids = new Set(activities.map((activity) => activity.id));
    for (const id of [...this.visibleIds]) {
      if (!ids.has(id)) this.visibleIds.delete(id);
    }
    if (!this.visibleIds.size) {
      this.visibleIds = new Set(ids);
    }

    this.view = null;
    this.hover = null;
    this._hideTooltip();
    this.render();
  }

  setVisible(ids) {
    const wasEmpty = this.visibleIds.size === 0;
    this.visibleIds = new Set(ids);
    if (wasEmpty && this.visibleIds.size > 0) {
      this.view = null;
    }
    this.hover = null;
    this._hideTooltip();
    this.render();
  }

  _syncSpeedMode(visible) {
    let paceKind = 'speed';
    if (visible.length > 0 && visible.every((activity) => isRunLike(activity.sport))) {
      paceKind = 'run';
    } else if (visible.length > 0
      && visible.every((activity) => activity.sport === 'swimming')) {
      paceKind = 'swim';
    }
    if (paceKind === this.paceKind) return;
    this.paceKind = paceKind;
    this.paceMode = paceKind !== 'speed';
    const view = paceKind === 'run'
      ? PACE_VIEW
      : (paceKind === 'swim' ? SWIM_PACE_VIEW : SPEED_VIEW);
    this.speedUnit = view.unit;
    Object.assign(speedMetric, view);
    this._cache.clear();
    this._dtCache.clear();

    const panel = this._panels.get('speed');
    if (!panel) return;
    const title = panel.el.querySelector('.chart-panel-title');
    const unit = panel.el.querySelector('.chart-panel-unit');
    if (title) title.textContent = speedMetric.label;
    if (unit) unit.textContent = speedMetric.unit;
    panel.canvas.setAttribute('aria-label', `${speedMetric.label} comparison chart`);
    panel.minInput?.setAttribute('aria-label', `${speedMetric.label} minimum`);
    panel.maxInput?.setAttribute('aria-label', `${speedMetric.label} maximum`);
    this._syncYControls('speed');
  }

  _syncCadenceMode(visible) {
    const units = new Set(visible.map((activity) => (
      isRunLike(activity.sport) || activity.sport === 'swimming' ? 'spm' : 'rpm'
    )));
    const unit = units.size === 0
      ? 'rpm'
      : (units.size === 1 ? [...units][0] : 'rpm / spm');
    if (unit === this.cadenceUnit) return;
    this.cadenceUnit = unit;
    const panel = this._panels.get('cadence');
    if (!panel) return;
    const unitEl = panel.el.querySelector('.chart-panel-unit');
    if (unitEl) unitEl.textContent = unit;
    panel.canvas.setAttribute('aria-label', `Cadence comparison chart (${unit})`);
    this._syncYControls('cadence');
  }

  _axisKey(metric) {
    if (metric.key === 'speed') {
      return metric.pace ? `speed:pace:${this.speedUnit}` : 'speed:speed';
    }
    if (metric.key === 'cadence') {
      if (this.cadenceUnit === 'spm') return 'cadence:spm';
      if (this.cadenceUnit === 'rpm') return 'cadence:rpm';
      return 'cadence:mixed';
    }
    return metric.key;
  }

  _syncYControls(metricKey) {
    const panel = this._panels.get(metricKey);
    if (!panel) return;
    const limits = this.yLimits.get(this._axisKey(panel.metric)) || {};
    panel.minInput.value = Number.isFinite(limits.min)
      ? formatYLimit(panel.metric, limits.min) : '';
    panel.maxInput.value = Number.isFinite(limits.max)
      ? formatYLimit(panel.metric, limits.max) : '';
  }

  _applyYInputs(metricKey) {
    const panel = this._panels.get(metricKey);
    if (!panel) return;
    this.setYLimits(
      metricKey,
      parseYLimit(panel.minInput.value, panel.metric),
      parseYLimit(panel.maxInput.value, panel.metric),
    );
  }

  setYLimits(metricKey, min, max) {
    const panel = this._panels.get(metricKey);
    if (!panel) return;
    const key = this._axisKey(panel.metric);
    if (min === null && max === null) {
      this.yLimits.delete(key);
    } else {
      this.yLimits.set(key, { min, max });
    }
    this._syncYControls(metricKey);
    this.render();
  }

  setOptions(patch) {
    const previousMode = this.options.xMode;
    if (Array.isArray(patch.metrics) || patch.metrics instanceof Set) {
      this.options.metrics = new Set(patch.metrics);
    }
    if (patch.smoothing !== undefined) {
      this.options.smoothing = patch.smoothing;
      this._cache.clear();
    }
    if (patch.xMode && patch.xMode !== previousMode) {
      this.options.xMode = patch.xMode;
      this.view = null;
      this.hover = null;
      this._hideTooltip();
    }
    this.render();
  }

  resetView() {
    this.view = null;
    this.render();
  }

  resize() {
    this.render();
  }

  _scheduleResize() {
    if (this._resizeRaf) return;
    this._resizeRaf = requestAnimationFrame(() => {
      this._resizeRaf = null;
      this.resize();
    });
  }

  _scheduleRender() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = null;
      this.render();
    });
  }

  _visibleActivities() {
    return this.activities.filter((activity) => this.visibleIds.has(activity.id));
  }

  _xOf(sample) {
    if (this.options.xMode === 'distance') {
      return Number.isFinite(sample.dist) ? sample.dist / 1000 : null;
    }
    return Number.isFinite(sample.elapsed) ? sample.elapsed : null;
  }

  _extent(activities) {
    let max = 0;
    for (const activity of activities) {
      for (let i = activity.samples.length - 1; i >= 0; i -= 1) {
        const x = this._xOf(activity.samples[i]);
        if (Number.isFinite(x) && x > max) {
          max = x;
          break;
        }
      }
    }
    if (!(max > 0)) max = this.options.xMode === 'distance' ? 1 : 60;
    return { min: 0, max };
  }

  _minRange() {
    return this.options.xMode === 'distance' ? 0.05 : 10;
  }

  _clampView(view, extent = this._extent(this._visibleActivities())) {
    const minRange = Math.min(this._minRange(), extent.max);
    const fullRange = Math.max(extent.max - extent.min, minRange);
    let range = Math.min(Math.max(view.max - view.min, minRange), fullRange);
    if (!(range > 0)) range = fullRange;
    let min = Math.min(Math.max(view.min, extent.min), Math.max(extent.min, extent.max - range));
    if (!Number.isFinite(min)) min = extent.min;
    return { min, max: min + range };
  }

  _ensureView(visible) {
    const extent = this._extent(visible);
    if (!this.view) {
      this.view = { min: 0, max: extent.max };
    } else {
      this.view = this._clampView(this.view, extent);
    }
  }

  _medianDt(activity) {
    if (this._dtCache.has(activity.id)) return this._dtCache.get(activity.id);
    const samples = activity.samples;
    const stepSize = Math.max(1, Math.floor(samples.length / 200));
    const deltas = [];
    for (let i = stepSize; i < samples.length; i += stepSize) {
      const delta = samples[i].elapsed - samples[i - stepSize].elapsed;
      if (delta > 0) deltas.push(delta / stepSize);
    }
    deltas.sort((a, b) => a - b);
    const median = deltas.length ? deltas[Math.floor(deltas.length / 2)] : 1;
    const value = Math.max(0.5, median);
    this._dtCache.set(activity.id, value);
    return value;
  }

  _series(activity, metric) {
    const key = `${activity.id}|${metric.key}|${this.options.smoothing}`;
    if (this._cache.has(key)) return this._cache.get(key);

    const samples = activity.samples;
    const raw = new Array(samples.length);
    for (let i = 0; i < samples.length; i += 1) {
      let value = metric.value(samples[i]);
      if (metric.key === 'cadence') value = displayCadence(value, activity.sport);
      raw[i] = Number.isFinite(value) ? value : null;
    }

    if (!this.options.smoothing) {
      this._cache.set(key, raw);
      return raw;
    }

    const half = this.options.smoothing / 2;
    const smoothed = new Array(samples.length);
    let left = 0;
    let right = 0;
    let sum = 0;
    let count = 0;

    for (let i = 0; i < samples.length; i += 1) {
      const center = samples[i].elapsed;
      while (right < samples.length && samples[right].elapsed <= center + half) {
        if (raw[right] !== null) {
          sum += raw[right];
          count += 1;
        }
        right += 1;
      }
      while (left < samples.length && samples[left].elapsed < center - half) {
        if (raw[left] !== null) {
          sum -= raw[left];
          count -= 1;
        }
        left += 1;
      }
      smoothed[i] = count ? sum / count : null;
    }

    this._cache.set(key, smoothed);
    return smoothed;
  }

  _layout(width, height, isLast) {
    const left = width < 480 ? 40 : 48;
    const right = 12;
    const top = 6;
    const bottom = isLast ? 26 : 6;
    return {
      left,
      right,
      top,
      bottom,
      plotW: Math.max(10, width - left - right),
      plotH: Math.max(10, height - top - bottom),
    };
  }

  _yDomain(metric, visible) {
    const limits = this.yLimits.get(this._axisKey(metric));
    // Bike rpm and swim stroke rate normally sit below 100, so only apply the
    // cadence floor to a run-only (spm) set.
    const cadenceRun = metric.key === 'cadence'
      && visible.length > 0
      && visible.every((activity) => isRunLike(activity.sport));
    const axisMetric = metric.key === 'cadence' && !cadenceRun
      ? { ...metric, defaultMin: null }
      : metric;
    const minFilter = !limits && Number.isFinite(axisMetric.defaultMin)
      ? axisMetric.defaultMin : Number.NEGATIVE_INFINITY;
    const maxFilter = !limits && Number.isFinite(axisMetric.defaultMax)
      ? axisMetric.defaultMax : Number.POSITIVE_INFINITY;

    let min = Number.POSITIVE_INFINITY;
    let max = Number.NEGATIVE_INFINITY;
    const { min: viewMin, max: viewMax } = this.view;

    for (const activity of visible) {
      const values = this._series(activity, metric);
      const samples = activity.samples;
      for (let i = 0; i < samples.length; i += 1) {
        const x = this._xOf(samples[i]);
        if (!Number.isFinite(x) || x < viewMin || x > viewMax) continue;
        const value = values[i];
        if (!Number.isFinite(value) || value < minFilter || value > maxFilter) continue;
        if (value < min) min = value;
        if (value > max) max = value;
      }
    }

    if (!Number.isFinite(min)) return null;
    const dataMin = min;
    const dataMax = max;
    if (metric.minZero) min = 0;

    if (max - min < 1e-6) {
      const pad = Math.max(1, Math.abs(max) * 0.05);
      min -= pad;
      max += pad;
    } else {
      const pad = (max - min) * 0.08;
      if (!metric.minZero) min -= pad;
      max += pad;
    }
    if (min < 0 && metric.key === 'hr') min = 0;

    if (!limits) {
      const bounds = applyDefaultAxisBounds(axisMetric, dataMin, dataMax, min, max);
      min = bounds.min;
      max = bounds.max;
    } else {
      if (Number.isFinite(limits.min)) min = limits.min;
      if (Number.isFinite(limits.max)) max = limits.max;
      if (!(max > min)) {
        max = min + Math.max(1, Math.abs(min) * 0.05);
      }
    }
    return { min, max };
  }

  _xTicks(min, max, width) {
    const target = Math.max(3, Math.min(7, Math.floor(width / 90)));
    const raw = (max - min) / target;
    if (this.options.xMode === 'time') {
      const step = chooseStep(raw, [
        1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900,
        1800, 3600, 7200, 10800, 21600,
      ]);
      const ticks = [];
      for (let value = Math.ceil(min / step) * step; value <= max + 1e-9; value += step) {
        ticks.push(value);
      }
      return { ticks, step };
    }
    const step = chooseStep(raw, [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100]);
    const ticks = [];
    for (let value = Math.ceil(min / step) * step; value <= max + 1e-9; value += step) {
      ticks.push(value);
    }
    return { ticks, step };
  }

  render() {
    if (!this.container || !this.container.isConnected) return;
    const visible = this._visibleActivities();
    this._syncSpeedMode(visible);
    this._syncCadenceMode(visible);
    if (visible.length) this._ensureView(visible);

    const entries = [];
    const distanceMode = this.options.xMode === 'distance';
    const hasDistance = visible.some((activity) => activity.channels.distance);

    for (const metric of METRICS) {
      const panel = this._panels.get(metric.key);
      if (!this.options.metrics.has(metric.key)) {
        panel.el.hidden = true;
        continue;
      }
      if (distanceMode && !hasDistance) {
        panel.el.hidden = true;
        continue;
      }
      const domain = visible.length ? this._yDomain(metric, visible) : null;
      if (!domain) {
        panel.el.hidden = true;
        continue;
      }
      panel.el.hidden = false;
      entries.push({ metric, domain });
    }

    entries.forEach((entry, index) => {
      this._drawPanel(entry, index === entries.length - 1, visible);
    });

    if (!entries.length) {
      this.emptyEl.hidden = false;
      if (!visible.length) {
        this.emptyEl.textContent = 'Add an activity, or enable one in the sidebar.';
      } else if (distanceMode && !hasDistance) {
        this.emptyEl.textContent = 'These activities have no distance data — switch the x-axis to elapsed time.';
      } else {
        this.emptyEl.textContent = 'No data for the selected metrics.';
      }
    } else {
      this.emptyEl.hidden = true;
    }

    if (this.hover && !this._drag && entries.length) {
      this._renderTooltip(entries, visible);
    } else {
      this._hideTooltip();
    }
  }

  _yScale(metric, domain, layout) {
    const span = domain.max - domain.min || 1;
    return (value) => {
      const fraction = (value - domain.min) / span;
      return layout.top
        + (metric.pace ? fraction : 1 - fraction) * layout.plotH;
    };
  }

  _drawPanel({ metric, domain }, isLast, visible) {
    const { canvas } = this._panels.get(metric.key);
    const context = this._fitCanvas(canvas);
    if (!context) return;
    const { ctx, width, height } = context;
    const layout = this._layout(width, height, isLast);

    ctx.clearRect(0, 0, width, height);
    ctx.font = FONT;
    const colors = themeColors();

    const range = this.view.max - this.view.min;
    const xScale = (x) => layout.left + ((x - this.view.min) / range) * layout.plotW;
    const yScale = this._yScale(metric, domain, layout);

    const yTickCount = Math.max(2, Math.min(5, Math.floor(layout.plotH / 34)));
    const yTicks = niceTicks(domain.min, domain.max, yTickCount);
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    ctx.fillStyle = colors.axis;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    for (const value of yTicks) {
      const y = yScale(value);
      if (y < layout.top - 1 || y > layout.top + layout.plotH + 1) continue;
      ctx.beginPath();
      ctx.moveTo(layout.left, y);
      ctx.lineTo(layout.left + layout.plotW, y);
      ctx.stroke();
      ctx.fillText(fmtYTick(metric, value), layout.left - 8, y);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(layout.left, layout.top, layout.plotW, layout.plotH);
    ctx.clip();

    for (const activity of visible) {
      this._drawActivity(ctx, activity, metric, domain, layout, xScale, yScale);
    }
    if (this.hover) {
      this._drawHover(ctx, metric, domain, layout, visible, xScale, yScale, colors);
    }
    if (this._drag?.mode === 'select') {
      this._drawSelection(ctx, layout, xScale, colors);
    }
    ctx.restore();

    if (isLast) {
      const { ticks } = this._xTicks(this.view.min, this.view.max, layout.plotW);
      ctx.strokeStyle = colors.grid;
      ctx.fillStyle = colors.axis;
      ctx.textBaseline = 'top';
      for (const value of ticks) {
        const x = xScale(value);
        ctx.beginPath();
        ctx.moveTo(x, layout.top + layout.plotH);
        ctx.lineTo(x, layout.top + layout.plotH + 4);
        ctx.stroke();

        let align = 'center';
        if (x < layout.left + 18) align = 'left';
        else if (x > layout.left + layout.plotW - 18) align = 'right';
        ctx.textAlign = align;
        const label = this.options.xMode === 'distance'
          ? fmtDistanceTick(value)
          : fmtTimeTick(value);
        ctx.fillText(label, x, layout.top + layout.plotH + 8);
      }
    }
  }

  _drawActivity(ctx, activity, metric, domain, layout, xScale, yScale) {
    const samples = activity.samples;
    const values = this._series(activity, metric);
    const range = this.view.max - this.view.min;
    const margin = range * 0.01;
    const gapLimit = Math.max(GAP_SECONDS, this._medianDt(activity) * 5);
    const buckets = new Map();
    let lastTime = null;

    const flush = () => {
      this._strokeBuckets(
        ctx, buckets, activity, domain, layout, yScale,
      );
      buckets.clear();
      lastTime = null;
    };

    for (let i = 0; i < samples.length; i += 1) {
      const sample = samples[i];
      const x = this._xOf(sample);
      if (!Number.isFinite(x)) {
        flush();
        continue;
      }
      if (x < this.view.min - margin) {
        flush();
        continue;
      }
      if (x > this.view.max + margin) break;

      const value = values[i];
      if (!Number.isFinite(value)) {
        flush();
        continue;
      }
      if (lastTime !== null && sample.elapsed - lastTime > gapLimit) flush();

      const pixel = ((x - this.view.min) / range) * layout.plotW;
      const bucketIndex = Math.floor(pixel);
      let bucket = buckets.get(bucketIndex);
      if (!bucket) {
        bucket = {
          px: layout.left + bucketIndex + 0.5,
          min: value,
          max: value,
          sum: value,
          count: 1,
        };
        buckets.set(bucketIndex, bucket);
      } else {
        if (value < bucket.min) bucket.min = value;
        if (value > bucket.max) bucket.max = value;
        bucket.sum += value;
        bucket.count += 1;
      }
      lastTime = sample.elapsed;
    }
    flush();
  }

  _strokeBuckets(ctx, buckets, activity, domain, layout, yScale) {
    if (!buckets.size) return;
    const items = [...buckets.values()].sort((a, b) => a.px - b.px);
    const color = activity.color || '#4DABF7';
    const dash = activity.dash || [];

    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash(dash);

    if (items.some((bucket) => bucket.count > 1)) {
      ctx.globalAlpha = 0.2;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const bucket of items) {
        const y1 = yScale(bucket.min);
        const y2 = yScale(bucket.max);
        const top = Math.min(y1, y2);
        const bottom = Math.max(y1, y2);
        if (bottom - top > 0.75) {
          ctx.moveTo(bucket.px, top);
          ctx.lineTo(bucket.px, bottom);
        }
      }
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let i = 0; i < items.length; i += 1) {
      const bucket = items[i];
      const y = yScale(bucket.sum / bucket.count);
      if (i === 0) ctx.moveTo(bucket.px, y);
      else ctx.lineTo(bucket.px, y);
    }
    ctx.stroke();

    if (items.length === 1) {
      const bucket = items[0];
      ctx.beginPath();
      ctx.arc(bucket.px, yScale(bucket.sum / bucket.count), 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _nearest(activity, metric, xValue) {
    const samples = activity.samples;
    const values = this._series(activity, metric);
    let low = 0;
    let high = samples.length - 1;

    while (low < high) {
      const mid = (low + high) >> 1;
      const x = this._xOf(samples[mid]);
      if (x === null || x < xValue) low = mid + 1;
      else high = mid;
    }

    let best = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    const from = Math.max(0, low - 4);
    const to = Math.min(samples.length - 1, low + 4);
    for (let i = from; i <= to; i += 1) {
      const x = this._xOf(samples[i]);
      const value = values[i];
      if (!Number.isFinite(x) || !Number.isFinite(value)) continue;
      const distance = Math.abs(x - xValue);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = { x, value, index: i };
      }
    }
    return best;
  }

  _drawHover(ctx, metric, domain, layout, visible, xScale, yScale, colors) {
    if (!this.hover) return;
    const { x } = this.hover;
    if (x < this.view.min || x > this.view.max) return;

    const pixel = xScale(x);
    ctx.save();
    ctx.strokeStyle = colors.crosshair;
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(pixel, layout.top);
    ctx.lineTo(pixel, layout.top + layout.plotH);
    ctx.stroke();
    ctx.setLineDash([]);

    for (const activity of visible) {
      const nearest = this._nearest(activity, metric, x);
      if (!nearest) continue;
      const y = yScale(nearest.value);
      if (y < layout.top || y > layout.top + layout.plotH) continue;
      const pointX = xScale(nearest.x);
      ctx.beginPath();
      ctx.arc(pointX, y, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = activity.color || '#4DABF7';
      ctx.fill();
      ctx.strokeStyle = colors.dotStroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }

  _fitCanvas(canvas) {
    const width = Math.max(0, canvas.clientWidth);
    const height = Math.max(0, canvas.clientHeight);
    if (!width || !height) return null;
    const dpr = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * dpr);
    const pixelHeight = Math.round(height * dpr);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, width, height };
  }

  _renderTooltip(entries, visible) {
    if (!this.tooltip || !this.hover) return;
    const { x, clientX, clientY } = this.hover;

    const header = this.options.xMode === 'distance'
      ? `${fmtDistanceTick(x)} km`
      : fmtTimeTick(x);
    const subtitle = this.options.xMode === 'distance' ? 'distance' : 'elapsed';

    const columns = entries.map(({ metric }) => {
      const unit = metric.key === 'cadence' ? this.cadenceUnit : metric.unit;
      return `<th title="${escapeHtml(unit)}">${metric.short}</th>`;
    }).join('');

    const rows = [];
    for (const activity of visible) {
      const cells = [];
      let hasValue = false;
      for (const { metric } of entries) {
        const nearest = this._nearest(activity, metric, x);
        if (nearest) hasValue = true;
        cells.push(`<td>${nearest ? shortMetricValue(metric, nearest.value) : '—'}</td>`);
      }
      if (!hasValue) continue;
      const dash = activity.dash && activity.dash.length
        ? ` stroke-dasharray="${activity.dash.join(' ')}"`
        : '';
      rows.push(`<tr>
        <td class="tt-name">
          <svg class="tt-line" width="18" height="8" aria-hidden="true">
            <line x1="1" y1="4" x2="17" y2="4" stroke="${activity.color || '#4DABF7'}" stroke-width="2"${dash}/>
          </svg>
          <span>${escapeHtml(activity.name)}</span>
        </td>${cells.join('')}
      </tr>`);
    }

    if (!rows.length) {
      this._hideTooltip();
      return;
    }

    this.tooltip.innerHTML = `<div class="tt-head">
        <span class="tt-x">${header}</span>
        <span class="tt-sub">${subtitle}</span>
      </div>
      <table class="tt-table">
        <thead><tr><th class="tt-name">Activity</th>${columns}</tr></thead>
        <tbody>${rows.join('')}</tbody>
      </table>`;
    this.tooltip.hidden = false;

    const stage = this.tooltip.parentElement;
    if (!stage) return;
    const stageRect = stage.getBoundingClientRect();
    const tooltipWidth = this.tooltip.offsetWidth;
    const tooltipHeight = this.tooltip.offsetHeight;

    let left = clientX - stageRect.left + 18;
    let top = clientY - stageRect.top + 18;
    if (left + tooltipWidth > stageRect.width - 6) {
      left = clientX - stageRect.left - tooltipWidth - 18;
    }
    if (top + tooltipHeight > stageRect.height - 6) {
      top = clientY - stageRect.top - tooltipHeight - 18;
    }
    this.tooltip.style.left = `${Math.max(4, left)}px`;
    this.tooltip.style.top = `${Math.max(4, top)}px`;
  }

  _hideTooltip() {
    if (!this.tooltip) return;
    this.tooltip.hidden = true;
    this.tooltip.innerHTML = '';
  }

  _bindPanel(metricKey, canvas) {
    canvas.addEventListener('pointermove', (event) => this._onPointerMove(event, canvas));
    canvas.addEventListener('pointerleave', () => {
      if (this._drag) return;
      this.hover = null;
      this._hideTooltip();
      this._scheduleRender();
    });
    canvas.addEventListener('pointerdown', (event) => this._onPointerDown(event, canvas));
    canvas.addEventListener('pointerup', (event) => this._onPointerUp(event, canvas));
    canvas.addEventListener('pointercancel', (event) => this._onPointerUp(event, canvas));
    canvas.addEventListener('wheel', (event) => this._onWheel(event, canvas), { passive: false });
    canvas.addEventListener('dblclick', () => this.resetView());
    canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  _onPointerDown(event, canvas) {
    if (event.button !== 0 || !this.activities.length) return;
    if (!this.view) this._ensureView(this._visibleActivities());
    const mode = event.shiftKey ? 'pan' : 'select';
    const startValue = this._xAtClientX(canvas, event.clientX);
    this._drag = {
      mode,
      startX: event.clientX,
      startValue,
      currentValue: startValue,
      view: { ...this.view },
      pointerId: event.pointerId,
      canvas,
    };
    canvas.setPointerCapture?.(event.pointerId);
    this.container.classList.add(mode === 'pan' ? 'is-panning' : 'is-selecting');
    this.hover = null;
    this._hideTooltip();
    if (mode === 'select') this._scheduleRender();
  }

  _onPointerMove(event, canvas) {
    if (!this.view) this._ensureView(this._visibleActivities());

    if (this._drag) {
      if (this._drag.mode === 'select') {
        this._drag.currentValue = this._xAtClientX(this._drag.canvas, event.clientX);
        this._scheduleRender();
        return;
      }
      const rect = this._drag.canvas.getBoundingClientRect();
      const layout = this._layout(rect.width, rect.height, false);
      const range = this._drag.view.max - this._drag.view.min;
      const shift = -((event.clientX - this._drag.startX) / layout.plotW) * range;
      this.view = this._clampView({
        min: this._drag.view.min + shift,
        max: this._drag.view.max + shift,
      });
      this.hover = null;
      this._scheduleRender();
      return;
    }

    this._updateHover(event, canvas);
  }

  _onPointerUp(event, canvas) {
    if (!this._drag || event.pointerId !== this._drag.pointerId) return;
    const drag = this._drag;
    canvas.releasePointerCapture?.(event.pointerId);
    this._drag = null;
    this.container.classList.remove('is-panning', 'is-selecting');

    const cancelled = event.type === 'pointercancel';
    const dragged = Math.abs(event.clientX - drag.startX) >= 4;
    if (drag.mode === 'select' && dragged && !cancelled) {
      this._zoomToSelection(drag.startValue, this._xAtClientX(canvas, event.clientX));
    }
    this._updateHover(event, canvas);
  }

  _xAtClientX(canvas, clientX) {
    const rect = canvas.getBoundingClientRect();
    const layout = this._layout(rect.width, rect.height, false);
    const xPixel = Math.min(
      Math.max(clientX - rect.left, layout.left),
      layout.left + layout.plotW,
    );
    const range = this.view.max - this.view.min;
    return this.view.min + ((xPixel - layout.left) / layout.plotW) * range;
  }

  _zoomToSelection(startValue, endValue) {
    if (!this.view) return false;
    const min = Math.min(startValue, endValue);
    const max = Math.max(startValue, endValue);
    if (!(max > min)) return false;
    const extent = this._extent(this._visibleActivities());
    this.view = this._clampView({ min, max }, extent);
    return true;
  }

  _selectionRange() {
    if (this._drag?.mode !== 'select') return null;
    const min = Math.max(this.view.min, Math.min(this._drag.startValue, this._drag.currentValue));
    const max = Math.min(this.view.max, Math.max(this._drag.startValue, this._drag.currentValue));
    return max > min ? { min, max } : null;
  }

  _drawSelection(ctx, layout, xScale, colors) {
    const range = this._selectionRange();
    if (!range) return;
    const left = xScale(range.min);
    const right = xScale(range.max);
    if (!(right > left)) return;
    ctx.save();
    ctx.fillStyle = colors.selectionFill;
    ctx.fillRect(left, layout.top, right - left, layout.plotH);
    ctx.strokeStyle = colors.selection;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(left + 0.5, layout.top);
    ctx.lineTo(left + 0.5, layout.top + layout.plotH);
    ctx.moveTo(right - 0.5, layout.top);
    ctx.lineTo(right - 0.5, layout.top + layout.plotH);
    ctx.stroke();
    ctx.restore();
  }

  _updateHover(event, canvas) {
    if (!this.activities.length) {
      this.hover = null;
      this._hideTooltip();
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const layout = this._layout(rect.width, rect.height, false);
    const xPixel = event.clientX - rect.left;
    if (xPixel < layout.left || xPixel > layout.left + layout.plotW) {
      this.hover = null;
      this._hideTooltip();
      this._scheduleRender();
      return;
    }
    const range = this.view.max - this.view.min;
    const x = this.view.min + ((xPixel - layout.left) / layout.plotW) * range;
    this.hover = { x, clientX: event.clientX, clientY: event.clientY };
    this._scheduleRender();
  }

  _onWheel(event, canvas) {
    if (!this.activities.length) return;
    event.preventDefault();
    if (!this.view) this._ensureView(this._visibleActivities());

    const rect = canvas.getBoundingClientRect();
    const layout = this._layout(rect.width, rect.height, false);
    const xPixel = event.clientX - rect.left;
    if (xPixel < layout.left || xPixel > layout.left + layout.plotW) return;

    const range = this.view.max - this.view.min;
    const x = this.view.min + ((xPixel - layout.left) / layout.plotW) * range;
    const factor = Math.exp(event.deltaY * 0.0012);
    const extent = this._extent(this._visibleActivities());
    const newRange = Math.max(
      this._minRange(),
      Math.min(range * factor, extent.max - extent.min),
    );
    const ratio = range > 0 ? (x - this.view.min) / range : 0;
    const min = x - ratio * newRange;
    this.view = this._clampView({ min, max: min + newRange }, extent);
    if (this.hover) this.hover.x = x;
    this._scheduleRender();
  }
}
