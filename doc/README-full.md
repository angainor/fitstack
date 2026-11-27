# FitStack — compare activity files

> This is the full reference. For the short overview, see
> [README.md](../README.md).

FitStack is a local-first web app for putting activities on top of each other.
Load several activities and compare heart rate, power, speed, cadence,
elevation and temperature on a shared timeline.

- Single-file build: double-click `overlay.html`, no install and no server.
- Core app is zero-dependency: vanilla ES modules and Canvas 2D. The optional
  run route map loads Leaflet and Esri's keyless basemap from the web.
- Files are parsed in the browser; nothing is uploaded. The optional run route
  map requests Esri tiles, so the route coordinates go to that tile service
  when the map window is open.
- Optional activity sync companion writes original activity files into
  `data/activities/`.

## Features

- Import `.fit`, `.tcx`, `.gpx` and original activity `.zip` exports.
- When loading a sync folder, read `index.json` so activities show their real
  activity names instead of filenames.
- Display names strip the sync filename's leading date/time, underscores and
  trailing activity ID. The activity date remains in the Date
  column/cards.
- Stacked, x-synchronized panels for heart rate, power, speed, cadence,
  elevation and temperature.
- X-axis switchable between **elapsed time** and **distance**.
- Hover crosshair with a per-activity readout; drag across a region to zoom,
  shift-drag to pan, wheel to zoom around the cursor, double-click to reset.
- Raw or 5/15/30-second moving-average smoothing.
- Min/max envelope downsampling, so 10k-point recordings stay smooth without
  hiding sprints or surges.
- Summary table with discipline-aware columns: cycling keeps power/speed and
  elevation, running uses pace and shows power only when it was recorded, and
  swimming shows average interval pace, total strokes, SWOLF and average strokes per
  length. Deltas are against a selected baseline.
- Searchable activity list: filter loaded activities by name, distance range
  (km), and average power range (W); sorted newest first, with an `N of M`
  count and optional chart filtering.
- One activity table is the only list: row-level eye/remove controls, with the
  baseline, x-axis, smoothing and metric toggles in a toolbar above it.
- Dark/light theme switch in the header; the choice is remembered and the
  palette plus chart axes adapt.
- Focused comparisons from the main activity table: tick 2–4 runs, swims or
  bikes; run windows show auto-laps and route playback, swim windows show
  grouped sets and all intervals, and bike windows show outdoor maps plus
  workout intervals. No duplicate activity lists are shown.
- Focus-window plots above the interval table, with per-metric show/hide and
  translucent interval bands in the same colors as the interval type badges.
- Local workouts: define Warmup/Work/Recovery/Cooldown/Rest intervals by time or
  distance in the Workouts editor and attach one to an individual activity from
  the dropdown next to its name in a bike, run or swim focus window. Served by
  `./run.sh` they are saved under `workouts/`; opened from `overlay.html` they
  are stored in the browser and can be exported/imported as JSON.
- Per-activity color **and** line style, plus direct names, so the chart does
  not rely on color alone.
- A built-in three-effort demo that randomly picks one of four embedded race
  routes: HimalayanXtri, Celtman bike, Celtman run, or Norseman bike.

## Quick start

```bash
# Option A: self-contained page
xdg-open overlay.html        # or double-click it

# Option B: serve the modular source
./run.sh                     # http://127.0.0.1:8000/
```

The modular `index.html` needs a local server because browsers block ES module
imports on `file://`. `overlay.html` is the bundled single-file version and
works from `file://`.

`./run.sh` also starts the small local workout API. It is the preferred mode:
the Workouts editor writes `workouts/*.json` plus the attachment map, and the
bike, run and swim focus windows read them from disk. Opening `overlay.html` directly
still supports the full Workouts editor through the header button; those
workouts are stored in this browser's `localStorage`. Use **Export** and
**Import** to back them up or move them between machines.

## Workouts

Click **Workouts** in the header and define a reusable interval structure: give
it a name, add rows with a type (Warmup, Work, Recovery, Cooldown or Rest), and
choose **Time** or **Distance** for each row. Time accepts `mm:ss` or seconds;
distance accepts `400 m`, `1.0 km` or plain metres, then save. Served with
`./run.sh`, workouts are written as JSON files under `workouts/`; opened from
`overlay.html`, they are stored in the browser. The storage note above the
editor says which mode is active.

The header link opens the full-page editor when the app is served and the
in-app Workouts panel when `overlay.html` is opened from disk. **Export**
downloads one `overlay-workouts.json` bundle containing the workouts and their
activity attachments. **Import** accepts that bundle, a single server
`workouts/<slug>.json` workout file, or several selected JSON files at once
(including `attachments.json`). Browser storage is per browser/profile, so
export is the backup and the way to share a library.
Opening the standalone `workouts.html` page from disk still requires the local
server; use the header **Workouts** button in `overlay.html` instead. File-mode
and server-mode libraries are separate: export from one and import in the other
to move workouts between them.

Use **Add repeat** to create a Repeat group instead of typing a Work/Recovery
pair over and over. A new group starts as 8 × Work 5:00 / Recovery 2:00; edit
the count, change the nested rows, or use its own **Add interval** button. The
group is stored as `{type:"repeat", repeat, intervals}` and expanded into
individual intervals when the workout is attached to an activity. Rows inside a
repeat may mix time and distance.

In bike, run and swim focus windows, each activity card has a workout dropdown.
Selecting a workout attaches it to that activity (stored in
`workouts/attachments.json` when served, browser storage otherwise) and
replaces its native laps, splits or power-auto intervals with the workout’s
types and lengths. Time intervals use their planned duration; distance
intervals end when the activity reaches the planned distance and report the
actual elapsed time. Bike rows show power, HR and cadence; run rows show pace,
HR, cadence and stride; swim rows show time/distance, pace, HR and cadence with
strokes/SWOLF blank. Swim grouped sets are based on recorded laps, so a
workout-backed swim shows its all-interval table, plots and map without a
grouped-set comparison. Choosing **No workout** restores native laps or
auto-detection.

## Saved comparisons (server only)

When the app is served by `./run.sh`, a **Saved comparison** bar is shown above
the activity list, even before any activities are loaded. Saving stores the
activity set, the eye visibility set, the compare checkbox selection (up to
four), the baseline, and the X-axis, smoothing and metric-toggle options in
`comparisons/<slug>.json`. The loaded activity files are also cached under
`data/activity-cache/`, because a browser does not expose the absolute path of
a file selected through an input. The cache is content-addressed, so the same
activity is stored once even when several comparisons use it.

Before uploading a file, the client asks
`/api/activity-cache/lookup` whether an identical file (name, size and
SHA-256) is already in `data/activities/`; if it is, the saved entry refers to
that file and no cache copy is made.

Loading restores the activities from that cache and applies the saved view. It
therefore works when the originals came from a folder other than
`data/activities/`. Comparisons created before activity caching first try
`data/activities/<source filename>`; if a file cannot be found, the comparison
is kept pending, the missing files are named, and loading the folder applies it
automatically. Re-saving such a comparison stores its files in the cache for
next time. The bar is hidden when `overlay.html` is opened from disk or the API
is unavailable; saved comparisons are not stored in browser storage. The cache
API is `POST/GET /api/activity-cache`, plus
`POST /api/activity-cache/lookup` for reuse checks.

## Importing activities

From your activity service, choose **Export**:

- **Original** gives a `.fit` file, usually inside a `.zip`. Both are supported.
- **TCX** contains GPS, heart rate, cadence and (if recorded) power.
- **GPX** contains the track and usually heart rate; power/cadence depend on
  the device and export.

Then drag the files onto the page, use **Add files**, or use **Load folder**
and select `data/activities/` to load a whole sync folder at once.

## Garmin Connect sync (optional CLI)

Garmin has no public API for personal apps, so this uses the unofficial
[`garminconnect`](https://pypi.org/project/garminconnect/) package. Treat it as
a convenience, not a stable contract.

### One-time setup

```bash
./sync/setup_env.sh
```

Everything is installed under `env/`, not system-wide and not in `/tmp`:

- `env/bin/uv`
- `env/python/` — standalone CPython 3.12
- `env/venv/` — `garminconnect` 0.3.20 and its dependencies
- `env/cache/`, `env/tmp/` — package caches and install-time temp files

`env/venv` is the actual virtual environment (the project keeps it under
`env/` instead of naming it `.venv`). Activate it with:

```bash
source env/venv/bin/activate
python -V                    # 3.12.16
python -c "import garminconnect; print(garminconnect.__file__)"
deactivate
```

Or run commands through it directly:

```bash
env/venv/bin/python sync/garmin_sync.py status
```

`./sync/garmin_sync.py ...` switches to this environment automatically; you do
not need to activate it for the sync CLI. The venv intentionally has no `pip`;
use `uv` for packages:

```bash
env/bin/uv pip list --python env/venv/bin/python
env/bin/uv pip install --python env/venv/bin/python <package>
```

If an IDE only auto-detects `.venv`, point it at `env/venv/bin/python` or
create a symlink: `ln -s env/venv .venv`.

### Log in

```bash
./sync/garmin_sync.py login
# pin the account explicitly (useful if GARMIN_EMAIL is set):
./sync/garmin_sync.py login --email you@example.com
# ONLY for accounts hosted on connect.garmin.cn:
./sync/garmin_sync.py login --cn
```

Enter your Garmin email and password (and MFA code if enabled). The CLI prints
the email and SSO domain it is about to use before submitting. The password is
used only for that login and is not stored. Tokens are cached at
`env/garmin_tokens.json` with mode `0600`; the parent directory is `0700`. The
file is gitignored.

Set `GARMIN_EMAIL` if you want the email prefilled; `--email` overrides it.
`--email` and `--cn` are accepted by every command, not just `login`.

The default is the **global** server (`garmin.com`), which is correct for a
normal `connect.garmin.com` account. Do **not** add `--cn` for a global account:
it sends the login to `garmin.cn` and produces a 401 even when the same
credentials are valid on `connect.garmin.com`.

#### 401 Unauthorized

`401 Unauthorized (Invalid Username or Password)` comes from Garmin's SSO as a
literal `INVALID_USERNAME_PASSWORD` response. It is not a rate limit and not a
parser bug; `garminconnect` stops its strategy chain immediately on this status.
Check, in this order:

1. You are **not** passing `--cn`. The default is the global server
   (`garmin.com`); `--cn` is only for accounts hosted on `connect.garmin.cn`.
   A global account using `--cn` gets a 401 even with valid credentials.
2. The same email and password work at https://connect.garmin.com in a private
   browser window, and the account is not locked.
3. You are using the Garmin account email, not a separate username.
4. The account is not Google/Apple/Facebook-only. Social sign-in accounts may
   have no Garmin password to give the CLI.
5. Only if your account is actually hosted on `connect.garmin.cn`, pass `--cn`.
6. `GARMIN_EMAIL` is not set to a stale address. Run `echo "$GARMIN_EMAIL"`;
   the login banner shows the address actually used.
7. You are not on a VPN/proxy that Garmin is challenging. A 401 is usually
   credentials, but try the browser on the same network.

Run `./sync/garmin_sync.py login --verbose` once to see which strategies run.
Do not paste your password or the token file; the library logs strategy names
and sanitized errors, but review the output before sharing. Do not retry many
times in a row: repeated failures can lock or rate-limit the account.

If login still cannot succeed, manual export from Garmin Connect remains fully
supported.

### List, inspect, download

```bash
./sync/garmin_sync.py list --days 30
./sync/garmin_sync.py list --days 90 --sport cycling
./sync/garmin_sync.py show 123456789
./sync/garmin_sync.py download --days 30 --sport cycling
./sync/garmin_sync.py status --files
./sync/garmin_sync.py rename --dry-run
```

`list` is compact by default (date, sport, distance, time, name, ID). Use
`--json` for raw data. `show` prints one activity's metadata.

`download` fetches the original file, extracts the FIT from Garmin's ZIP, and
writes it to `data/activities/`. Downloads are incremental: an activity whose
file already exists is skipped unless `--force` is passed. A sidecar
`data/activities/index.json` records names, dates and files.

Useful options:

```bash
--days 90            # look-back window
--start/--end        # explicit YYYY-MM-DD window
--sport cycling      # Garmin type key; comma-separate several
--limit 0            # no limit (default 30)
--ids 111,222        # specific activities, ignores the date window
--dry-run            # show what would be downloaded
--force              # re-download existing files
--delay 0.5          # seconds between requests
--filename-mode name|id # name = date_activity-name_id (default); id = date_sport_id
```

By default `download` selects the **newest 30** matching activities. For a
whole year, pass `--limit 0`; already-downloaded activities are skipped, so it
is safe to re-run:

```bash
./sync/garmin_sync.py download --start 2026-01-01 --end 2026-12-31 --limit 0
```

The CLI prints a note when a limit truncates the result.

### File names

New downloads are named `YYYY-MM-DD_HHMM_<activity-name>_<activity-id>.fit`.
The name is Garmin's activity title (often the workout name); the date and ID
keep repeated names unique. Use `--filename-mode id` for the old
`date_sport_id` scheme.

To rename files downloaded before this change, without re-downloading:

```bash
./sync/garmin_sync.py rename --dry-run   # show what would change
./sync/garmin_sync.py rename             # apply
```

`rename` updates `index.json` and is safe to dry-run first. Reload the folder
in the app afterward.

After downloading, open the app, click **Load folder**, and select
`data/activities/`. The app reads `index.json` from that folder and uses the
activity names for the list, table and tooltip.

### Caveats

- The API is unofficial and can break when Garmin changes its login or
  endpoints. The library version is pinned for that reason.
- Automated access may conflict with Garmin's terms of service. Use it for
  your own data, at your own risk; don't redistribute the data.
- Garmin may rate-limit or temporarily block repeated logins. The CLI sleeps
  between downloads and never polls.
- If sync breaks, exporting activities manually from Garmin Connect always
  works. The app does not depend on the CLI.

## Using the charts

- **X-axis**: elapsed time aligns activity starts; distance aligns by recorded
  distance. Distance mode is disabled when no visible activity has distance
  data.
- **Pace orientation**: when the chart shows pace instead of speed, faster
  (lower) pace is at the top, matching the focus windows. The Y min box is the
  faster bound and Y max the slower bound.
- **Panel height**: every metric panel uses the same larger 220 px height,
  matching the focus-window plots; HR, power, speed, cadence, elevation and
  temperature are no longer different heights.
- **Smoothing**: centered moving average over the selected time window. The
  setting is re-applied after loading new activities. The tooltip uses the
  smoothed series that is drawn; the summary table reports raw-sample stats.
- **Zoom/pan**: drag across a panel to zoom to that x-range; shift-drag to
  pan; scroll over a panel to zoom around the cursor; double-click to reset.
  All panels share the same x-view.
- **Tooltip**: hover any panel to see every visible activity's values at that
  time or distance. Panels show dots on the nearest samples.
- **Visibility**: the eye button in each activity-table row hides a line
  without removing it; the row dims. The × button removes the activity.
- **Baseline**: choose an activity in the controls toolbar; table deltas are
  relative to it.

## Theme

The sun/moon button in the header switches between dark and light mode. The
choice is stored in `localStorage`. The light theme uses a darker activity
palette plus theme-aware chart axes, grid and tooltip colors so the lines stay
readable.

## Finding activities

The activity list above the charts is searchable:

- Type part of an activity name into **Filter by activity name**. Matching is
  case-insensitive; `business` finds names such as "SMART - Takin' Care of
  Business - 90".
- **Distance km** accepts min/max bounds. It uses the same distance shown in
  the table: recorded/GPS distance for ordinary activities and lap/GPS distance
  for swims.
- **Avg power W** accepts min/max average-power bounds. When either bound is
  set, only activities with average power are listed; this includes cycling and
  running (or any sport) when power was recorded. Activities without power are
  excluded.
- The name, distance and power filters combine and always apply to the charts
  and Swim sets view as well as the activity table.
- Rows are sorted newest first; the Date header shows the direction.
- The count shows `N of M`; clear the inputs to remove individual filters.
  Escape clears the focused range field.
- **Hide all** next to the filter hides every loaded activity; the button
  becomes **Show all** and restores them.
- The stats columns adapt to the activities currently listed:
  - **Cycling**: average/max HR, average/NP/max power, speed, elevation gain,
    cadence and calories.
  - **Running**: pace instead of speed; cadence is shown as steps per minute
    (2× the recorded cycles); the power column is omitted when none of the
    listed runs has power data.
  - **Swimming**: distance from the laps for pool swims (GPS/recorded distance
    for open water), distance-weighted average pace over non-drill intervals,
    total strokes, SWOLF and average strokes per length, plus HR and calories.
    Drill laps are excluded from the pace, stroke and SWOLF averages.
  - **Mixed disciplines**: a generic speed/pace column and the columns that
    have data.
- Click any table header to sort by that column; click it again to reverse the
  direction. The active column shows ↑ or ↓. Date starts newest-first; other
  columns start ascending. Activities without a value for the sorted metric
  stay at the bottom. Sorting applies to the filtered list and does not change
  which activities are drawn.
- The table scrolls vertically with a sticky header, so a folder with hundreds
  of activities stays usable.
- The filter applies to activities currently loaded in the page; use **Load
  folder** first.
- Filtering immediately declutters the chart: only matching activities are
  drawn, so a name filter such as `business` leaves just those lines.
- Clearing the filter restores the chart lines that were visible before the
  filter; the table row eye buttons still control the underlying visibility.
- The chart subtitle shows the smoothing window and, while filtering, how many
  matching activities are drawn.
- Deltas remain relative to the selected baseline, whose name is shown in the
  table subtitle even when its row is filtered out.

## Comparing activities

Comparison starts in the single main activity table. Runs, swims and bikes
have a checkbox beside their name. Tick **2–4** of one discipline, then use
**Compare selected** in the compact bar above the table. There is no second
activity list. The stroke selector appears in that bar only for swims. Focus
windows open at 1500 px; click any table row to toggle a highlight.

Every focus window also has a **Plots** panel above its interval table. It
overlays the available metrics (heart rate, power, pace/speed, cadence and
elevation where recorded) with one line per activity, and each metric has a
checkbox to hide or show its plot. The four activity series use a fixed
color-vision-oriented palette — **red, blue, green and magenta** — assigned by
selection order, with a distinct dash pattern per series as a secondary cue.
The main activity window keeps its broader palette. Transparent vertical bands mark the interval
extents in the same colors as the type badges. Unchecking an interval type in
the table hides its bands as well. An **Overlays** checkbox hides or restores
all colored bands at once; the interval-type checkboxes still choose which
bands are shown when overlays are on. Hovering a plot shows the elapsed time and
each activity's nearest value. Each plot has min/max Y boxes; leave them blank
for automatic scaling. Pace boxes accept `m:ss`. Default bounds keep a fixed
side from being stretched by outliers: HR starts at 80 bpm, pace is capped at
15:00, and running cadence starts at 100 spm; the opposite side remains
automatic. Bike rpm and swim stroke rate are left auto-scaled because their
normal values are below 100. Custom Y values always override the defaults.

The plot header also has an **Elapsed time / Distance** switch for every plot.
Distance mode uses the recorded sample distance, or falls back to cumulative
interval/lap distances when the recording has no distance channel, so pool
swims and treadmill runs still get a distance axis. Traces, interval bands and
the hover time readout all move to the same axis; the Distance button is
disabled when no distance is available. Short axes label in metres, longer ones
in kilometres.

- **Runs** (2–4): the focused window shows each run's recorded FIT laps, or
  1 km splits when lap data is absent. The auto-laps table has per-run interval
  type, length, time, pace, HR and cadence (spm); stride length is added when
  the laps carry it, and a final Summary row shows total distance/time plus
  average pace, HR, cadence and stride for each run. The Summary follows the
  visible interval types: hide Warmup and Recovery and they drop out of the
  averages. Cumulative distance from
  the longest run stays on the left. Intervals are classified as warmup, run,
  rest, cooldown or recovery from FIT lap intensity; when a structured workout
  omits lap intensity, the intensity of the workout step referenced by the lap
  is used. Shared checkboxes filter those types and show or hide individual
  columns. Rest laps with zero distance are kept so they can be filtered
  separately. When at least two selected runs have GPS points, the window also
  draws their tracks on a Leaflet map using Esri's keyless World Street Map
  (light) or World Dark Gray Base (dark). A shared slider uses real elapsed
  time and runs to the longest selected run; shorter runs stop at their
  finish.
- **Swims** (2–4): the focused window shows the grouped non-drill set
  comparison and all-interval tables; two-swim windows also include the
  median-pace bars. All-interval tables carry a cadence (strokes/min) column
  and a final Summary row with total distance/time/strokes and average pace,
  HR, cadence and SWOLF. The Summary follows the visible interval types, so
  hiding Warmup, Recovery or Rest removes those laps from its totals and
  averages. Rest, drill, warmup, recovery and cooldown intervals
  are included in the all-intervals view; the grouped set comparison still
  excludes rest and drill. Warmup/cooldown are recognized when FIT lap
  intensity records them.
- **Bikes** (2–4): outdoor rides with GPS get the same route map and real-time
  slider as runs. Every bike window shows workout intervals with Type, time,
  average power, average HR and cadence. Recorded FIT laps are marked **Lap**;
  SMART/indoor rides without usable lap intervals get intervals auto-detected
  from the power trace and marked **Auto**. Each ride card also has a workout
  dropdown; attaching a saved workout replaces the inferred structure with
  its interval types and lengths and computes the actual power/HR/cadence for
  each workout window. Distance intervals end when the ride reaches the planned
  distance and report the actual elapsed time. Shared checkboxes above the interval table show or
  hide **Auto, Lap, Warmup, Work, Recovery, Cooldown and Rest**; a row stays
  visible when any ride has a checked type, and filtered rides’ values are
  blanked. A closing **Summary** row gives the total visible time and
  time-weighted average power, HR and cadence for the shown types. Indoor/roller
  rides without GPS use the interval table only.
- The map loads Leaflet and Esri tiles from the internet; no API key is needed.
  The public `tile.openstreetmap.org` server is deliberately not used because
  its usage policy blocks this app, and CARTO now returns API-key-required
  placeholder tiles. If the library or tiles cannot load, the laps and slider
  readouts still work.
- Map coordinates are sent to the Esri tile service. Do not open the map
  window if you do not want that disclosure.
- Swim whole-activity totals in the main table use distance from laps for pool
  swims (GPS/recorded distance for open water), average non-drill interval
  pace, total strokes, SWOLF and average strokes per length.

## How the data is normalized

- **Distance**: recorded distance when available; otherwise GPS haversine;
  otherwise integration of speed (useful for indoor sessions).
- **Speed**: recorded speed when available; otherwise derived from distance.
- **Power**: average includes zeros; normalized power resamples to 1 Hz,
  applies a 30-second rolling average, then the fourth-power mean.
- **Elevation gain**: 5-sample smoothed altitude with sub-decimeter jitter
  suppressed.
- **Swim average pace**: for pool swims this is the distance-weighted average
  of the non-drill interval timers and distances, so rest and drill time do not
  inflate it; open-water swims use total timer/distance.
- **Gaps**: lines break when the time gap exceeds 30 s or five median sample
  intervals, so dropouts do not get connected with a false straight line.
- **Distance axis**: each activity starts at 0; recorded distance is rebased to
  its first sample. Activities are aligned at their start, not by GPS position.

## Project layout

```text
index.html              modular entry (serve it)
overlay.html            generated single-file app
css/styles.css
js/
  main.js               UI state and wiring
  chart.js              canvas engine (panels, zoom, pan, tooltip)
  fit.js                FIT binary decoder
  tcx.js / gpx.js       XML activity parsers
  xml.js                dependency-free XML parser
  zip.js                ZIP reader (store/deflate)
  parse.js              format dispatch
  metadata.js           sync index.json name lookup
  model.js              normalization and derived channels
  stats.js              averages, NP, elevation gain
  swim.js               swim-set grouping and whole-swim summaries
  swimcompare.js        –4 swim focus window
  run.js                run laps, 1 km fallback, route points
  bike.js               bike workout intervals
  bikecompare.js        bike focus window with map/intervals
  format.js             display formatting
  demo.js               synthetic demo activities on a randomly selected race route
  demo-route.js         generated route points for the four demo courses
test/                   node:test suites and generated fixtures
tools/
  make_fixtures.py      generates FIT/TCX/GPX/ZIP fixtures
  make_demo_routes.py   refreshes js/demo-route.js from the route GPX files
  bundle.mjs            inlines JS/CSS into overlay.html
sync/
  setup_env.sh          project-local uv + Python 3.12 + garminconnect
  garmin_sync.py        login/list/show/download/status
  test_garmin_sync.py   stdlib unittest suite
data/activities/        sync target (gitignored)
env/                    project-local Python tooling (gitignored)
run.sh                  serves the modular app
test.sh                 runs both test suites
```

## Development

```bash
./test.sh
```

This runs the 61 JS tests (FIT/TXC/GPX parsers, ZIP, index metadata, model,
activity-name cleanup, stats, swim sets, cadence and summary metrics, interval
classification, run laps/routes/interval types with cadence and stride,
run-comparison filters and summary rows, recorded, power-auto-detected and
workout/repeat-driven bike intervals including distance entries, run and swim
workout attachment intervals, comparison snapshot/restore and activity cache
ids, default axis bounds, demo route selection, focus plot interval distance
bands, local and server workout storage with export/import, chart view
restoration, pace y-axis orientation, chart panel height, formatting), the 17
Python sync tests, and the 9 local API tests (workout, saved comparison and
activity cache).
`test.sh` finds Node at `/usr/lib/qwen-code/node/bin/node` when `node` is not on
`PATH`.

Individual commands:

```bash
/usr/lib/qwen-code/node/bin/node --test test/*.test.js
env/venv/bin/python sync/test_garmin_sync.py
```

Regenerate fixtures and the single-file build:

```bash
python3 tools/make_fixtures.py
/usr/lib/qwen-code/node/bin/node tools/bundle.mjs
```

The FIT fixture intentionally uses compressed-timestamp headers, the parser
feature most likely to be wrong in a hand-written decoder.

## Limitations

- FIT developer fields (custom channels) are skipped.
- Laps are decoded from FIT but the UI does not show a lap table yet.
- No map, segment or gear comparison.
- A GPX without power/cadence has those panels disabled; it cannot invent data.
- Activities are aligned by elapsed time or distance from their own start.
- The sync CLI could not be tested against a live Garmin account without your
  credentials; auth, listing and download are implemented against
  `garminconnect` 0.3.20's current API.
- The browser app is local-only; it does not upload or fetch anything.
