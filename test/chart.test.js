import test from 'node:test';
import assert from 'node:assert/strict';

import { OverlayChart, METRICS } from '../js/chart.js';

test('chart: showing an activity after an empty visible set resets the view', () => {
  const chart = {
    visibleIds: new Set(['a']),
    view: { min: 0, max: 4000 },
    hover: null,
    _hideTooltip() {},
    render() {},
  };

  OverlayChart.prototype.setVisible.call(chart, []);
  assert.deepEqual(chart.view, { min: 0, max: 4000 });

  chart.view = { min: 0, max: 60 };
  OverlayChart.prototype.setVisible.call(chart, ['a']);
  assert.equal(chart.view, null);
});

test('chart: drag selection zooms the shared x-view to the selected range', () => {
  const chart = Object.create(OverlayChart.prototype);
  chart.options = { xMode: 'time' };
  chart.activities = [];
  chart.visibleIds = new Set();
  chart.view = { min: 0, max: 3600 };
  chart._extent = () => ({ min: 0, max: 3600 });

  assert.equal(chart._zoomToSelection(1200, 600), true);
  assert.deepEqual(chart.view, { min: 600, max: 1200 });
});

test('chart: a tiny drag selection expands to the minimum x range', () => {
  const chart = Object.create(OverlayChart.prototype);
  chart.options = { xMode: 'time' };
  chart.activities = [];
  chart.visibleIds = new Set();
  chart.view = { min: 0, max: 3600 };
  chart._extent = () => ({ min: 0, max: 3600 });

  chart._zoomToSelection(1800, 1802);
  assert.deepEqual(chart.view, { min: 1800, max: 1810 });
});

test('chart: the selection band clamps to the visible x-window', () => {
  const chart = Object.create(OverlayChart.prototype);
  chart.view = { min: 100, max: 200 };
  chart._drag = { mode: 'select', startValue: 50, currentValue: 250 };

  assert.deepEqual(chart._selectionRange(), { min: 100, max: 200 });
});

test('chart: metric panels use the focus-window plot height', () => {
  const heights = METRICS.map((metric) => metric.height);
  assert.equal(new Set(heights).size, 1);
  assert.ok(heights[0] >= 200);
});

test('chart: pace y-axis puts faster pace at the top', () => {
  const chart = Object.create(OverlayChart.prototype);
  const layout = { top: 10, plotH: 100 };
  const pace = chart._yScale({ pace: true }, { min: 240, max: 360 }, layout);
  const speed = chart._yScale({ pace: false }, { min: 240, max: 360 }, layout);

  assert.equal(pace(240), 10);
  assert.equal(pace(360), 110);
  assert.ok(pace(240) < pace(360));
  assert.equal(speed(240), 110);
  assert.equal(speed(360), 10);
});

test('chart: swim-only visible set uses pace per 100 m', () => {
  const chart = Object.create(OverlayChart.prototype);
  chart.paceKind = 'speed';
  chart.paceMode = false;
  chart.speedUnit = 'km/h';
  chart._cache = new Map();
  chart._dtCache = new Map();
  chart._panels = new Map();

  chart._syncSpeedMode([{ sport: 'swimming' }]);
  assert.equal(chart.paceMode, true);
  assert.equal(chart.speedUnit, '/100 m');

  chart._syncSpeedMode([{ sport: 'cycling' }]);
  assert.equal(chart.paceMode, false);
  assert.equal(chart.speedUnit, 'km/h');
});

test('chart: running and swimming cadence are doubled, cycling cadence is not', () => {
  const chart = Object.create(OverlayChart.prototype);
  chart.options = { smoothing: 0 };
  chart._cache = new Map();
  const cadence = METRICS.find((metric) => metric.key === 'cadence');

  const run = chart._series({
    id: 'run',
    sport: 'running',
    samples: [{ elapsed: 0, cad: 84 }],
  }, cadence);
  const swim = chart._series({
    id: 'swim',
    sport: 'swimming',
    samples: [{ elapsed: 0, cad: 30 }],
  }, cadence);
  const bike = chart._series({
    id: 'bike',
    sport: 'cycling',
    samples: [{ elapsed: 0, cad: 84 }],
  }, cadence);

  assert.deepEqual(run, [168]);
  assert.deepEqual(swim, [60]);
  assert.deepEqual(bike, [84]);
});

test('chart: swimming cadence is labelled spm', () => {
  const chart = Object.create(OverlayChart.prototype);
  chart._panels = new Map();
  chart.cadenceUnit = 'rpm';
  chart._syncCadenceMode([{ sport: 'swimming' }]);
  assert.equal(chart.cadenceUnit, 'spm');
});
