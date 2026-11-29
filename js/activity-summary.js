import { cleanActivityName, sportLabel } from './model.js';
import { buildSwimSummary } from './swim.js';

// Small, JSON-safe view of an activity for the main table. Full samples and
// laps stay out of saved comparisons; they are fetched only when a focus
// window needs them.
export function buildActivitySummary(activity) {
  const stats = activity?.stats && typeof activity.stats === 'object'
    ? { ...activity.stats } : {};
  const channels = activity?.channels && typeof activity.channels === 'object'
    ? { ...activity.channels } : {};
  const session = activity?.session && typeof activity.session === 'object'
    ? { ...activity.session } : null;

  return {
    version: 1,
    sourceKey: activity?.sourceKey || null,
    fileId: activity?.fileId || null,
    name: activity?.name || '',
    sport: activity?.sport || null,
    sportLabel: activity?.sportLabel || (activity?.sport ? sportLabel(activity.sport) : ''),
    date: activity?.date || null,
    stats,
    distanceSource: activity?.distanceSource || null,
    channels,
    poolLength: Number.isFinite(activity?.poolLength) ? activity.poolLength : null,
    session,
    swimSummary: activity?.sport === 'swimming' ? buildSwimSummary(activity) : null,
    hasSamples: Array.isArray(activity?.samples) && activity.samples.length > 0,
  };
}

export function activityFromSummary(entry, id = `summary:${entry.key}`) {
  const summary = entry?.summary && typeof entry.summary === 'object'
    ? entry.summary : {};
  const sport = summary.sport || null;
  return {
    id,
    sourceKey: summary.sourceKey || entry.key,
    sourceName: entry.key,
    archiveName: null,
    fileId: summary.fileId || null,
    name: cleanActivityName(entry.name || summary.name || entry.key),
    sport,
    sportLabel: summary.sportLabel || (sport ? sportLabel(sport) : ''),
    date: summary.date || null,
    samples: [],
    laps: [],
    session: summary.session ? { ...summary.session } : null,
    poolLength: Number.isFinite(summary.poolLength) ? summary.poolLength : null,
    stats: summary.stats ? { ...summary.stats } : {},
    distanceSource: summary.distanceSource || 'none',
    channels: summary.channels ? { ...summary.channels } : {},
    warnings: [],
    cache: entry.cache || null,
    summary,
    summaryOnly: true,
    detailLoaded: false,
    swimSummary: summary.swimSummary || null,
  };
}
