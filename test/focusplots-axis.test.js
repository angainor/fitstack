import test from 'node:test';
import assert from 'node:assert/strict';

import { buildFocusPlots, focusPlotCss } from '../js/focusplots.js';

const speed = {
  key: 'speed',
  label: 'Speed',
  short: 'Speed',
  unit: 'km/h',
  value: (sample) => sample.speed,
  format: (value) => String(value),
  minZero: true,
};

function series(name, date, samples) {
  return {
    name,
    date,
    color: '#4dabf7',
    dash: [],
    samples,
    intervals: [],
  };
}

test('focus plots: an activity without distance opens on elapsed time', () => {
  const html = buildFocusPlots({
    sport: 'bike',
    metrics: [speed],
    series: [
      series('With distance', '2025-12-07', [
        { elapsed: 0, dist: 0, speed: 5 },
        { elapsed: 10, dist: 100, speed: 6 },
      ]),
      series('No distance', '2026-01-27', [
        { elapsed: 0, dist: 0 },
        { elapsed: 10, dist: 0 },
      ]),
    ],
  });

  assert.match(html, /data-plot-axis="time" aria-pressed="true"/);
  assert.match(html, /data-plot-axis="distance" aria-pressed="false" disabled/);
  assert.match(html, /1 activity has no distance data/);
  assert.match(html, /No Speed data: No distance \(2026-01-27\)/);
});

test('focus plots: all activities with distance keep the distance axis', () => {
  const html = buildFocusPlots({
    sport: 'bike',
    metrics: [speed],
    series: [
      series('A', '2025-12-07', [
        { elapsed: 0, dist: 0, speed: 5 },
        { elapsed: 10, dist: 100, speed: 6 },
      ]),
      series('B', '2026-01-27', [
        { elapsed: 0, dist: 0, speed: 4 },
        { elapsed: 10, dist: 90, speed: 5 },
      ]),
    ],
  });

  assert.match(html, /data-plot-axis="distance" aria-pressed="true"/);
  assert.doesNotMatch(html, /data-plot-axis="distance"[^>]*disabled/);
  assert.doesNotMatch(html, /No Speed data/);
});

test('focus plots: every activity has a legend checkbox', () => {
  const html = buildFocusPlots({
    sport: 'bike',
    metrics: [speed],
    series: [
      series('A', '2025-12-07', [
        { elapsed: 0, dist: 0, speed: 5 },
        { elapsed: 10, dist: 100, speed: 6 },
      ]),
      series('B', '2026-01-27', [
        { elapsed: 0, dist: 0, speed: 4 },
        { elapsed: 10, dist: 90, speed: 5 },
      ]),
    ],
  });

  assert.match(html, /class="plot-legend-item" data-plot-series-item="0"/);
  assert.match(html, /data-plot-series-toggle="0" checked/);
  assert.match(html, /data-plot-series-toggle="1" checked/);
  assert.match(html, /data-plot-series="0"/);
  assert.match(html, /data-plot-series="1"/);

  const css = focusPlotCss({
    text: '#ffffff',
    muted: '#94a3b8',
    border: '#334155',
    panel: '#0f172a',
    panel2: '#162033',
  });
  assert.match(css, /\.plot-legend \{[^}]*flex-direction:column/);
  assert.match(css, /\.plot-legend-item\.is-off/);
});

test('focus plots: indoor bike defaults to time but keeps distance selectable', () => {
  const first = series('Indoor A', '2025-12-07', [
    { elapsed: 0, dist: 0, speed: 5 },
    { elapsed: 10, dist: 100, speed: 6 },
  ]);
  const second = series('Indoor B', '2026-01-27', [
    { elapsed: 0, dist: 0, speed: 4 },
    { elapsed: 10, dist: 90, speed: 5 },
  ]);
  first.indoor = true;
  second.indoor = true;

  const html = buildFocusPlots({
    sport: 'bike',
    metrics: [speed],
    series: [first, second],
  });

  assert.match(html, /data-default-axis="time"/);
  assert.match(html, /data-plot-axis="time" aria-pressed="true"/);
  assert.match(html, /data-plot-axis="distance" aria-pressed="false"/);
  assert.doesNotMatch(html, /data-plot-axis="distance"[^>]*disabled/);
  assert.match(html, /Indoor activities: distance is approximate/);
});
