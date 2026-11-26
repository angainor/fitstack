// Workout storage with two interchangeable backends:
// - the local server API (tools/serve.py) writing workouts/*.json
// - browser localStorage when the app is opened from file:// or a static server
//
// All editor and bike-focus code goes through this module, so the rest of the
// app does not need to know where the workouts live.

const LOCAL_WORKOUTS_KEY = 'overlay-workouts-v1';
const LOCAL_ATTACHMENTS_KEY = 'overlay-workout-attachments-v1';
const INTERVAL_TYPES = new Set(['warmup', 'work', 'recovery', 'cooldown', 'rest']);

function apiUrl(path) {
  return new URL(path, document.baseURI).toString();
}

export function slugify(value) {
  const slug = String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'workout';
}

function normalizeInterval(raw) {
  if (!raw || typeof raw !== 'object') throw new Error('Each interval must be an object');
  const type = String(raw.type || '').toLowerCase();
  if (!INTERVAL_TYPES.has(type)) throw new Error(`Unknown interval type: ${type || '(empty)'}`);
  const hasDuration = raw.duration !== undefined && raw.duration !== null;
  const hasDistance = raw.distance !== undefined && raw.distance !== null;
  if (hasDuration === hasDistance) {
    throw new Error('Each interval needs exactly one of duration or distance');
  }
  if (hasDuration) {
    const duration = Number(raw.duration);
    if (!Number.isFinite(duration) || duration <= 0 || duration > 86400) {
      throw new Error('Interval duration must be between 1 s and 24 h');
    }
    return { type, duration: Math.round(duration) };
  }
  const distance = Number(raw.distance);
  if (!Number.isFinite(distance) || distance <= 0 || distance > 200000) {
    throw new Error('Interval distance must be between 1 m and 200 km');
  }
  return { type, distance: Math.round(distance) };
}

function normalizeEntry(raw) {
  if (raw && typeof raw === 'object' && String(raw.type || '').toLowerCase() === 'repeat') {
    const repeat = Number(raw.repeat);
    if (!Number.isInteger(repeat) || repeat < 1 || repeat > 99) {
      throw new Error('Repeat count must be between 1 and 99');
    }
    if (!Array.isArray(raw.intervals) || !raw.intervals.length) {
      throw new Error('A repeat group needs at least one interval');
    }
    if (raw.intervals.length > 100) {
      throw new Error('A repeat group can have at most 100 intervals');
    }
    return {
      type: 'repeat',
      repeat,
      intervals: raw.intervals.map(normalizeEntry),
    };
  }
  return normalizeInterval(raw);
}

function normalizeTemplate(payload) {
  if (!payload || typeof payload !== 'object') throw new Error('Workout must be an object');
  const name = String(payload.name || '').trim();
  if (!name) throw new Error('Workout name is required');
  if (name.length > 80) throw new Error('Workout name must be 80 characters or fewer');
  if (!Array.isArray(payload.intervals) || !payload.intervals.length) {
    throw new Error('Add at least one interval');
  }
  if (payload.intervals.length > 100) {
    throw new Error('A workout can have at most 100 intervals');
  }
  return { name, intervals: payload.intervals.map(normalizeEntry) };
}

export function collectImportPayload(payload) {
  if (Array.isArray(payload)) {
    return { workouts: payload, attachments: {} };
  }
  if (!payload || typeof payload !== 'object') {
    throw new Error('Import file is not a workout bundle');
  }
  if (Array.isArray(payload.workouts)) {
    return {
      workouts: payload.workouts,
      attachments: payload.attachments && typeof payload.attachments === 'object'
        ? payload.attachments
        : {},
    };
  }
  if (Array.isArray(payload.templates)) {
    return { workouts: payload.templates, attachments: {} };
  }
  if (typeof payload.name === 'string' && Array.isArray(payload.intervals)) {
    return { workouts: [payload], attachments: {} };
  }
  if (payload.template && typeof payload.template === 'object'
    && typeof payload.template.name === 'string'
    && Array.isArray(payload.template.intervals)) {
    return { workouts: [payload.template], attachments: {} };
  }
  if (payload.attachments && typeof payload.attachments === 'object') {
    return { workouts: [], attachments: payload.attachments };
  }
  const values = Object.values(payload);
  if (values.length && values.every((value) => typeof value === 'string')) {
    return { workouts: [], attachments: { ...payload } };
  }
  throw new Error('Import file contains no workouts');
}

function cleanAttachments(raw, knownSlugs = null) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const attachments = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof key !== 'string' || typeof value !== 'string' || !value) continue;
    if (knownSlugs && !knownSlugs.has(value)) continue;
    attachments[key] = value;
  }
  return attachments;
}

function assertStorage(storage) {
  if (!storage) throw new Error('Browser storage is unavailable in this browser');
  const probe = '__overlay_storage_probe__';
  try {
    storage.setItem(probe, '1');
    storage.removeItem(probe);
  } catch {
    throw new Error('Browser storage is unavailable or blocked in this browser');
  }
}

function parseStoredList(raw) {
  if (!raw) return [];
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Saved workouts in this browser could not be read');
  }
  if (!Array.isArray(parsed)) throw new Error('Saved workouts in this browser have an invalid format');
  return parsed
    .filter((entry) => entry && typeof entry === 'object' && entry.slug)
    .map((entry) => {
      const normalized = normalizeTemplate(entry);
      return { slug: String(entry.slug), ...normalized };
    });
}

export function createLocalWorkoutStore(storage = globalThis.localStorage) {
  assertStorage(storage);

  const readWorkouts = () => parseStoredList(storage.getItem(LOCAL_WORKOUTS_KEY));
  const writeWorkouts = (workouts) => {
    storage.setItem(LOCAL_WORKOUTS_KEY, JSON.stringify(workouts));
  };
  const readAttachments = () => {
    const raw = storage.getItem(LOCAL_ATTACHMENTS_KEY);
    if (!raw) return {};
    try {
      return cleanAttachments(JSON.parse(raw));
    } catch {
      throw new Error('Saved workout attachments in this browser could not be read');
    }
  };
  const writeAttachments = (attachments) => {
    storage.setItem(LOCAL_ATTACHMENTS_KEY, JSON.stringify(attachments));
  };

  return {
    kind: 'local',
    async listTemplates() {
      return readWorkouts().sort((a, b) => a.name.localeCompare(b.name));
    },
    async saveTemplate(payload) {
      const normalized = normalizeTemplate(payload);
      const slug = slugify(payload?.slug || normalized.name);
      const workouts = readWorkouts();
      const index = workouts.findIndex((entry) => entry.slug === slug);
      const saved = { slug, ...normalized };
      if (index === -1) workouts.push(saved);
      else workouts[index] = saved;
      writeWorkouts(workouts);
      return saved;
    },
    async deleteTemplate(slug) {
      const wanted = slugify(slug);
      writeWorkouts(readWorkouts().filter((entry) => entry.slug !== wanted));
      const attachments = readAttachments();
      let changed = false;
      for (const key of Object.keys(attachments)) {
        if (attachments[key] === wanted) {
          delete attachments[key];
          changed = true;
        }
      }
      if (changed) writeAttachments(attachments);
    },
    async getAttachments() {
      return readAttachments();
    },
    async saveAttachment(activityKey, slug) {
      const key = String(activityKey || '').trim();
      if (!key) throw new Error('activityKey is required');
      const attachments = readAttachments();
      const wanted = String(slug || '').trim();
      if (wanted) {
        const exists = readWorkouts().some((entry) => entry.slug === wanted);
        if (!exists) throw new Error('Workout not found');
        attachments[key] = wanted;
      } else {
        delete attachments[key];
      }
      writeAttachments(attachments);
      return attachments;
    },
    async exportData() {
      return {
        version: 1,
        workouts: await this.listTemplates(),
        attachments: readAttachments(),
      };
    },
    async importData(payload) {
      const { workouts: incoming, attachments: incomingAttachments } = collectImportPayload(payload);
      if (!incoming.length && !Object.keys(incomingAttachments).length) {
        throw new Error('Import file contains no workouts');
      }
      const workouts = readWorkouts();
      let imported = 0;
      for (const raw of incoming) {
        if (!raw || typeof raw !== 'object') continue;
        const normalized = normalizeTemplate(raw);
        const slug = slugify(raw.slug || normalized.name);
        const index = workouts.findIndex((entry) => entry.slug === slug);
        const saved = { slug, ...normalized };
        if (index === -1) workouts.push(saved);
        else workouts[index] = saved;
        imported += 1;
      }
      writeWorkouts(workouts);
      const knownSlugs = new Set(workouts.map((entry) => entry.slug));
      const attachments = {
        ...readAttachments(),
        ...cleanAttachments(incomingAttachments, knownSlugs),
      };
      writeAttachments(attachments);
      return { imported, workouts: workouts.length };
    },
  };
}

async function request(path, options = {}) {
  const response = await fetch(apiUrl(path), {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || `Workout API error (${response.status})`);
  }
  return payload;
}

export function createServerWorkoutStore() {
  return {
    kind: 'server',
    async listTemplates() {
      const payload = await request('api/workouts');
      return Array.isArray(payload.templates) ? payload.templates : [];
    },
    async saveTemplate(template) {
      const payload = await request('api/workouts', {
        method: 'POST',
        body: JSON.stringify(template),
      });
      return payload.template;
    },
    async deleteTemplate(slug) {
      await request(`api/workouts/${encodeURIComponent(slug)}`, { method: 'DELETE' });
    },
    async getAttachments() {
      const payload = await request('api/attachments');
      return payload.attachments && typeof payload.attachments === 'object'
        ? payload.attachments
        : {};
    },
    async saveAttachment(activityKey, slug) {
      const payload = await request('api/attachments', {
        method: 'POST',
        body: JSON.stringify({ activityKey, slug }),
      });
      return payload.attachments || {};
    },
    async exportData() {
      const [workouts, attachments] = await Promise.all([
        this.listTemplates(),
        this.getAttachments(),
      ]);
      return { version: 1, workouts, attachments };
    },
    async importData(payload) {
      const { workouts: incoming, attachments } = collectImportPayload(payload);
      if (!incoming.length && !Object.keys(attachments).length) {
        throw new Error('Import file contains no workouts');
      }
      let imported = 0;
      for (const raw of incoming) {
        if (!raw || typeof raw !== 'object') continue;
        const saved = await this.saveTemplate(raw);
        imported += saved ? 1 : 0;
      }
      for (const [key, slug] of Object.entries(attachments)) {
        if (typeof key === 'string' && typeof slug === 'string' && slug) {
          try {
            await this.saveAttachment(key, slug);
          } catch {
            // Ignore attachments whose workout was not in the import bundle.
          }
        }
      }
      return { imported, workouts: (await this.listTemplates()).length };
    },
  };
}

async function detectServer() {
  if (typeof location === 'undefined') return false;
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return false;
  try {
    const response = await fetch(apiUrl('api/workouts'), {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!response.ok) return false;
    const payload = await response.json().catch(() => null);
    return Boolean(payload && Array.isArray(payload.templates));
  } catch {
    return false;
  }
}

let storePromise = null;

export function getWorkoutStore() {
  if (!storePromise) {
    storePromise = (async () => {
      if (await detectServer()) return createServerWorkoutStore();
      if (typeof globalThis.localStorage === 'undefined') {
        throw new Error('Browser storage is unavailable in this browser');
      }
      return createLocalWorkoutStore(globalThis.localStorage);
    })();
  }
  return storePromise;
}
