import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import { parseFileBuffer } from '../js/parse.js';
import { normalizeActivity } from '../js/model.js';

const fixtures = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

async function load(name) {
  const buffer = await readFile(path.join(fixtures, name));
  const parsed = await parseFileBuffer(buffer, name);
  assert.equal(parsed.length, 1);
  return parsed[0];
}

test('TCX: trackpoints, watts and lap totals', async () => {
  const parsed = await load('ride.tcx');
  assert.equal(parsed.samples.length, 120);
  assert.equal(parsed.samples[0].hr, 120);
  assert.equal(parsed.samples[0].power, 200);
  assert.equal(parsed.samples[0].cad, 85);
  assert.equal(parsed.samples[0].dist, 0);
  assert.equal(parsed.samples[0].speed, 7.5);
  assert.equal(parsed.samples[119].dist, 892.5);

  const activity = normalizeActivity(parsed, { sourceName: 'ride.tcx' });
  assert.equal(activity.sport, 'cycling');
  assert.equal(activity.distanceSource, 'recorded');
  assert.equal(activity.stats.duration, 119);
  assert.ok(Math.abs(activity.stats.distance - 892.5) < 0.01);
  assert.ok(activity.stats.avgPower > 220 && activity.stats.avgPower < 224);
  assert.ok(activity.stats.avgHr > 138 && activity.stats.avgHr < 141);
  assert.equal(activity.stats.calories, 60);
  assert.ok(activity.stats.elevationGain > 50);
  assert.ok(activity.channels.hr && activity.channels.power && activity.channels.speed);
});

test('GPX: extension channels and GPS distance fallback', async () => {
  const parsed = await load('ride.gpx');
  assert.equal(parsed.samples.length, 120);
  assert.equal(parsed.samples[0].hr, 120);
  assert.equal(parsed.samples[0].power, 200);
  assert.equal(parsed.samples[0].cad, 85);
  assert.equal(parsed.samples[0].temp, 14);
  assert.equal(parsed.samples[0].dist, undefined);
  assert.equal(parsed.name, 'Fjell test ride');
  assert.equal(parsed.sport, 'cycling');

  const activity = normalizeActivity(parsed, { sourceName: 'ride.gpx' });
  assert.equal(activity.sport, 'cycling');
  assert.equal(activity.name, 'Fjell Test Ride');
  assert.equal(activity.distanceSource, 'gps');
  assert.ok(activity.stats.distance > 880 && activity.stats.distance < 900);
  assert.ok(activity.stats.avgSpeed > 7 && activity.stats.avgSpeed < 8);
  assert.ok(activity.stats.elevationGain > 50);
  assert.ok(activity.channels.hr && activity.channels.power && activity.channels.temp);
});

test('parse dispatcher rejects unsupported data', async () => {
  await assert.rejects(
    () => parseFileBuffer(new TextEncoder().encode('hello'), 'notes.txt'),
    /Unsupported file type/,
  );
});
