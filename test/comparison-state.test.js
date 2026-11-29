import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildComparisonSnapshot,
  resolveComparisonSnapshot,
} from '../js/comparison-state.js';

const activities = [
  { id: 'a', sourceName: 'a.fit', name: 'A' },
  { id: 'b', sourceName: 'b.fit', name: 'B' },
];

test('comparison state: snapshot keeps activity keys and view state', () => {
  const snapshot = buildComparisonSnapshot({
    activities,
    visible: new Set(['a']),
    compareSelection: new Set(['a', 'b']),
    baselineId: 'a',
    options: { xMode: 'distance', smoothing: 15, metrics: new Set(['hr', 'pace']) },
  });

  assert.deepEqual(snapshot.activities, [
    { key: 'a.fit', name: 'A' },
    { key: 'b.fit', name: 'B' },
  ]);
  assert.deepEqual(snapshot.visible, ['a.fit']);
  assert.deepEqual(snapshot.compare, ['a.fit', 'b.fit']);
  assert.equal(snapshot.baseline, 'a.fit');
  assert.deepEqual(snapshot.options, {
    xMode: 'distance', smoothing: 15, metrics: ['hr', 'pace'],
  });
});

test('comparison state: distance is the default x-axis mode', () => {
  const snapshot = buildComparisonSnapshot({
    activities,
    visible: new Set(['a']),
    compareSelection: new Set(['a']),
    baselineId: 'a',
    options: { smoothing: 0, metrics: new Set(['hr']) },
  });

  assert.equal(snapshot.options.xMode, 'distance');
  assert.equal(
    resolveComparisonSnapshot(snapshot, activities).options.xMode,
    'distance',
  );
});

test('comparison state: a saved time axis restores as distance', () => {
  const snapshot = buildComparisonSnapshot({
    activities,
    visible: new Set(['a']),
    compareSelection: new Set(['a']),
    baselineId: 'a',
    options: { xMode: 'time', smoothing: 30, metrics: new Set(['hr']) },
  });

  assert.equal(snapshot.options.xMode, 'time');
  assert.equal(
    resolveComparisonSnapshot(snapshot, activities).options.xMode,
    'distance',
  );
});

test('comparison state: 15 s smoothing is the default', () => {
  const snapshot = buildComparisonSnapshot({
    activities,
    visible: new Set(['a']),
    compareSelection: new Set(['a']),
    baselineId: 'a',
    options: { metrics: new Set(['hr']) },
  });

  assert.equal(snapshot.options.smoothing, 15);
  assert.equal(
    resolveComparisonSnapshot(snapshot, activities).options.smoothing,
    15,
  );
});

test('comparison state: restore reports missing files and maps ids', () => {
  const snapshot = buildComparisonSnapshot({
    activities,
    visible: new Set(['b']),
    compareSelection: new Set(['a', 'b']),
    baselineId: 'b',
    options: { xMode: 'distance', smoothing: 5, metrics: new Set(['hr']) },
  });

  const resolved = resolveComparisonSnapshot(snapshot, activities);
  assert.deepEqual(resolved.missing, []);
  assert.deepEqual(resolved.visibleIds, ['b']);
  assert.deepEqual(resolved.compareIds, ['a', 'b']);
  assert.equal(resolved.baselineId, 'b');
  assert.deepEqual(resolved.options, {
    xMode: 'distance', smoothing: 5, metrics: ['hr'],
  });

  const partial = resolveComparisonSnapshot(snapshot, [activities[0]]);
  assert.deepEqual(partial.missing, ['B']);
  assert.deepEqual(partial.visibleIds, []);
  assert.deepEqual(partial.compareIds, ['a']);

  const none = resolveComparisonSnapshot(snapshot, []);
  assert.deepEqual(none.missing, ['A', 'B']);
  assert.deepEqual(none.visibleIds, []);
  assert.deepEqual(none.compareIds, []);
  assert.equal(none.baselineId, null);
});

test('comparison state: snapshot carries an activity summary', () => {
  const snapshot = buildComparisonSnapshot({
    activities: [{
      id: 'a',
      sourceName: 'a.fit',
      name: 'A',
      sport: 'running',
      date: '2026-11-27T10:00:00.000Z',
      stats: { distance: 10000, duration: 3600 },
      channels: { hr: true },
      samples: [],
      laps: [],
    }],
    visible: new Set(['a']),
    compareSelection: new Set(['a']),
    baselineId: 'a',
    options: { xMode: 'time', smoothing: 0, metrics: new Set(['hr']) },
  });

  assert.equal(snapshot.activities[0].summary.stats.distance, 10000);
  assert.equal(snapshot.activities[0].summary.sport, 'running');
});

test('comparison state: an explicit null cache id drops a stale cache entry', () => {
  const cacheId = `${'b'.repeat(64)}.fit`;
  const snapshot = buildComparisonSnapshot({
    activities: [{ ...activities[0], cache: cacheId }],
    visible: new Set(['a']),
    compareSelection: new Set(['a']),
    baselineId: 'a',
    options: { xMode: 'time', smoothing: 0, metrics: new Set(['hr']) },
    cacheById: new Map([['a', null]]),
  });

  assert.equal('cache' in snapshot.activities[0], false);
});

test('comparison state: snapshot carries cached activity file ids', () => {
  const cacheId = `${'a'.repeat(64)}.fit`;
  const snapshot = buildComparisonSnapshot({
    activities: [
      { ...activities[0], cache: `${'b'.repeat(64)}.fit` },
      activities[1],
    ],
    visible: new Set(['a']),
    compareSelection: new Set(['a']),
    baselineId: 'a',
    options: { xMode: 'time', smoothing: 0, metrics: new Set(['hr']) },
    cacheById: new Map([['a', cacheId]]),
  });

  assert.equal(snapshot.activities[0].cache, cacheId);
  assert.equal('cache' in snapshot.activities[1], false);

  const preserved = buildComparisonSnapshot({
    activities: [{ ...activities[0], cache: cacheId }],
    visible: new Set(['a']),
    compareSelection: new Set(['a']),
    baselineId: 'a',
    options: { xMode: 'time', smoothing: 0, metrics: new Set(['hr']) },
  });
  assert.equal(preserved.activities[0].cache, cacheId);
});
