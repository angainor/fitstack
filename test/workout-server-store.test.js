import test from 'node:test';
import assert from 'node:assert/strict';

const calls = [];

function response(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  };
}

globalThis.document = { baseURI: 'http://localhost:8000/' };
globalThis.fetch = async (url, options = {}) => {
  const path = new URL(String(url)).pathname;
  const method = options.method || 'GET';
  calls.push({ path, method, body: options.body });

  if (path === '/api/workouts' && method === 'GET') {
    return response({
      templates: [{ slug: 'threshold', name: 'Threshold', intervals: [] }],
    });
  }
  if (path === '/api/workouts' && method === 'POST') {
    const body = JSON.parse(options.body);
    return response({ template: { slug: 'threshold', ...body } });
  }
  if (path === '/api/attachments' && method === 'GET') {
    return response({ attachments: { 'ride.fit': 'threshold' } });
  }
  if (path === '/api/attachments' && method === 'POST') {
    return response({ attachments: { 'ride.fit': 'threshold' } });
  }
  if (path.startsWith('/api/workouts/') && method === 'DELETE') {
    return response({ ok: true });
  }
  return response({ error: 'not found' }, 404);
};

const { createServerWorkoutStore } = await import('../js/workout-store.js');

test('workout store: server backend uses the local API', async () => {
  const store = createServerWorkoutStore();

  const templates = await store.listTemplates();
  assert.equal(templates[0].slug, 'threshold');

  const saved = await store.saveTemplate({
    name: 'Threshold 2',
    intervals: [{ type: 'work', duration: 300 }],
  });
  assert.equal(saved.name, 'Threshold 2');

  assert.deepEqual(await store.getAttachments(), { 'ride.fit': 'threshold' });
  assert.deepEqual(
    await store.saveAttachment('ride.fit', 'threshold'),
    { 'ride.fit': 'threshold' },
  );

  await store.deleteTemplate('threshold');
  assert.ok(calls.some(
    (call) => call.method === 'DELETE' && call.path === '/api/workouts/threshold',
  ));
});
