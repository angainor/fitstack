import test from 'node:test';
import assert from 'node:assert/strict';

import { buildRunCompareHtml } from '../js/runcompare.js';

function makeRun(name, laps) {
  return {
    id: name,
    name,
    date: '2026-01-01T10:00:00Z',
    sport: 'running',
    sportLabel: 'Running',
    laps,
    samples: [],
    stats: {
      distance: laps.reduce((total, lap) => total + lap.distance, 0),
      duration: laps.reduce((total, lap) => total + lap.timer, 0),
      avgSpeed: 3,
      avgHr: 140,
      avgCadence: 90,
      elevationGain: 10,
    },
  };
}

test('run comparison: type filters, column toggles and interval lengths', () => {
  const html = buildRunCompareHtml([
    makeRun('Structured', [
      {
        distance: 1000, timer: 360, intensity: 2, avgHr: 120,
        avgCadence: 90, totalCycles: 540,
      },
      {
        distance: 400, timer: 80, intensity: 0, avgHr: 165,
        avgCadence: 92, totalCycles: 123,
      },
      { distance: 0, timer: 60, intensity: 1, avgHr: 110 },
      {
        distance: 800, timer: 300, intensity: 3, avgHr: 130,
        avgCadence: 88, totalCycles: 440,
      },
    ]),
    makeRun('Steady', [
      {
        distance: 5000, timer: 1500, intensity: 0, avgHr: 145,
        avgCadence: 89, totalCycles: 2225,
      },
    ]),
  ]);

  assert.match(html, /data-interval-filter="warmup"/);
  assert.match(html, /data-interval-filter="rest"/);
  assert.match(html, /data-column-filter="dist"/);
  assert.match(html, /data-column-filter="cadence"/);
  assert.match(html, /data-column-filter="stride"/);
  assert.match(html, /Length <span class="th-unit">\[km\]<\/span>/);
  assert.match(html, /Cum\. dist <span class="th-unit">\[km\]<\/span>/);
  assert.match(html, /Cadence <span class="th-unit">\[spm\]<\/span>/);
  assert.match(html, /Stride <span class="th-unit">\[m\]<\/span>/);
  assert.match(html, /class="summary-row"/);
  assert.match(html, />Summary</);
  assert.match(html, /class="type-badge type-warmup"/);
  assert.match(html, /class="type-badge type-rest"/);
  assert.match(html, /0\.40/);
  assert.match(html, /0\.93/);
  assert.match(html, /data-lap-types="warmup"/);
  assert.match(html, /data-lap-types="run"/);
  assert.match(html, /data-lap-type="rest"/);
  assert.match(html, /Effective Running VO2max/);
  assert.match(html, /Whole activity/);
  assert.match(html, /10-min rolling/);
  assert.match(html, /rowspan="2"/);
  assert.match(html, /0 windows/);
});

test('run comparison: shows 10-minute rolling VO2max windows', () => {
  const run = makeRun('Long run', [
    {
      distance: 8100, timer: 2700, intensity: 0, avgHr: 150,
      avgCadence: 90, totalCycles: 4050,
    },
  ]);
  run.samples = Array.from({ length: 2700 }, (_, elapsed) => ({
    elapsed,
    dist: elapsed * 3,
    hr: 150,
    alt: 100,
  }));

  const html = buildRunCompareHtml([run], {
    athleteProfile: {
      maxHrHistory: [{ date: '2026-01-01', maxHr: 190 }],
    },
  });

  assert.match(html, /Effective Running VO2max/);
  assert.match(html, /20 windows/);
  assert.match(html, /Whole activity/);
  assert.match(html, /10-min rolling/);
});
