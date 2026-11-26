import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildBikeIntervalData,
  buildBikeIntervals,
  isBikeActivity,
} from '../js/bike.js';

test('bike: recorded workout laps become interval metrics', () => {
  const intervals = buildBikeIntervals({
    laps: [
      { timer: 300, distance: 2000, avgPower: 240, avgHr: 135, avgCadence: 88 },
      { timer: 120, distance: 0, avgPower: 310, avgHr: 158, avgCadence: 94 },
      { timer: 0, distance: 0, avgPower: 0, avgHr: 0, avgCadence: 0 },
    ],
  });

  assert.equal(intervals.length, 2);
  assert.equal(intervals[0].timer, 300);
  assert.equal(intervals[0].power, 240);
  assert.equal(intervals[1].distance, 0);
  assert.equal(intervals[1].cadence, 94);
});

test('bike: only cycling and e-biking count as bike comparison activities', () => {
  assert.equal(isBikeActivity({ sport: 'cycling' }), true);
  assert.equal(isBikeActivity({ sport: 'e_biking' }), true);
  assert.equal(isBikeActivity({ sport: 'running' }), false);
});

test('bike: SMART rides without interval laps get power-detected intervals', () => {
  const samples = Array.from({ length: 360 }, (_, index) => {
    const elapsed = index * 5;
    let power = 150;
    if (elapsed >= 300 && elapsed < 600) power = 250;
    if (elapsed >= 600 && elapsed < 900) power = 100;
    if (elapsed >= 900 && elapsed < 1200) power = 250;
    return { elapsed, power, hr: 130, cad: 85 };
  });
  const activity = {
    name: 'SMART test ride',
    sport: 'cycling',
    laps: [{ timer: 1800, distance: 0, avgPower: 180 }],
    samples,
    stats: { distance: 0, duration: 1800, avgPower: 180 },
  };

  const data = buildBikeIntervalData(activity);
  assert.equal(data.source, 'auto');
  assert.ok(data.intervals.length >= 3);
  assert.equal(data.intervals[0].type, 'auto');
  assert.equal(data.intervals[0].typeLabel, 'Auto');
  assert.ok(data.intervals.some((interval) => interval.power > 220));
});

test('bike: normal multi-lap rides still use recorded intervals', () => {
  const data = buildBikeIntervalData({
    name: 'Structured ride',
    sport: 'cycling',
    laps: [
      { timer: 300, distance: 2000, avgPower: 240 },
      { timer: 120, distance: 0, avgPower: 310 },
    ],
    samples: [],
  });

  assert.equal(data.source, 'recorded');
  assert.equal(data.intervals[0].type, 'lap');
  assert.equal(data.intervals.length, 2);
});

test('bike: SMART rides without power fall back to recorded laps', () => {
  const data = buildBikeIntervalData({
    name: 'SMART no power',
    sport: 'cycling',
    laps: [{ timer: 600, distance: 0, avgPower: null }],
    samples: [],
  });

  assert.equal(data.source, 'recorded');
  assert.equal(data.intervals.length, 1);
});

test('bike: repeat groups expand into repeated template intervals', () => {
  const samples = Array.from({ length: 61 }, (_, index) => ({
    elapsed: index * 5,
    power: 100 + index,
    hr: 120,
    cad: 85,
  }));
  const template = {
    slug: 'repeat-test',
    name: 'Repeat test',
    intervals: [
      { type: 'warmup', duration: 60 },
      {
        type: 'repeat',
        repeat: 2,
        intervals: [
          { type: 'work', duration: 60 },
          { type: 'recovery', duration: 30 },
        ],
      },
      { type: 'cooldown', duration: 60 },
    ],
  };

  const data = buildBikeIntervalData({
    name: 'Repeated ride',
    sport: 'cycling',
    samples,
  }, { template });

  assert.equal(data.source, 'template');
  assert.deepEqual(
    data.intervals.map((interval) => interval.type),
    ['warmup', 'work', 'recovery', 'work', 'recovery', 'cooldown'],
  );
  assert.equal(data.intervals.length, 6);
  assert.equal(data.intervals[1].timer, 60);
  assert.equal(data.intervals[2].timer, 30);
});

test('bike: distance entries expand using cumulative distance', () => {
  const samples = Array.from({ length: 1001 }, (_, index) => ({
    elapsed: index,
    dist: index,
    power: index >= 400 && index < 800 ? 200 : 100,
    hr: 130,
    cad: 85,
  }));
  const template = {
    slug: 'distance-test',
    name: 'Distance test',
    intervals: [
      { type: 'warmup', distance: 400 },
      { type: 'work', distance: 400 },
      { type: 'cooldown', distance: 200 },
    ],
  };

  const data = buildBikeIntervalData({
    name: 'Distance ride',
    sport: 'cycling',
    samples,
  }, { template });

  assert.equal(data.source, 'template');
  assert.deepEqual(
    data.intervals.map((interval) => interval.type),
    ['warmup', 'work', 'cooldown'],
  );
  assert.ok(Math.abs(data.intervals[0].timer - 400) < 1e-6);
  assert.ok(Math.abs(data.intervals[1].timer - 400) < 1e-6);
  assert.ok(Math.abs(data.intervals[2].timer - 200) < 1e-6);
  assert.ok(Math.abs(data.intervals[1].power - 200) < 1e-6);
});

test('bike: repeats mix distance and time entries', () => {
  const samples = Array.from({ length: 401 }, (_, index) => ({
    elapsed: index,
    dist: index,
    power: 150,
    hr: 130,
    cad: 85,
  }));
  const template = {
    slug: 'mixed-test',
    name: 'Mixed test',
    intervals: [
      { type: 'warmup', duration: 60 },
      {
        type: 'repeat',
        repeat: 2,
        intervals: [
          { type: 'work', distance: 100 },
          { type: 'recovery', duration: 30 },
        ],
      },
    ],
  };

  const data = buildBikeIntervalData({
    name: 'Mixed ride',
    sport: 'cycling',
    samples,
  }, { template });

  assert.equal(data.source, 'template');
  assert.deepEqual(
    data.intervals.map((interval) => interval.type),
    ['warmup', 'work', 'recovery', 'work', 'recovery'],
  );
  assert.deepEqual(
    data.intervals.map((interval) => interval.timer),
    [60, 100, 30, 100, 30],
  );
});

test('bike: an attached workout template overrides interval detection', () => {
  const samples = [
    { elapsed: 0, power: 100, hr: 100, cad: 80 },
    { elapsed: 60, power: 100, hr: 110, cad: 82 },
    { elapsed: 120, power: 240, hr: 130, cad: 90 },
    { elapsed: 180, power: 240, hr: 140, cad: 92 },
  ];
  const template = {
    slug: 'threshold-test',
    name: 'Threshold test',
    intervals: [
      { type: 'warmup', duration: 120 },
      { type: 'work', duration: 120 },
    ],
  };

  const data = buildBikeIntervalData({
    name: 'Templated ride',
    sport: 'cycling',
    laps: [{ timer: 240, distance: 0, avgPower: 170 }],
    samples,
  }, { template });

  assert.equal(data.source, 'template');
  assert.equal(data.intervals.length, 2);
  assert.equal(data.intervals[0].type, 'warmup');
  assert.equal(data.intervals[1].type, 'work');
  assert.ok(Math.abs(data.intervals[0].power - 100) < 1e-9);
  assert.ok(Math.abs(data.intervals[1].power - 240) < 1e-9);
});
