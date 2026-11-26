import test from 'node:test';
import assert from 'node:assert/strict';

import { createLocalWorkoutStore, slugify } from '../js/workout-store.js';

function fakeStorage() {
  const data = new Map();
  return {
    getItem(key) {
      return data.has(key) ? data.get(key) : null;
    },
    setItem(key, value) {
      data.set(key, String(value));
    },
    removeItem(key) {
      data.delete(key);
    },
  };
}

test('workout store: local save, update, delete and attachments', async () => {
  const store = createLocalWorkoutStore(fakeStorage());
  const saved = await store.saveTemplate({
    name: 'Threshold',
    intervals: [
      { type: 'warmup', duration: 300 },
      { type: 'work', distance: 400 },
    ],
  });

  assert.equal(saved.slug, 'threshold');
  let list = await store.listTemplates();
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Threshold');

  await store.saveAttachment('ride.fit', 'threshold');
  assert.deepEqual(await store.getAttachments(), { 'ride.fit': 'threshold' });

  await store.saveTemplate({
    slug: 'threshold',
    name: 'Threshold 2',
    intervals: [{ type: 'work', duration: 240 }],
  });
  list = await store.listTemplates();
  assert.equal(list.length, 1);
  assert.equal(list[0].name, 'Threshold 2');

  await store.deleteTemplate('threshold');
  assert.deepEqual(await store.listTemplates(), []);
  assert.deepEqual(await store.getAttachments(), {});
});

test('workout store: validates exactly one interval measure', async () => {
  const store = createLocalWorkoutStore(fakeStorage());
  await assert.rejects(
    () => store.saveTemplate({ name: 'Bad', intervals: [{ type: 'work' }] }),
    /exactly one/,
  );
  await assert.rejects(
    () => store.saveTemplate({
      name: 'Bad',
      intervals: [{ type: 'work', duration: 60, distance: 400 }],
    }),
    /exactly one/,
  );
  await assert.rejects(
    () => store.saveTemplate({ name: 'Bad', intervals: [{ type: 'work', distance: 0 }] }),
    /distance/,
  );
});

test('workout store: export and import bundles', async () => {
  const first = createLocalWorkoutStore(fakeStorage());
  await first.saveTemplate({ name: 'A', intervals: [{ type: 'work', duration: 60 }] });
  await first.saveAttachment('a.fit', 'a');
  const bundle = await first.exportData();
  assert.equal(bundle.workouts.length, 1);
  assert.deepEqual(bundle.attachments, { 'a.fit': 'a' });

  const second = createLocalWorkoutStore(fakeStorage());
  const result = await second.importData(bundle);
  assert.equal(result.imported, 1);
  assert.equal((await second.listTemplates())[0].name, 'A');
  assert.deepEqual(await second.getAttachments(), { 'a.fit': 'a' });
});

test('workout store: imports a single server workout file', async () => {
  const store = createLocalWorkoutStore(fakeStorage());
  const result = await store.importData({
    name: 'Server threshold',
    intervals: [{ type: 'work', duration: 300 }],
  });

  assert.equal(result.imported, 1);
  const list = await store.listTemplates();
  assert.equal(list.length, 1);
  assert.equal(list[0].slug, 'server-threshold');
  assert.equal(list[0].name, 'Server threshold');
});

test('workout store: imports several workouts and an attachments map', async () => {
  const store = createLocalWorkoutStore(fakeStorage());
  const result = await store.importData([
    { name: 'A', intervals: [{ type: 'work', duration: 60 }] },
    { name: 'B', intervals: [{ type: 'work', distance: 400 }] },
  ]);
  assert.equal(result.imported, 2);

  const attachmentResult = await store.importData({ 'ride.fit': 'a' });
  assert.equal(attachmentResult.imported, 0);
  assert.deepEqual(await store.getAttachments(), { 'ride.fit': 'a' });
});

test('workout store: slugify keeps the workout name readable', () => {
  assert.equal(slugify('3 × 8 min threshold'), '3-8-min-threshold');
  assert.equal(slugify(''), 'workout');
});
