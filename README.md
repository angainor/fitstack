# FitStack — sports activity comparison

FitStack is a local-first browser app for comparing sports activities on one shared
timeline. Load several rides, runs or swims and compare heart rate, power,
pace/speed, cadence, elevation, temperature and intervals side by side.

## Goals

- Put multiple activities on one time or distance axis.
- Make discipline-specific structure visible: cycling power and workout
  intervals, running pace/laps/routes, swimming sets/strokes/SWOLF.
- Stay local and simple: one HTML file works without a server; Python is only
  needed for the optional local server, workout files and sync.
- Data analysis flexibility: show only data you need, set axis extents as you want.
- Load 1000+ activities, search and filter them quickly by type / name / distance etc.

## Main features

- Import `.fit`, `.tcx`, `.gpx` and original activity `.zip` exports.
- Stacked, synchronized charts for heart rate, power, speed/pace, cadence,
  elevation and temperature.
- Elapsed-time or distance X-axis, smoothing, zoom/pan, hover readout and
  per-plot Y min/max boxes.
- Searchable, sortable activity table with discipline-aware columns, range
  filters, baseline deltas, visibility/remove controls and compare checkboxes.
- Focus windows for 1–4 runs, swims or bikes: laps/sets/workout intervals,
  type/column filters, summaries, route maps for runs, bikes and open-water
  swims, plus interval plots.
- Statistics for selected parts of the activity: compare how you did on
  the same climb on different occasions.
- Workout editor with time or distance intervals, mixed repeats, local JSON
  storage and attachment to bikes, runs and swims.
- Saved comparisons (server only): store the loaded activity set, eye
  visibility, compare checkboxes, baseline and chart options for later reload.
- Cache activity statistics for fast loading of saved activity sets.
- Dark/light theme.
- Optional activity sync CLI.

## Screenshots

The screenshots are from example real activities. On GitHub, each paired
shot follows your light/dark theme automatically; the local `README.html`
preview adds a manual Dark/Light switch.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="doc/main_dark.png">
  <img src="doc/main_light.png" alt="FitStack main window comparing two 8x1 km runs: saved comparison bar, baseline deltas, filters and synchronized heart-rate, pace and cadence charts.">
</picture>

**Main window.** Saved comparisons, baseline deltas, name/distance/power
filters, and stacked metric panels sharing one distance axis.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="doc/focus_dark.png">
  <img src="doc/focus_light.png" alt="Run comparison focus window with interval-colored plots and a shared lap table listing one row per run per lap, with date, type, pace, heart rate, cadence and stride.">
</picture>

**Run focus window.** Interval bands are colored by type, and the shared
interval table puts each run’s lap on its own row with a date column. The
separate Summary below follows the visible interval types.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="doc/focus_overview_dark.png">
  <img src="doc/focus_overview_light.png" alt="Bike comparison overview with per-ride summary cards and a shared route playback map.">
</picture>

**Comparison overview.** Per-activity summary cards and route playback; the
longest route sets the shared timeline.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="doc/focus_filtered_dark.png">
  <img src="doc/focus_filtered_light.png" alt="Run comparison filtered to Run intervals only, with matching plot bands, lap-table rows and a Summary table.">
</picture>

**Interval filters.** Unchecking warm-up, recovery and cool-down leaves only
the Run reps; the plots, lap table and Summary follow the visible types.

<img src="doc/selection_stats.png" alt="Focus-window elevation plot with a drag-selected range and a Selection stats table showing activity, date and bike metrics.">

**Selection stats.** Drag across any focus plot to select one shared range;
the table below reports each activity’s date, distance, time, pace or speed,
heart rate, power, cadence, elevation gain and stride where available.

<img src="doc/workouts.png" alt="FitStack Workouts editor with reusable intervals and repeat groups.">

**Workouts.** Define intervals by time or distance, group them into repeats,
and attach a saved workout to a run, bike or swim in its focus window.

## How to run

### Basic app — no server

Open `overlay.html` in a browser (double-click it). Activities load from local
files, and the Workouts panel stores workouts in this browser. No Python or
install is required.

### Full local app

```bash
./run.sh
```

Open <http://127.0.0.1:8000/>. This serves the modular app and the local workout
and comparison APIs; workouts and saved comparisons are written under
`workouts/` and `comparisons/`. Requires Python 3.

## Import activities

- Drag files onto the app, use **Add files**, or use **Load folder**.
- Supported formats: `.fit`, `.tcx`, `.gpx`, original activity `.zip`.
- From your activity service, export an activity as Original/TCX/GPX.
- If you use the sync CLI, files land in `data/activities/`; load that folder
  so the app can use the activity names from `index.json`.
- Activity files are parsed in the browser and not uploaded. Route maps request
  Esri tiles, so coordinates go to that service only when a map is opened.

## Import workouts

- **Served by `./run.sh`:** the header **Workouts** page writes
  `workouts/<slug>.json`. Attach a workout from the dropdown in a bike, run or
  swim focus window.
- **Opened from `overlay.html`:** the header **Workouts** button opens the
  in-app editor and stores workouts in browser storage. Use **Export/Import**
  to back them up or move them.
- **Import** accepts the exported bundle, individual `workouts/*.json` files,
  several JSON files at once, or `attachments.json`.
- Opening the standalone `workouts.html` directly from disk still requires the
  local server; use the header **Workouts** button in `overlay.html` instead.

Workout JSON shape:

```json
{
  "name": "3 x 8 min",
  "intervals": [
    { "type": "warmup", "duration": 600 },
    {
      "type": "repeat",
      "repeat": 3,
      "intervals": [
        { "type": "work", "duration": 480 },
        { "type": "recovery", "duration": 240 }
      ]
    },
    { "type": "cooldown", "duration": 300 }
  ]
}
```

Intervals use `type` plus either `duration` in seconds or `distance` in metres;
repeat groups may mix time and distance. The schema does not store power
targets such as `% LTP`.

## Saved comparisons (server only)

When served by `./run.sh`, the **Saved comparison** bar is visible before any
activity is loaded. Saving stores the activity set, eye visibility, compare
checkboxes, baseline, X-axis mode, smoothing and metric toggles under
`comparisons/<slug>.json`, and caches the loaded activity files under
`data/activity-cache/`. Files already in `data/activities/` with matching
content are reused instead of copied. Loading restores the activities and that
view state in one click, even when the originals came from another folder; the
browser does not expose absolute file paths, so the server keeps a local copy.
Comparisons created before file caching fall back to `data/activities/` by
filename, then to the pending “load the folder” flow; re-saving one stores its
files for next time. The bar is hidden when `overlay.html` is opened from disk
or when the comparison API is unavailable.

## CLI

```bash
./sync/setup_env.sh                         # one-time local Python env
./sync/garmin_sync.py login
./sync/garmin_sync.py list --days 30
./sync/garmin_sync.py download --days 30 --sport cycling
./sync/garmin_sync.py status --files
./sync/garmin_sync.py rename --dry-run
```

Downloads go to `data/activities/` plus `index.json`. The Garmin API is
unofficial and may change; exporting activities manually from Garmin Connect
always works.

## Notes

- Use a current desktop browser. Route maps need internet access.
- The basic app is local; the optional server and sync CLI store data on this
  machine.
- FIT developer fields are skipped, and activities align by elapsed time or
  distance from their own start.
- Full details, options and troubleshooting: [doc/README-full.md](doc/README-full.md)
