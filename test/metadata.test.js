import test from 'node:test';
import assert from 'node:assert/strict';

import { activityMetadataFromIndex } from '../js/metadata.js';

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
