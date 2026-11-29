import test from 'node:test';
import assert from 'node:assert/strict';

import { cleanActivityName } from '../js/model.js';
import { activityFromSummary } from '../js/activity-summary.js';

test('model: display names drop sync date, underscores and trailing Garmin id', () => {
  assert.equal(
    cleanActivityName('2026-08-25_1243_asker_trail_running_vestmarka_30k_24110334958'),
    'Asker Trail Running Vestmarka 30k',
  );
  assert.equal(
    cleanActivityName('2026-05-19_1144_oslo_running_229354466'),
    'Oslo Running',
  );
  assert.equal(cleanActivityName('My_Run'), 'My Run');
  assert.equal(cleanActivityName('Morning Run'), 'Morning Run');
});

test('model: display names capitalize all-lowercase words but preserve mixed case', () => {
  assert.equal(cleanActivityName('asker running'), 'Asker Running');
  assert.equal(cleanActivityName('asker_XC_skiing'), 'Asker XC Skiing');
  assert.equal(cleanActivityName('iFIT_workout'), 'iFIT Workout');
  assert.equal(cleanActivityName('3x8_min'), '3x8 Min');
});

test('model: saved summary names are capitalized when restored', () => {
  const activity = activityFromSummary({
    key: 'run.fit',
    name: 'asker running',
    summary: { name: 'asker running', sport: 'running' },
  });
  assert.equal(activity.name, 'Asker Running');
});
