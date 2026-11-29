// Snapshot and restore the visible comparison state. Activity keys are the
// source filenames so a saved set can be matched after reloading the folder.

import { buildActivitySummary } from './activity-summary.js';

export function activityKey(activity) {
  return String(activity?.sourceName || activity?.name || activity?.id || '');
}

export function buildComparisonSnapshot({
  activities,
  visible,
  compareSelection,
  baselineId,
  options,
  cacheById,
}) {
  const keyById = new Map();
  for (const activity of activities) keyById.set(activity.id, activityKey(activity));
  const keysFor = (ids) => [...ids].map((id) => keyById.get(id)).filter(Boolean);

  return {
    version: 1,
    activities: activities.map((activity) => {
      const entry = {
        key: activityKey(activity),
        name: activity.name || '',
      };
      const cache = cacheById?.has(activity.id)
        ? cacheById.get(activity.id)
        : activity.cache;
      if (cache) entry.cache = cache;
      const summary = activity.summary
        || (activity.stats || activity.date || activity.samples
          ? buildActivitySummary(activity)
          : null);
      if (summary) entry.summary = summary;
      return entry;
    }),
    visible: keysFor(visible),
    compare: keysFor(compareSelection).slice(0, 4),
    baseline: keyById.get(baselineId) || null,
    options: {
      xMode: options?.xMode === 'time' ? 'time' : 'distance',
      smoothing: [0, 5, 15, 30].includes(Number(options?.smoothing))
        ? Number(options.smoothing) : 15,
      metrics: [...(options?.metrics || [])].filter((key) => typeof key === 'string'),
    },
  };
}

export function resolveComparisonSnapshot(snapshot, activities) {
  if (!snapshot || typeof snapshot !== 'object' || !Array.isArray(snapshot.activities)) {
    throw new Error('Comparison data is invalid');
  }
  const byKey = new Map();
  for (const activity of activities) {
    const key = activityKey(activity);
    if (key && !byKey.has(key)) byKey.set(key, activity.id);
  }

  const missing = [];
  const ids = [];
  for (const entry of snapshot.activities) {
    const key = typeof entry === 'string' ? entry : entry?.key;
    if (typeof key !== 'string' || !key) continue;
    if (!byKey.has(key)) {
      missing.push(typeof entry === 'object' && entry.name ? entry.name : key);
      continue;
    }
    const id = byKey.get(key);
    if (!ids.includes(id)) ids.push(id);
  }
  if (!ids.length) {
    return {
      missing: [...new Set(missing)],
      visibleIds: [],
      compareIds: [],
      baselineId: null,
      options: {
        xMode: 'distance',
        smoothing: 15,
        metrics: [],
      },
    };
  }

  const idSet = new Set(ids);
  const mapKeys = (list) => (
    Array.isArray(list)
      ? [...new Set(list.map((key) => byKey.get(key)).filter((id) => idSet.has(id)))]
      : []
  );
  const baselineId = typeof snapshot.baseline === 'string' && byKey.has(snapshot.baseline)
    ? byKey.get(snapshot.baseline) : ids[0];
  const options = snapshot.options && typeof snapshot.options === 'object'
    ? snapshot.options : {};
  const metrics = Array.isArray(options.metrics)
    ? options.metrics.filter((key) => typeof key === 'string')
    : [];

  return {
    missing: [...new Set(missing)],
    visibleIds: Array.isArray(snapshot.visible) ? mapKeys(snapshot.visible) : [...ids],
    compareIds: mapKeys(snapshot.compare).slice(0, 4),
    baselineId,
    options: {
      // Snapshots saved before the Distance default carry xMode 'time'; a
      // restore always opens on Distance and leaves Time to the no-distance
      // fallback in the main page.
      xMode: 'distance',
      smoothing: [0, 5, 15, 30].includes(Number(options.smoothing))
        ? Number(options.smoothing) : 15,
      metrics,
    },
  };
}
