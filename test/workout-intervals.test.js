import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildRunWorkoutLaps,
  buildSwimWorkoutIntervals,
} from '../js/workout-intervals.js';

const samples = Array.from({ length: 201 }, (_, index) => ({
  elapsed: index,
  dist: index,
  hr: 120 + (index % 20),
  cad: 80 + (index % 10),
}));

test('workout intervals: run time and distance repeats', () => {
  const result = buildRunWorkoutLaps({ samples }, {
    slug: 'run-test',
    intervals: [
      { type: 'warmup', duration: 30 },
      {
        type: 'repeat',
        repeat: 2,
        intervals: [
          { type: 'work', distance: 50 },
          { type: 'recovery', duration: 20 },
        ],
      },
    ],
  });

  assert.equal(result.source, 'workout');
  assert.deepEqual(
    result.laps.map((lap) => lap.type),
    ['warmup', 'run', 'recovery', 'run', 'recovery'],
  );
  assert.equal(result.laps[0].timer, 30);
  assert.equal(result.laps[1].distance, 50);
  assert.equal(result.laps[1].timer, 50);
  assert.ok(result.laps[1].pace > 0);
  assert.ok(result.laps[1].avgHr >= 120);
  assert.ok(result.laps[1].avgCadence >= 80);
  assert.ok(Number.isFinite(result.laps[1].strideLength));
});

test('workout intervals: swim rows drop stroke and SWOLF fields', () => {
  const intervals = buildSwimWorkoutIntervals({ samples }, {
    slug: 'swim-test',
    intervals: [
      { type: 'work', distance: 100 },
      { type: 'recovery', duration: 20 },
    ],
  });

  assert.deepEqual(intervals.map((interval) => interval.type), ['swim', 'recovery']);
  assert.equal(intervals[0].strokeLabel, 'Workout');
  assert.equal(intervals[0].distance, 100);
  assert.ok(intervals[0].pace > 0);
  assert.equal(intervals[0].strokes, null);
  assert.equal(intervals[0].swolf, null);
});
