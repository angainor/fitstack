import test from 'node:test';
import assert from 'node:assert/strict';

import {
  activityDuration,
  buildRunLaps,
  buildRunRoute,
  runIntervalType,
} from '../js/run.js';

test('run: recorded FIT laps win over derived splits', () => {
  const result = buildRunLaps({
    laps: [
      { distance: 1000, timer: 300, avgHr: 140 },
      { distance: 1000, timer: 320, avgHr: 145 },
    ],
    samples: [],
  });

  assert.equal(result.source, 'recorded');
  assert.equal(result.laps.length, 2);
  assert.equal(result.laps[0].pace, 300);
  assert.equal(result.laps[1].avgHr, 145);
});

test('run: FIT lap intensity classifies warmup, run, rest and cooldown', () => {
  const result = buildRunLaps({
    laps: [
      { distance: 1000, timer: 360, intensity: 2, avgHr: 120 },
      { distance: 400, timer: 90, intensity: 0, avgHr: 160 },
      { distance: 0, timer: 60, intensity: 1, avgHr: 110 },
      { distance: 800, timer: 300, intensity: 3, avgHr: 130 },
    ],
    samples: [],
  });

  assert.deepEqual(
    result.laps.map((lap) => lap.type),
    ['warmup', 'run', 'rest', 'cooldown'],
  );
  assert.equal(result.laps[2].distance, 0);
  assert.equal(result.laps[2].pace, null);
  assert.equal(runIntervalType({ distance: 0, timer: 60 }), 'rest');
  assert.equal(runIntervalType({ distance: 500, timer: 120 }), 'run');
});

test('run: recorded laps carry cadence and stride length', () => {
  const result = buildRunLaps({
    laps: [
      {
        distance: 1000,
        timer: 300,
        avgHr: 150,
        avgCadence: 90,
        totalCycles: 450,
      },
    ],
    samples: [],
  });

  assert.equal(result.laps[0].avgCadence, 90);
  assert.ok(Math.abs(result.laps[0].strideLength - 1000 / 900) < 1e-9);
});

test('run: derived splits carry cadence and stride length', () => {
  const result = buildRunLaps({
    laps: [],
    samples: [
      { dist: 0, elapsed: 0, cad: 88 },
      { dist: 500, elapsed: 150, cad: 90 },
      { dist: 1000, elapsed: 310, cad: 92 },
    ],
  });

  assert.equal(result.source, 'splits');
  assert.equal(result.laps.length, 1);
  assert.equal(result.laps[0].avgCadence, 90);
  assert.ok(
    Math.abs(result.laps[0].strideLength - 1000 / (2 * 90 * 310 / 60)) < 1e-9,
  );
});

test('run: derives 1 km splits and a final partial lap from samples', () => {
  const result = buildRunLaps({
    laps: [],
    samples: [
      { dist: 0, elapsed: 0, hr: 120 },
      { dist: 500, elapsed: 150, hr: 130 },
      { dist: 1000, elapsed: 310, hr: 140 },
      { dist: 1500, elapsed: 480, hr: 150 },
      { dist: 2100, elapsed: 660, hr: 160 },
    ],
  });

  assert.equal(result.source, 'splits');
  assert.deepEqual(result.laps.map((lap) => Math.round(lap.distance)), [1000, 1000, 100]);
  assert.deepEqual(result.laps.map((lap) => Math.round(lap.timer)), [310, 320, 30]);
  assert.equal(result.laps[0].avgHr, 130);
});

test('run: route points are downsampled with the last point preserved', () => {
  const samples = Array.from({ length: 10 }, (_, index) => ({
    lat: 60 + index * 0.001,
    lon: 10 + index * 0.001,
    elapsed: index * 60,
  }));
  const route = buildRunRoute({ samples }, 3);
  assert.equal(route.length, 3);
  assert.deepEqual(route[0], { lat: 60, lon: 10, t: 0, d: null });
  assert.deepEqual(route[2], { lat: 60.009, lon: 10.009, t: 540, d: null });
  assert.equal(activityDuration({ samples }), 540);
});
