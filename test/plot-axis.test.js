import test from 'node:test';
import assert from 'node:assert/strict';

import {
  applyDefaultAxisBounds,
  DEFAULT_CADENCE_MIN,
  DEFAULT_HR_MIN,
  DEFAULT_PACE_MAX,
} from '../js/plot-axis.js';
import { buildFocusPlots } from '../js/focusplots.js';

test('plot axes: default bounds clamp HR, pace and cadence', () => {
  const hr = { defaultMin: DEFAULT_HR_MIN };
  const lowHr = applyDefaultAxisBounds(hr, 60, 160, 54, 166);
  assert.equal(lowHr.min, 80);

  const highHr = applyDefaultAxisBounds(hr, 120, 160, 110, 166);
  assert.equal(highHr.min, 120);

  const pace = { defaultMax: DEFAULT_PACE_MAX };
  const cappedPace = applyDefaultAxisBounds(pace, 300, 2700, 108, 2844);
  assert.equal(cappedPace.max, 900);
  assert.ok(cappedPace.min < cappedPace.max);

  const normalPace = applyDefaultAxisBounds(pace, 300, 360, 295, 365);
  assert.equal(normalPace.max, 365);

  const cadence = applyDefaultAxisBounds(
    { defaultMin: DEFAULT_CADENCE_MIN }, 50, 120, 40, 126,
  );
  assert.equal(cadence.min, 100);
});

test('focus plots: default axis bounds are serialized', () => {
  const html = buildFocusPlots({
    series: [{
      name: 'A',
      samples: [
        { elapsed: 0, hr: 40 },
        { elapsed: 30, hr: 80 },
        { elapsed: 60, hr: 160 },
      ],
    }],
    metrics: [{
      key: 'hr',
      label: 'Heart rate',
      short: 'HR',
      unit: 'bpm',
      plotFormat: 'integer',
      value: (sample) => sample.hr,
      format: (value) => String(Math.round(value)),
      defaultMin: DEFAULT_HR_MIN,
    }],
    typeColors: {},
    colors: {},
    title: 'Plots',
  });

  const match = html.match(/class="plot-data">([\s\S]*?)<\/script>/);
  assert.ok(match, 'focus plot payload is present');
  const payload = JSON.parse(match[1]);
  assert.equal(payload.defaultMin, 80);
  assert.ok(payload.defaultMax > 160);
});
