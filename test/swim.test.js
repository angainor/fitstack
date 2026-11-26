import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildSwimGroups,
  buildSwimIntervals,
  buildSwimSummary,
  isSwimActivity,
} from '../js/swim.js';
import { fmtSwimPace } from '../js/format.js';

test('swim: excludes rest and drill laps, groups by distance', () => {
  const activity = {
    sport: 'swimming',
    laps: [
      { distance: 100, timer: 100, swimStroke: 0, avgHr: 130 },
      { distance: 100, timer: 110, swimStroke: 0, avgHr: 135 },
      { distance: 100, timer: 90, swimStroke: 0, avgHr: 140 },
      { distance: 200, timer: 210, swimStroke: 0, avgHr: 145 },
      { distance: 100, timer: 120, swimStroke: 4, avgHr: 120 },
      { distance: 0, timer: 60, swimStroke: 0, avgHr: 100 },
    ],
  };

  const groups = buildSwimGroups(activity, '0');
  assert.equal(groups.length, 2);

  const hundred = groups.find((group) => group.distance === 100);
  assert.equal(hundred.count, 3);
  assert.equal(hundred.best, 90);
  assert.equal(hundred.median, 100);
  assert.equal(hundred.avgHr, 135);

  const twoHundred = groups.find((group) => group.distance === 200);
  assert.equal(twoHundred.count, 1);
  assert.equal(twoHundred.best, 105);
  assert.ok(isSwimActivity(activity));
});

test('swim: stroke filtering and pace formatting', () => {
  const activity = {
    sport: 'swimming',
    laps: [
      { distance: 50, timer: 50, swimStroke: 0 },
      { distance: 50, timer: 60, swimStroke: 1 },
    ],
  };

  const freestyle = buildSwimGroups(activity, '0');
  assert.equal(freestyle.length, 1);
  assert.equal(freestyle[0].strokeLabel, 'Freestyle');

  const backstroke = buildSwimGroups(activity, '1');
  assert.equal(backstroke.length, 1);
  assert.equal(backstroke[0].strokeLabel, 'Backstroke');

  assert.equal(fmtSwimPace(93.4), '1:33');
  assert.equal(fmtSwimPace(59.6), '1:00');
});

test('swim: summary uses lap distance and non-drill stroke metrics', () => {
  const activity = {
    sport: 'swimming',
    poolLength: 25,
    stats: { distance: 300, duration: 400 },
    session: { timer: 320, totalCycles: 80, numActiveLengths: 12 },
    laps: [
      { distance: 200, timer: 200, swimStroke: 0, totalCycles: 80, numActiveLengths: 8 },
      { distance: 100, timer: 60, swimStroke: 4, totalCycles: 0, numActiveLengths: 4 },
      { distance: 0, timer: 40, swimStroke: 0, totalCycles: 0, numActiveLengths: 0 },
    ],
  };

  const summary = buildSwimSummary(activity);
  assert.equal(summary.distance, 300);
  assert.equal(summary.timer, 320);
  assert.equal(summary.totalStrokes, 80);
  assert.equal(summary.activeLengths, 8);
  assert.equal(summary.avgPace, 100);
  assert.equal(summary.avgCadence, 24);
  assert.equal(summary.avgStrokePerLength, 10);
  assert.equal(summary.swolf, 35);
});

test('swim: open water falls back to recorded distance and has no pool metrics', () => {
  const activity = {
    sport: 'swimming',
    poolLength: null,
    stats: { distance: 1500, duration: 1800 },
    session: {
      subSport: 18,
      timer: 1750,
      totalCycles: null,
      numActiveLengths: null,
    },
    laps: [
      { distance: 1000, timer: 1000, swimStroke: 0 },
    ],
  };

  const summary = buildSwimSummary(activity);
  assert.equal(summary.distance, 1500);
  assert.equal(summary.timer, 1750);
  assert.equal(summary.avgPace, (1750 / 1500) * 100);
  assert.equal(summary.totalStrokes, null);
  assert.equal(summary.avgStrokePerLength, null);
  assert.equal(summary.swolf, null);
});

test('swim: all intervals classify rest, drill, warmup, swim and cooldown', () => {
  const intervals = buildSwimIntervals({
    laps: [
      {
        distance: 300,
        timer: 300,
        intensity: 2,
        swimStroke: 0,
        totalCycles: 120,
        numActiveLengths: 12,
        avgHr: 110,
      },
      {
        distance: 100,
        timer: 60,
        swimStroke: 4,
        totalCycles: 0,
        numActiveLengths: 4,
      },
      { distance: 0, timer: 30, intensity: 1 },
      {
        distance: 100,
        timer: 100,
        swimStroke: 0,
        totalCycles: 40,
        numActiveLengths: 4,
        avgHr: 130,
      },
      {
        distance: 100,
        timer: 110,
        intensity: 3,
        swimStroke: 0,
        totalCycles: 40,
        numActiveLengths: 4,
      },
    ],
  });

  assert.deepEqual(
    intervals.map((interval) => interval.type),
    ['warmup', 'drill', 'rest', 'swim', 'cooldown'],
  );
  assert.equal(intervals[0].pace, 100);
  assert.equal(intervals[0].swolf, 35);
  assert.equal(intervals[0].cadence, 24);
  assert.equal(intervals[1].swolf, null);
  assert.equal(intervals[1].cadence, null);
  assert.equal(intervals[2].pace, null);
  assert.equal(intervals[2].cadence, null);
  assert.equal(intervals[3].strokeLabel, 'Freestyle');
  assert.equal(intervals[3].swolf, 35);
  assert.equal(intervals[3].cadence, 24);
  assert.equal(intervals[4].typeLabel, 'Cooldown');
});
