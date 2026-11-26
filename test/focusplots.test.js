import test from 'node:test';
import assert from 'node:assert/strict';

import { intervalsWithTimes } from '../js/focusplots.js';

test('focus plots: distance bands follow cumulative interval distances', () => {
  const intervals = [
    { type: 'warmup', timer: 600, distance: 2000 },
    { type: 'run', timer: 240, distance: 1000 },
    { type: 'recovery', timer: 90, distance: 200 },
    { type: 'run', timer: 240, distance: 1000 },
  ];

  const resolved = intervalsWithTimes(intervals);
  assert.deepEqual(
    resolved.map((interval) => [interval.startDistance, interval.endDistance]),
    [[0, 2000], [2000, 3000], [3000, 3200], [3200, 4200]],
  );
  assert.equal(resolved[1].distanceKnown, true);
});

test('focus plots: explicit interval times keep their own cumulative distances', () => {
  const resolved = intervalsWithTimes([
    { type: 'warmup', start: 0, end: 120, distance: 400 },
    { type: 'work', start: 120, end: 360, distance: 1200 },
  ]);

  assert.deepEqual(
    resolved.map((interval) => [
      interval.start,
      interval.end,
      interval.startDistance,
      interval.endDistance,
    ]),
    [[0, 120, 0, 400], [120, 360, 400, 1600]],
  );
});

test('focus plots: intervals without a distance stay unknown', () => {
  const [interval] = intervalsWithTimes([{ type: 'auto', timer: 60 }]);
  assert.equal(interval.distanceKnown, false);
  assert.equal(interval.startDistance, 0);
  assert.equal(interval.endDistance, 0);
});
