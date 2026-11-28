let overrides = {};
let loading = null;

export async function loadActivityOverrides() {
  if (loading) return loading;
  loading = (async () => {
    try {
      const response = await fetch(
        new URL('data/activity-overrides.json', document.baseURI),
        { cache: 'no-store' },
      );
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const payload = await response.json();
      overrides = payload?.activities && typeof payload.activities === 'object'
        ? payload.activities : {};
    } catch (error) {
      console.warn('Activity overrides unavailable', error);
      overrides = {};
    }
    return overrides;
  })();
  return loading;
}

export function activityOverride(activity) {
  const key = activity?.sourceName;
  return key ? overrides[key] || null : null;
}

export function applyActivityOverride(activity) {
  const rule = activityOverride(activity);
  if (!rule) return false;
  if (Number.isFinite(rule.distanceM) && rule.distanceM > 0 && activity.stats) {
    if (activity.distanceOverrideM == null) {
      activity.originalDistance = activity.stats.distance;
      activity.stats.distance = rule.distanceM;
      if (Number.isFinite(activity.stats.duration) && activity.stats.duration > 0) {
        activity.stats.avgSpeed = rule.distanceM / activity.stats.duration;
      }
      activity.distanceOverrideM = rule.distanceM;
    }
  }
  if (rule.vo2maxActive === false) activity.vo2maxActive = false;
  return true;
}
