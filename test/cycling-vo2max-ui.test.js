import test from 'node:test';
import assert from 'node:assert/strict';

import { buildCyclingVo2maxBlock } from '../js/bikecompare.js';

test('cycling VO2max block: shows the steady and 10-minute estimates', () => {
  const bikes = [
    {
      activity: { id: 'indoor', name: 'Sweet Spot', date: '2026-01-27' },
      color: '#B91C1C',
    },
    {
      activity: { id: 'outdoor', name: 'Outdoor Ride', date: '2026-01-28' },
      color: '#1D4ED8',
    },
  ];
  const estimates = new Map([
    ['indoor', {
      acsm: 46.1,
      acsmSource: 'steady',
      efforts: [{ duration: 300, power: 220, hr: 157 }],
      acsmEfforts: [{ duration: 300, power: 220, hr: 157 }],
      reasons: {},
      windows: [{ seconds: 600, count: 20, mean: 45.5, min: 44.8, max: 46.2 }],
    }],
    ['outdoor', {
      acsm: 44.2,
      acsmSource: 'steady',
      efforts: [{ duration: 300, power: 200, hr: 150 }],
      acsmEfforts: [{ duration: 300, power: 200, hr: 150 }],
      reasons: {},
      windows: [{ seconds: 600, count: 18, mean: 43.8, min: 43.1, max: 44.5 }],
    }],
  ]);

  const html = buildCyclingVo2maxBlock(bikes, estimates);

  assert.match(html, /Effective Cycling VO2max/);
  assert.match(html, /5-min steady/);
  assert.match(html, /10-min rolling/);
  assert.match(html, /46\.1/);
  assert.match(html, /45\.5/);
  assert.match(html, /44\.8/);
  assert.match(html, /46\.2/);
  assert.match(html, /20 windows/);
  assert.match(html, /rowspan="2"/);
  assert.match(html, /5:00/);
  assert.match(html, /220 W/);
  assert.match(html, /Cycling activities with power and HR/);
  assert.match(html, /Outdoor Ride/);
  assert.match(html, /44\.2/);
  assert.match(html, /43\.8/);
  assert.match(html, /18 windows/);
  assert.doesNotMatch(html, /Power–HR regression/);
  assert.doesNotMatch(html, /Running-window estimates/);
  assert.doesNotMatch(html, /20:00/);
});

test('cycling VO2max block: hides with no estimate', () => {
  const html = buildCyclingVo2maxBlock([
    { activity: { id: 'outdoor', name: 'Outdoor Ride', date: '2026-01-28' }, color: '#1D4ED8' },
  ], new Map());
  assert.equal(html, '');
});

test('cycling VO2max block: labels the session-average fallback and rolling row', () => {
  const html = buildCyclingVo2maxBlock([{
    activity: { id: 'indoor', name: 'Kryptonite', date: '2026-11-12' },
    color: '#B91C1C',
  }], new Map([['indoor', {
    acsm: 51.9,
    acsmSource: 'average',
    average: { power: 204, hr: 138 },
    efforts: [],
    reasons: {},
    windows: [{ seconds: 600, count: 20, mean: 51.7, min: 50.8, max: 52.9 }],
  }]]));

  assert.match(html, /Session average/);
  assert.match(html, /Whole-activity average/);
  assert.match(html, /51\.9/);
  assert.match(html, /10-min rolling/);
  assert.match(html, /51\.7/);
  assert.match(html, /50\.8/);
  assert.match(html, /52\.9/);
  assert.match(html, /rowspan="2"/);
  assert.doesNotMatch(html, /Power–HR regression/);
});
