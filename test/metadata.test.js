import test from 'node:test';
import assert from 'node:assert/strict';

import { activityMetadataFromIndex, applyIndexNames } from '../js/metadata.js';

test('metadata: index maps files to Garmin names and sports', () => {
  const metadata = activityMetadataFromIndex(JSON.stringify({
    updatedAt: '2026-11-25T18:00:00+00:00',
    activities: {
      111: {
        file: '2026-11-24_0930_cycling_111.fit',
        name: 'Morning Ride',
        sport: 'cycling',
      },
      222: {
        file: 'run.tcx',
        name: 'Lunch Run',
        sport: 'running',
      },
    },
  }));

  assert.deepEqual(metadata['2026-11-24_0930_cycling_111.fit'], {
    name: 'Morning Ride',
    sport: 'cycling',
  });
  assert.equal(metadata['run.tcx'].name, 'Lunch Run');
});

test('metadata: malformed entries are ignored', () => {
  const metadata = activityMetadataFromIndex(JSON.stringify({
    activities: {
      bad: null,
      numberFile: { file: 5, name: 'nope' },
      nameless: { file: 'a.fit' },
    },
  }));

  assert.deepEqual(metadata, {
    'a.fit': { name: null, sport: null },
  });
});

test('metadata: wrong structure and invalid JSON are handled', () => {
  assert.deepEqual(activityMetadataFromIndex('{}'), {});
  assert.deepEqual(activityMetadataFromIndex('{"activities": null}'), {});
  assert.throws(() => activityMetadataFromIndex('{not json'), SyntaxError);
});

test('metadata: full index names replace sanitized snapshot names', () => {
  const key = '2026-12-01_1331_sweet_spot_90_classic_3x20_25256748698.fit';
  const snapshot = {
    activities: [
      {
        key,
        name: 'Sweet Spot 90 Classic 3x20',
        summary: { name: 'Sweet Spot 90 Classic 3x20' },
      },
      { key: 'other.fit', name: 'Other', summary: {} },
    ],
  };

  const changed = applyIndexNames(snapshot, {
    [key]: { name: 'Sweet-Spot @90% - Classic 3x20' },
  });

  assert.equal(changed, 1);
  assert.equal(snapshot.activities[0].name, 'Sweet-Spot @90% - Classic 3x20');
  assert.equal(snapshot.activities[0].summary.name, 'Sweet-Spot @90% - Classic 3x20');
  assert.equal(snapshot.activities[1].name, 'Other');
  assert.equal(applyIndexNames({}, {}), 0);
});
