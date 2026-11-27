import test from 'node:test';
import assert from 'node:assert/strict';

import {
  activityTypeKey,
  activityTypeLabel,
  isIndoorCyclingActivity,
  isOpenWaterActivity,
} from '../js/activity-type.js';

test('activity type: pool and open-water swimming are distinct filter types', () => {
  const pool = {
    sport: 'swimming',
    sportLabel: 'Swimming',
    session: { subSport: 17 },
  };
  const openWater = {
    sport: 'swimming',
    sportLabel: 'Swimming',
    session: { subSport: 18 },
  };

  assert.equal(activityTypeKey(pool), 'swimming');
  assert.equal(activityTypeLabel(pool), 'Swimming');
  assert.equal(activityTypeKey(openWater), 'swimming:open-water');
  assert.equal(activityTypeLabel(openWater), 'Open water swimming');
  assert.equal(isOpenWaterActivity(pool), false);
  assert.equal(isOpenWaterActivity(openWater), true);
});

test('activity type: summary-only open-water swims keep the distinct type', () => {
  const summaryOnly = {
    sport: 'swimming',
    sportLabel: 'Swimming',
    summary: {
      session: { subSport: 18 },
      swimSummary: { isOpenWater: true },
    },
  };

  assert.equal(isOpenWaterActivity(summaryOnly), true);
  assert.equal(activityTypeKey(summaryOnly), 'swimming:open-water');
  assert.equal(activityTypeLabel(summaryOnly), 'Open water swimming');
});

test('activity type: cycling and indoor cycling are distinct filter types', () => {
  const outdoor = {
    sport: 'cycling',
    sportLabel: 'Cycling',
    session: { subSport: 0 },
  };
  const indoor = {
    sport: 'cycling',
    sportLabel: 'Cycling',
    session: { subSport: 6 },
  };
  const summaryOnly = {
    sport: 'cycling',
    sportLabel: 'Cycling',
    summary: { session: { subSport: 6 } },
  };
  const metadataOnly = {
    sport: 'indoor_cycling',
    sportLabel: 'Cycling',
    session: null,
  };

  assert.equal(isIndoorCyclingActivity(outdoor), false);
  assert.equal(activityTypeKey(outdoor), 'cycling');
  assert.equal(activityTypeLabel(outdoor), 'Cycling');

  assert.equal(isIndoorCyclingActivity(indoor), true);
  assert.equal(activityTypeKey(indoor), 'cycling:indoor');
  assert.equal(activityTypeLabel(indoor), 'Indoor cycling');

  assert.equal(activityTypeKey(summaryOnly), 'cycling:indoor');
  assert.equal(activityTypeLabel(summaryOnly), 'Indoor cycling');
  assert.equal(activityTypeKey(metadataOnly), 'cycling:indoor');
  assert.equal(activityTypeLabel(metadataOnly), 'Indoor cycling');
});
