import test from 'node:test';
import assert from 'node:assert/strict';

import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  vo2maxOptions,
} from '../js/settings.js';
import { effectiveVo2max } from '../js/vo2max.js';

test('settings: default correction is +2/-1 with factor 1', () => {
  const settings = normalizeSettings(DEFAULT_SETTINGS);
  assert.equal(settings.vo2max.useElevationCorrection, true);
  assert.equal(settings.vo2max.positiveElevation, 2);
  assert.equal(settings.vo2max.negativeElevation, -1);
  assert.equal(settings.vo2max.correctionFactor, 1);
});

test('settings: VO2max options pass through the correction controls', () => {
  const options = vo2maxOptions({
    vo2max: {
      useElevationCorrection: false,
      positiveElevation: 5,
      negativeElevation: -4,
      correctionFactor: 0.99,
    },
  });
  assert.equal(options.useElevationCorrection, false);
  assert.equal(options.positiveCorrection, 5);
  assert.equal(options.negativeCorrection, -4);
  assert.equal(options.correctionFactor, 0.99);
});

test('VO2max: display factor scales the result', () => {
  const base = effectiveVo2max({
    distanceMeters: 10000,
    durationSeconds: 3600,
    avgHr: 150,
    maxHr: 190,
  });
  const corrected = effectiveVo2max({
    distanceMeters: 10000,
    durationSeconds: 3600,
    avgHr: 150,
    maxHr: 190,
    correctionFactor: 0.98,
  });
  assert.ok(Math.abs(corrected - base * 0.98) < 1e-9);
});

test('VO2max: disabling elevation correction ignores ascent/descent', () => {
  const base = effectiveVo2max({
    distanceMeters: 10000,
    durationSeconds: 3600,
    avgHr: 150,
    maxHr: 190,
  });
  const disabled = effectiveVo2max({
    distanceMeters: 10000,
    durationSeconds: 3600,
    avgHr: 150,
    maxHr: 190,
    ascentM: 200,
    descentM: 200,
    useElevationCorrection: false,
  });
  assert.equal(disabled, base);
});
