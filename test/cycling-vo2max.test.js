import test from 'node:test';
import assert from 'node:assert/strict';

import {
  cyclingVo2maxFromAverages,
  cyclingVo2maxWindows,
  estimateCyclingVo2max,
  steadyCyclingEfforts,
} from '../js/cycling-vo2max.js';

function activityFromSegments(segments) {
  const samples = [];
  let t = 0;
  for (const [duration, power, hr] of segments) {
    for (let second = 0; second < duration; second += 1) {
      samples.push({ t, power, hr });
      t += 1;
    }
  }
  return { samples };
}

const profile = { weightKg: 75, restingHr: 50, maxHr: 180 };

test('cycling VO2max: steady efforts estimate ACSM', () => {
  const activity = activityFromSegments([
    [120, 100, 120],
    [600, 200, 150],
    [120, 100, 125],
    [600, 240, 170],
    [120, 100, 125],
    [600, 220, 160],
    [120, 100, 125],
  ]);
  const result = estimateCyclingVo2max(activity, profile);

  assert.equal(result.efforts.length, 3);
  assert.ok(Number.isFinite(result.acsm));
  assert.ok(result.acsm > 30 && result.acsm < 70);
  assert.ok(result.acsmEfforts.length >= 1);
  assert.equal(result.regression, undefined);
});

test('cycling VO2max: summary averages use the same session estimate', () => {
  const value = cyclingVo2maxFromAverages({
    power: 200,
    hr: 150,
    ...profile,
  });

  assert.ok(Number.isFinite(value));
  assert.ok(Math.abs(value - 45.5) < 0.1);
  assert.equal(cyclingVo2maxFromAverages({
    power: 200,
    hr: 90,
    ...profile,
  }), null);
});

test('cycling VO2max: millisecond timestamps are normalized to seconds', () => {
  const activity = activityFromSegments([
    [600, 200, 150],
    [120, 100, 125],
    [600, 240, 170],
    [120, 100, 125],
    [600, 220, 160],
  ]);
  for (const sample of activity.samples) sample.t *= 1000;
  const result = estimateCyclingVo2max(activity, profile);

  assert.equal(result.efforts.length, 3);
  assert.ok(Number.isFinite(result.acsm));
});

test('cycling VO2max: one constant power has ACSM', () => {
  const activity = activityFromSegments([[1200, 220, 160]]);
  const result = estimateCyclingVo2max(activity, profile);

  assert.equal(result.efforts.length, 1);
  assert.ok(Number.isFinite(result.acsm));
});

test('cycling VO2max: short intervals have no steady window', () => {
  const segments = [];
  for (let index = 0; index < 10; index += 1) {
    segments.push([30, 300, 160], [210, 100, 120]);
  }
  const result = estimateCyclingVo2max(activityFromSegments(segments), profile);

  assert.equal(result.efforts.length, 0);
  assert.equal(result.acsm, null);
  assert.match(result.reasons.acsm, /steady/);
});

test('cycling VO2max: missing profile values are named', () => {
  const activity = activityFromSegments([
    [600, 200, 150],
    [120, 100, 125],
    [600, 240, 170],
    [120, 100, 125],
    [600, 220, 160],
  ]);

  const noWeight = estimateCyclingVo2max(activity, { restingHr: 50, maxHr: 180 });
  assert.equal(noWeight.acsm, null);
  assert.match(noWeight.reasons.acsm, /body weight/);

  const noRest = estimateCyclingVo2max(activity, { weightKg: 75, maxHr: 180 });
  assert.equal(noRest.acsm, null);
  assert.match(noRest.reasons.acsm, /resting HR/);

  const noMax = estimateCyclingVo2max(activity, { weightKg: 75, restingHr: 50 });
  assert.equal(noMax.acsm, null);
  assert.match(noMax.reasons.acsm, /max HR/);
});

test('cycling VO2max: no steady windows falls back to session averages', () => {
  const segments = [];
  for (let index = 0; index < 10; index += 1) {
    segments.push([30, 300, 160], [210, 100, 120]);
  }
  const activity = activityFromSegments(segments);
  activity.stats = { avgPower: 180, avgHr: 150 };
  const result = estimateCyclingVo2max(activity, profile);

  assert.equal(result.efforts.length, 0);
  assert.equal(result.acsmSource, 'average');
  assert.ok(Number.isFinite(result.acsm));
});

test('cycling VO2max: steady windows report duration, power and HR', () => {
  const efforts = steadyCyclingEfforts(activityFromSegments([[600, 220, 160]]));

  assert.equal(efforts.length, 1);
  assert.equal(efforts[0].duration, 300);
  assert.ok(Math.abs(efforts[0].power - 220) < 0.001);
  assert.ok(Math.abs(efforts[0].hr - 160) < 0.001);
});

test('cycling VO2max: a five-minute ramp is not steady', () => {
  const samples = [];
  for (let t = 0; t < 300; t += 1) {
    samples.push({
      t,
      power: 200 + (20 * t) / 299,
      hr: 150 + (10 * t) / 299,
    });
  }
  const efforts = steadyCyclingEfforts({ samples });

  assert.equal(efforts.length, 0);
});

test('cycling VO2max: a single 10-minute rolling window series starts after 15 minutes', () => {
  const activity = activityFromSegments([
    [900, 90, 115],
    [1800, 200, 150],
  ]);
  const windows = cyclingVo2maxWindows(activity, profile);

  assert.equal(windows.length, 1);
  assert.equal(windows[0].seconds, 600);
  assert.equal(windows[0].count, 20);
  assert.ok(Math.abs(windows[0].mean - 45.5) < 0.1);
  assert.ok(Math.abs(windows[0].min - windows[0].mean) < 0.001);
  assert.ok(Math.abs(windows[0].max - windows[0].mean) < 0.001);
});
