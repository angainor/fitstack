import test from 'node:test';
import assert from 'node:assert/strict';

import { cleanActivityName } from '../js/model.js';

test('model: display names drop sync date, underscores and trailing Garmin id', () => {
  assert.equal(
    cleanActivityName('2026-08-25_1243_asker_trail_running_vestmarka_30k_24110334958'),
    'asker trail running vestmarka 30k',
  );
  assert.equal(
    cleanActivityName('2026-05-19_1144_oslo_running_229354466'),
    'oslo running',
  );
  assert.equal(cleanActivityName('My_Run'), 'My Run');
  assert.equal(cleanActivityName('Morning Run'), 'Morning Run');
});
