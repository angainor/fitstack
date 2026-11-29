# FitStack as a general fitness tracker

Status: design discussion, 2026-11-27. No implementation yet.

## Goal

Use FitStack as a daily fitness tracker over a library of 2000+ activities:

- Show the activity table immediately, without parsing every activity file on
  every load.
- Filter and sort by sport and by summary statistics such as distance,
  duration, power, heart rate and elevation.
- Parse full activity data only when it is actually needed: focus-window
  comparisons, interval tables and route maps.
- Make main-page plotting faster than re-reading the activity files.
- Keep the raw FIT/TCX/GPX files as the source of truth; all new data is
  derived and rebuildable.

## What happens today

`handleFiles()` in `js/main.js` parses every selected file through
`parseFileBuffer()`, normalizes it with `normalizeActivity()` and keeps full
`samples`, `laps`, `session` and `stats` in `state.activities`. The table and
filters read `activity.stats`; the main chart reads `activity.samples`; the
focus windows read samples, laps and route points.

`data/index.json` from the Garmin sync already has a useful skeleton per
activity:

```text
id, name, startTimeLocal, sport, distance, duration, file, downloadedAt
```

but `readIndexMetadata()` currently consumes only the name and sport. The
table still needs a full parse to fill in HR, power, cadence, elevation and the
swim/run-specific columns.

Saved comparisons currently fetch and parse every referenced activity file
when Load is pressed.

So a 2000-activity load pays the full parse and memory cost before the table
can appear, and pays it again on the next load.

## Three-tier model

### Tier 1: activity summary

One small record per activity, sufficient for the table, sorting, filters and
saved views:

- Identity and provenance: stable key, file path, archive entry for ZIPs,
  file size, mtime, optional SHA-256, summary schema version and parser
  version.
- Display fields: cleaned name, sport, start date, duration, distance,
  elevation gain, average/max HR, average/normalized/max power, average
  speed/pace, cadence, calories.
- Discipline fields: pool length, swim pace/SWOLF/stroke metrics, running
  stride length, indoor/outdoor, has GPS.
- Capability flags: which channels exist (`hr`, `power`, `speed`, `cadence`,
  `altitude`, `temperature`, `distance`) and how distance was obtained, so the
  table knows which columns to show without parsing.
- Filter facets: sport, date, distance, duration, average power, average HR,
  elevation, name, has GPS, indoor/outdoor. Tags/gear/workout type can come
  later.
- Error status for unreadable files, so one bad file does not block the index.

The summary statistics must come from the same code path as today's
`computeStats()`/`normalizeActivity()` results. A second implementation that
computes slightly different averages would make the table and the focus
windows disagree.

### Tier 2: plot series

A compact, downsampled series per activity for the main page:

- x: elapsed time and cumulative distance.
- y: HR, power, pace/speed, cadence and elevation where present.
- About 300–500 buckets per activity, preserving min/max in each bucket so
  spikes and outliers survive decimation.
- Optional lap/interval boundaries if the main chart should show them.

A summary alone cannot reconstruct a curve, so this is a separate cache.

### Tier 3: full activity

The existing parsed object with full samples, laps, session and route. Needed
for focus windows, interval tables and route maps. Parse the 2–4 selected
activities on demand, or read them from a separately cached full-resolution
series if that becomes worthwhile.

## Summary storage

At 2000 activities, a single JSON file is enough:

```text
data/activity-summaries.json
```

At roughly 0.5–1.5 KB per row it is only a few MB. The client can load it once
and filter/sort in memory; 2000 rows is trivial for JavaScript.

Practical rules:

- Write atomically (temporary file, then rename).
- Version the schema and include the parser version.
- Key records by stable activity identity, not only by display name.
- On refresh, compare file size and mtime; rebuild only new or changed files.
  Use a content hash when mtime is unreliable or when duplicate detection
  matters.
- Drop summaries whose files disappeared.
- Treat the index as derived data: gitignored and rebuildable.

SQLite would be justified later for 20k+ activities or server-side filtering,
but it is unnecessary for the first version. JSON keeps the file:// mode and
debugging simpler.

## Where to build summaries

This is the main open architectural decision.

1. **Browser one-time backfill using the existing JS parser.** No second
   parser and no semantic drift. The first 2000-file import is slow, but it
   happens once; summaries are posted to the server. New files can be indexed
   incrementally on later imports.
2. **Node CLI reusing `js/parse.js` and `js/model.js`.** Headless and suitable
   for running after a sync, but adds a Node runtime requirement to server
   users.
3. **Python parser in the sync tool.** Best automation, but duplicates the
   FIT/TCX/GPX and statistics logic. A Python FIT library would also be needed,
   and keeping it aligned with the JS table semantics is a maintenance risk.

Recommendation: start with the browser backfill and server-side storage. Add a
Node indexer later if sync-time indexing without opening the app becomes
important. Avoid a second parser unless Python-side indexing is essential.

ZIP exports need care: one archive can contain several activities. Store the
archive path plus entry name in each summary so the focus window can load the
right activity later.

## Main plots: what to cache

Caching table stats removes the parse cost for the table, but it does **not**
make the plots faster, because plots need time-series data.

Options:

1. **Lazy parse of visible activities.** Acceptable for a handful of selected
   activities, bad for hundreds.
2. **Downsampled series cache.** Best default for the main page: 300–500
   points per activity, binary storage if possible. For 2000 activities with
   five metrics, binary Float32 data is roughly 20 MB; JSON would be several
   times larger.
3. **Full parsed sample cache.** Avoids re-parsing for focus windows too, but
   is much larger — roughly 100–200 MB for 2000 hour-long activities at 1 Hz.
   Better to parse the selected raw files on demand.

Even with a fast cache, **do not draw 2000 lines**. The chart becomes
unreadable and rendering becomes the bottleneck. The main chart should:

- plot only the selected comparison set, or
- cap the plotted lines (for example 20–50) and say so, or
- aggregate filtered activities into bands/distributions instead of individual
  lines.

The table can hold all 2000 rows; the chart should not.

## Focus windows and saved comparisons

The target workflow:

- The main table and filters operate on summaries only.
- Opening a focus window fetches and parses only the selected 2–4 activities.
- Saved comparisons store activity keys and view state, not parsed activities.
  Load restores the table from summaries immediately; focus details load when
  a window opens.

This would also reduce the need to cache every raw file for saved comparisons.
The raw cache remains useful as a fallback when files have moved and for
focus-window data, but it no longer has to be the primary restore mechanism
for the table.

The current comparison cap is 1000 activities. If saving a view over all
2000+ activities is desired, the cap or the snapshot format needs revisiting;
a summary-key-only snapshot is small.

## Filtering expansion

Once summaries exist, filters are cheap to add:

- Sport/type multi-select.
- Date range.
- Distance and duration ranges.
- Average power and average HR ranges.
- Elevation gain range.
- Name search.
- Indoor/outdoor and has-GPS.
- Later: tags, gear, workout type, training load.

At 2000 rows, keep filtering and sorting client-side. Add server-side queries
or SQLite only when the library grows well beyond that. If rendering 2000 DOM
rows becomes sluggish, add virtualization/pagination; filtering itself is not
the bottleneck.

## Recommended phases

1. **Summary index.** Define the schema, build it from existing files, store it
   server-side, and make the main table/filters use it. Keep charts and focus
   windows on demand parsing for now.
2. **Lazy detail loading.** Focus windows load only their selected activities;
   saved comparisons reference summaries and restore without parsing all raw
   files.
3. **Plot cache.** Add downsampled series and a line cap/selection policy for
   the main chart.
4. **Incremental indexing and filters.** Integrate with sync/import and expand
   the filter surface.
5. **Scale tuning.** Consider SQLite, series blobs, virtualization or
   server-side queries if the library or filter complexity grows.

## Open decisions

- Build summaries in the browser, a Node CLI, or Python during sync?
- Is a single JSON index acceptable, or should summaries go straight to
  SQLite?
- How many lines may the main chart draw at once, and should plotting default
  to the compare selection?
- Should summaries and plot series also work in file:// mode via IndexedDB, or
  only in server mode?
- Should saved comparisons become key-only/lazy, and should the 1000-activity
  cap be raised?
- Do focus windows parse raw files every time, or should full-resolution
  series be cached for them too?
- Which filters matter first beyond sport and the existing name/distance/
  power fields?
- How should deleted, renamed and duplicate files be reconciled with the
  summary index?

## Relevant code

- `js/main.js`: `handleFiles()`, `readIndexMetadata()`, table filters,
  comparison save/load.
- `js/model.js`: `normalizeActivity()`, `computeStats()`, activity channels.
- `js/chart.js`: main chart samples and panels.
- `js/focusplots.js` and the focus-window builders: full samples, laps and
  route data.
- `tools/serve.py`: activity cache, comparisons and current API surface.
- `data/index.json`: Garmin sync metadata.
- `sync/garmin_sync.py`: downloadable activity metadata and file naming.
