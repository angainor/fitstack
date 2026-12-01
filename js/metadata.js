// Read the sync CLI's index.json so loaded folders show Garmin activity names.

export function activityMetadataFromIndex(text) {
  const data = JSON.parse(text);
  const entries = data
    && typeof data === 'object'
    && data.activities
    && typeof data.activities === 'object'
    ? data.activities
    : {};

  const metadata = {};
  for (const entry of Object.values(entries)) {
    if (!entry || typeof entry !== 'object' || typeof entry.file !== 'string') continue;
    metadata[entry.file] = {
      name: typeof entry.name === 'string' ? entry.name : null,
      sport: typeof entry.sport === 'string' ? entry.sport : null,
    };
  }
  return metadata;
}

export function applyIndexNames(snapshot, metadata) {
  const entries = Array.isArray(snapshot?.activities) ? snapshot.activities : [];
  let changed = 0;
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object' || typeof entry.key !== 'string') continue;
    const name = metadata?.[entry.key]?.name;
    if (!name) continue;
    entry.name = name;
    if (entry.summary && typeof entry.summary === 'object') {
      entry.summary.name = name;
    }
    changed += 1;
  }
  return changed;
}
