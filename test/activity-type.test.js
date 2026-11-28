import test from 'node:test';
import assert from 'node:assert/strict';

import {
  activityTypeKey,
  activityTypeLabel,
  isGenericActivityType,
  isIndoorCyclingActivity,
  isOpenWaterActivity,
  isTrailRunningActivity,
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

test('activity type: running and trail running are distinct filter types', () => {
  const road = {
    sport: 'running',
    sportLabel: 'Running',
    session: { subSport: 0 },
  };
  const trail = {
    sport: 'running',
    sportLabel: 'Running',
    session: { subSport: 3 },
  };
  const summaryOnly = {
    sport: 'running',
    sportLabel: 'Running',
    summary: { session: { subSport: 3 } },
  };
  const metadataOnly = {
    sport: 'trail_running',
    sportLabel: 'trail running',
    session: null,
  };

  assert.equal(isTrailRunningActivity(road), false);
  assert.equal(activityTypeKey(road), 'running');
  assert.equal(activityTypeLabel(road), 'Running');

  assert.equal(isTrailRunningActivity(trail), true);
  assert.equal(activityTypeKey(trail), 'running:trail');
  assert.equal(activityTypeLabel(trail), 'Trail running');

  assert.equal(activityTypeKey(summaryOnly), 'running:trail');
  assert.equal(activityTypeLabel(summaryOnly), 'Trail running');
  assert.equal(activityTypeKey(metadataOnly), 'running:trail');
  assert.equal(activityTypeLabel(metadataOnly), 'Trail running');
});

test('activity type: generic Sport N buckets are excluded from grouped totals', () => {
  const sport52 = {
    sport: 'sport_52',
    sportLabel: 'sport 52',
    session: null,
  };
  const sport54 = {
    sport: 'sport_54',
    sportLabel: 'sport 54',
    session: null,
  };
  const generic = {
    sport: 'generic',
    sportLabel: 'Activity',
    session: null,
  };
  const hiking = {
    sport: 'hiking',
    sportLabel: 'Hiking',
    session: null,
  };

  assert.equal(isGenericActivityType(sport52), true);
  assert.equal(isGenericActivityType(sport54), true);
  assert.equal(isGenericActivityType(generic), false);
  assert.equal(isGenericActivityType(hiking), false);
});
