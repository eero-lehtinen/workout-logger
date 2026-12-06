# Phase 12: Measurements

Plan for the measurements feature ([features.md](../features.md#measurements-custom-data)).
Delete this file when the phase is done and its decisions are in the design
docs.

## Goal

The owner's use case, which the phase is done when it works on the phone:

1. Body weight arrives from Health Connect without any action.
2. Biceps circumference and similar are logged by hand in a few taps.
3. One chart shows body weight, biceps, and bench press e1RM on the same time axis.
4. Existing measurements come in from a file.

## What exists

- **Schema.** `metric` and `measurement` are in schema v1 with `source`, `external_id`, `note`, `position`, and `archived`, and `measurement` has an index on `(metric_id, measured_at)`. Schema v3 adds two columns for [left and right](#left-and-right) and the `chart_view` table for [views](#combined-chart).
- **Seed.** The `body_weight` metric is seeded with a deterministic id. The FitNotes conversion already maps body tracker data to `metric` and `measurement` rows with `source = 'import'`.
- **Sync.** `writeDeterministic`, the `hc` pseudo-node, and the `healthConnect` id namespace exist.
- **Charts.** `TimeChart` has trend lines, zoom, and the range row. `chart.stories.tsx` has two prototypes built directly on ECharts: stacked panels with a linked crosshair, and an overlay normalized to % change that rebases on zoom.
- **Nothing else.** No queries, commands, screens, plugin, or settings for measurements.

## Decisions

### Metrics

- **Built-in metrics.** Seed, next to `body_weight`: `body_fat` (%), `lean_body_mass` (kg), and circumferences in cm: neck, shoulders, chest, waist, hips, upper arm, forearm, thigh, calf. The last four are [sided](#left-and-right). This bumps `CATALOG_REVISION`. Names are data in English, like exercise names ([translations.md](../translations.md)).
- **Unused metrics stay out of the way.** The Body screen lists a metric only when it has measurements. The others appear in the "Add metric" picker. The picker hides a built-in when a custom metric with the same name exists, so the owner's FitNotes "Biceps" doesn't get a twin.
- **Units.** `metric.unit` stays free text. Two values are convertible: `kg` displays in the weight unit setting, and `cm` displays in a new synced setting `length_unit` (`cm` or `in`, default by weight unit: lb gives in). Storage is always kg and cm; conversion happens only in the UI, as for weights. Any other unit (`%`, `h`, `kcal`, none) is shown as written.
- **Custom metrics.** Name, unit (kg, cm, %, or typed), and whether it is sided. Rename, archive, reorder, delete. Deleting a metric writes only its tombstone; queries hide its measurements (invariant 2).
- **A measurement's day** is the local date of `measured_at` in the device's current zone. `measurement` has no `tz` column and doesn't need one: nothing is derived per day.

### Left and right

One metric holds both sides; the side is on the measurement.

- **Schema v3:** `metric.sided` (flag, default 0) and `measurement.side` (`left`, `right`, or null). One migration step per [migrations.md](../migrations.md); the row upgrade adds the defaults.
- **Logging.** A sided metric has two fields in the log sheet, L and R (Finnish V and O). Either can be left empty, so logging one side only, always or just this time, needs no setup.
- **Display.** Everywhere a sided metric shows values, it shows the sides that have any: the list row reads `L 38.5  R 38.0 cm`, or just `R 38.0 cm` for someone who only measures the right arm. A side that was never logged is never shown as missing.
- **Charts.** Each side is its own series, named with its side ("Upper arm L"). The metric screen draws a line per side that has data.
- **Values without a side** on a sided metric (older imports, or a metric switched to sided later) stay valid and form a third series named without a side. Switching a metric back to unsided keeps the sides on its measurements and shows them as one series.
- **Unsided metrics** never show a side field.

### Screen

- **A view inside the History tab.** The bottom bar stays at five tabs: at 360 px a sixth leaves 60 px per tab for a 56 px pill and labels of about that width. History gets a switch at the top, Training and Body (Finnish "Keho"); Body is at `/history/body`, a metric at `/history/body/$metricId`. The switch replaces the history entry instead of pushing one, so back from either view leaves History as it does today, and the last view is remembered on the device. The glossary term stays *measurement*; "Body" goes in the UI terms table.
- **Layout** of the Body view, top to bottom:
  1. The combined chart with its series chips, mode switch, and period.
  2. One row per metric with measurements: name, latest value and its date, change over the period, and a sparkline.
  3. "Add metric".
- **Log sheet**, from a button in the header. One date and time field, default now, and one number field per listed metric, each showing the last value as a placeholder. Fill in any subset and save: one command, one transaction, one undo. This makes a tape-measure session of five values one sheet instead of five. Decimal comma is accepted.
- **Metric screen**, from a row: a `TimeChart` of that metric with smoothing and the trend rate; latest, lowest, highest, and change in the period; the measurements newest first with a source icon and note. Tapping a measurement edits value, time, and note; delete has undo.
- **Empty state** names the three ways in: log a measurement, connect Health Connect (Android), import a file.

### Combined chart

- **Series kinds:**
  - a metric, or one side of a sided metric;
  - an exercise with a per-session history metric, default best e1RM (`historySeries`, so the e1RM rep limit and all exercise types work as on the history screen).

  Weekly weighted sets per muscle group and sessions per week are in features.md but not in this phase; the series reference format leaves room for them.
- **Picking series.** Chips above the chart, one per series of the view, in the series' color. "Add" opens a sheet with two lists: metrics, and the exercise picker with its search and sort. A sided metric is listed once per side that has data. At most 6 series, the size of the palette.
- **Two modes**, switched above the chart:
  - **Stacked:** one panel per series, each with its own value axis and unit, sharing the time axis, zoom, and crosshair. This is the default: it shows real values, and it works for any mix of units.
  - **Overlay:** one panel, each series as % change from its first value in the visible range, rebased on zoom. It answers "what moved most".

  A dual value axis is not offered: its two scales can be picked to show any relation.
- **Tooltip.** Series are measured on different days, so the crosshair shows each series' latest value at or before its time, with that value's date when it differs.
- **Smoothing** per series, from the chip's menu: off, 7, 14, or 30 days. A trailing mean over the time window, not over a point count, so gaps don't stretch it. Raw values stay as faint dots under the smoothed line. Default 7 days for body weight, off otherwise. In overlay mode the base is the smoothed value.
- **Trend.** Each series gets the existing least-squares trend for the range in view, stated below the chart: "Body weight −0.4 kg per month, Bench press e1RM +1.2 kg per month". In overlay mode the rate is in % per month.
- **Period** uses the history screens' period control and its device preference.
- **Views.** A view is a named, saved chart: its series, each one's smoothing, and the mode. A user makes one per question, e.g. "Cut" (body weight, waist), "Arms" (upper arm L and R, curl e1RM), "Strength" (three lifts).
  - A switcher above the chart lists the views in their order; "New view" is its last item. The view shown last is remembered on the device, like the period.
  - Editing a view (name, series, smoothing, mode) saves as it changes. Rename, duplicate, reorder, delete with undo.
  - With no views, the chart area offers "New view". Nothing is created by default: a made-up starter view would sync to every device and need deleting.
  - Views are rows of a new synced table, `chart_view (id, name, position, mode, series_json)`, in schema v3. A row per view means edits to different views on two devices both survive; a list inside one setting would lose one of them. `series_json` is an array of series references; a reference whose metric or exercise is gone or deleted is skipped on read and removed at the next edit (invariant 6).
- **Full screen** as on the exercise history screen.

### Bulk import

A CSV or TSV file, or pasted text, from the Body view's menu and from Settings → Data.

- **Shapes.** Long (`date, metric, value`, optional `time`, `side`, `note`) and wide (`date`, optional `time`, one column per metric or per side of one), told apart by the header row.
- **Mapping step.** Each column is assigned to date, time, note, a metric (with a side, for a sided one), or skipped. "Left Bicep" and "Right Bicep" columns can so go to one metric's two sides. Metric columns and names are matched to existing and built-in metrics by name; an unmatched one offers "new metric" with a unit. Columns for a kg or cm metric ask which unit the file uses.
- **Parsing.** Dates as ISO, `d.m.yyyy`, or `m/d/yyyy`; when a file fits both day-first and month-first, the user picks. Decimal comma or point. A row without a time gets 12:00 local, so a zone change can't move it to another day.
- **Preview** before anything is written: counts of new, changed, unchanged, and invalid rows, the invalid ones with their line numbers, and the first rows as they will be stored.
- **Ids.** `UUIDv5(import namespace, "<metric id>:<side or empty>:<measured_at>")`, `source = 'import'`. Importing the same file again changes nothing, and a corrected file updates the values.
- **Writes** go through the ordinary write API with the device's clock, one transaction, one undo. Unchanged rows are not written. This differs from the catalog and Health Connect, which use a pseudo-node HLC: a file import is one user action on one device, and the newer file should win over the older one. sync.md gets a row for it.
- **Library.** `papaparse` for delimiter detection and quoting, loaded with the import screen. New dependency; nothing in the workspace parses CSV.
- **Where the code is.** The parser and the row planner (file text + mapping → rows and counts) are pure functions in `packages/core`, so the planned CLI can reuse them.
- **Limit.** 20,000 rows per file. A row is about 150 bytes of stored data, so ten years of daily weight is about 0.5 MB of the 10 MB default quota.

### Health Connect

Research, 2026-12:

- **No usable third-party plugin.** The free Capacitor 8 plugins expose neither a record's last-modified time nor deletions; the one fork that does targets Capacitor 7 and is at 0.0.x; Capawesome's is paid. The app already has a Kotlin plugin, so this is a second one, `HealthConnect`, on `androidx.health.connect:connect-client` 1.1.0 (needs `compileSdk` 36 and AGP 8.9.1; the project has 36 and 8.13.0).
- **Record ids are assigned by the device's Health Connect store**, so the same weigh-in has different ids on two phones, and after a phone change. The id in sync.md's table (`UUIDv5(HC record id)`) would duplicate every record on the second phone.
- **Health Connect has no circumference types.** Body types are weight, height, body fat, lean body mass, bone mass, body water mass, and basal metabolic rate. Circumferences are manual or file import only.
- **Sideloaded apps** are not mentioned in the docs; the access declaration is a Play step. The [spike](#1-health-connect-spike-s-done) showed they work.

Design:

- **Types.** Weight → `body_weight`, body fat → `body_fat`, lean body mass → `lean_body_mass`. Each is a read permission the user can refuse separately.
- **Plugin methods:** `availability`, `checkPermissions`, `requestPermissions` (types and history), `readRecords(type, pageToken)`, `getChangesToken(type)`, `getChanges(token)`. Records carry id, time, value in the storage unit, last-modified time, and the writing app's package.
- **Row id:** `UUIDv5(healthConnect namespace, "<type>:<package>:<time ms>")`. The same record on any phone gives the same row. `external_id` holds the device's Health Connect record id, used only to find the row for a deletion.
- **HLC:** the record's last-modified time, node `hc`, through `writeDeterministic`. A value corrected in the source app overwrites the row, unless the user edited or deleted the row in this app.
- **Unchanged records are not written.** A source app can rewrite all its records without changing them, which moves every last-modified time (seen in the spike). The import compares time, value, and `external_id` with the local row and skips equal ones, so a rewrite doesn't push every row again. Two phones can so hold different HLCs for the same row until they sync; LWW keeps the later, with the same data.
- **First import** reads everything, 1000 records a page. It asks for history access, a second screen in the same permission flow. Without it Health Connect returns only the last 30 days, with no error, so the import can't tell from the read: the settings row checks the permission, says what is missing, and offers the grant again.
- **Older history.** Health Connect only has what the source app wrote since it was connected. Earlier weigh-ins come from the source's own export through the [file import](#bulk-import); the Withings export is a wide CSV, and it is one of the import's test files.
- **Later imports** use the Changes API with one token per type, kept on the device. An expired or missing token (they last 30 days) falls back to a full read, which is idempotent.
- **Deletions.** A deletion change carries only the record id. The row is found by `external_id` and deleted with an ordinary write, only if its HLC node is still `hc`. A phone that didn't first import the record can't match the id and leaves the row; the user deletes it in the app.
- **When.** On app start and resume, if enabled and permitted, and from "Import now". Never in the background.
- **Sources.** Several apps may write the same weigh-in (the scale's app and Google Fit). The settings sheet lists the writing apps seen with their record counts and a switch each; turning one off deletes its unedited rows and skips it from then on. The choice is a synced setting.
- **Settings → Measurements → Health Connect** (Android only): connect, the permissions held, the last import's time and counts, the sources, "Import now".
- **Manifest.** The three read permissions and `READ_HEALTH_DATA_HISTORY`, the `<queries>` entry, and the rationale intent filter with its Android 14 `activity-alias`. Both open the app at `/privacy`.
- **Release.** The plugin needs a new APK, so `MIN_NATIVE` rises with the web change that uses it.
- **Read only.** Nothing is written to Health Connect.

### Privacy

Body measurements are more plainly health data than sets and reps
([privacy.md](../privacy.md#keeping-it-compliant)):

- Name measurements and Health Connect imports in the notice's list of what is logged, and in the consent text, in both languages.
- Redo the screening in privacy.md that names body measurements as a trigger, and record the conclusion there.
- The notice states what is read from Health Connect, that it is only read, and that it syncs like other data. Health Connect's rationale screen shows this notice.

## Stages

One PR each. Stages 2 to 4 give a usable feature without Health Connect.

### 1. Health Connect spike (S) [done]

Result, 2026-12-06, on the owner's phone (Android 16, Health Connect in the
system) with a debug APK installed over adb, `connect-client` 1.1.0, and the
manifest entries of the design. The spike code is deleted.

| Check | Result |
| --- | --- |
| Availability, history feature | Available. |
| Permission screen for a sideloaded app | Opens, lists the three types, grants them. |
| History access | A second screen in the same request. Refused, then requested again: only that screen is shown. |
| Read without history access | The last 30 days, no error. |
| Read with history access | Everything, back to when the source app was connected. |
| Changes token and `getChanges` | Work for each type. |
| Record metadata | Id, time, zone offset, last-modified time, writing app, and the source's `clientRecordId` and version are all readable. |
| Sources | One app (Withings) wrote every record; no instant had two records. |
| Last-modified time | The same minute for every record, months after the oldest: the source had rewritten them all. |

Not tested: a release-signed APK (signing doesn't enter Health Connect's
checks, and a debug install is as far from Play as a release one), an edit
or a delete in the source app, two writing apps.

### 2. Core (S–M) [done]

- Schema v3: `metric.sided`, `measurement.side`, and the synced table `chart_view` (table type, synced column registry), with the migration step, its row upgrade, and fixture tests.
- `packages/exercises`: the built-in metrics, `CATALOG_REVISION`.
- `settings.ts`: `length_unit`, `health_connect` (enabled types, sources turned off), each with a valibot schema.
- `domain/units.ts`: cm and inches.
- `domain/series.ts`, pure and unit-tested: the trailing time-window mean, % change from a start time, the latest value at or before a time, change over a period.
- `queries/measurements.ts`: metrics with their latest value and count; a metric's measurements from a date; the points of a list of series references, where exercise series reuse the performances query and `historySeries`.
- `commands/measurements.ts`: log several measurements at once; edit and delete one; create, edit, archive, reorder, and delete a metric; create, edit, duplicate, reorder, and delete a view, with a valibot schema for `series_json`.
- Tests for each, including deleted and missing metrics (invariant 6).

### 3. Body view and manual entry (M) [done]

Built differently from the design above:

- A metric's unit can't be changed after it is created: the stored numbers wouldn't follow, and another device could log a value offline during the change.
- A device whose sign-in predates the consent text that names measurements asks with a checkbox in the log and edit sheets ([privacy.md](../privacy.md#consent)).
- Saving an edited measurement shows no undo toast; deleting one does.

- The Training and Body switch in History, the routes `/history/body` and `/history/body/$metricId`, back behavior per [architecture.md](../architecture.md#navigation-and-back).
- The metric list, the log sheet, the metric screen, add and edit metric, the empty state.
- Stories at phone and PC widths with a fixture of a year of daily weight and sparse circumferences, one sided metric with both sides and one with only the right; play functions log, edit, delete, and undo.
- Translations in both languages; "Body" in the UI terms table.
- Privacy notice and consent text.

### 4. Combined chart (M) [done]

Built differently from the design above:

- "Add" on the chips opens a menu with Measurement and Exercise, each opening its own sheet, instead of one sheet with both lists: the exercise picker is a sheet of its own with search, sort, and muscle filters.
- The metric screen's smoothing is a device preference per metric, not part of a view.
- After a view is deleted, the next one in the list is shown.

- `MultiTimeChart` in `components/chart`, with props that don't mention ECharts, built from the two prototypes; the prototype stories are deleted.
- Shared with `TimeChart`: options, the tooltip, the range row, zoom reset, the trend fit.
- The view switcher and view editing, series chips, the series sheet, the mode switch, smoothing, trend text, full screen.
- Smoothing and trend on the metric screen's `TimeChart` (a raw-points series under a line series).
- Stories for both modes with three series of different units and densities; an e2e test that makes a view with a metric and an exercise and finds it after a reload and on a second synced device.
- **Exit:** goals 2 and 3.

### 5. File import (M) [done]

Built differently from the design above:

- A file that isn't UTF-8 is read as Windows-1252, which spreadsheets on Windows save.
- An archived metric that gets rows is unarchived by the import, or the rows would be hidden.
- A stored row counts as unchanged only if its note is also equal; a file without a note column leaves stored notes alone.
- A dot only separates `d.m.yyyy`, so the day-first or month-first question comes up only for `/` and `-` dates.

Measured: 20,000 rows import in 2 to 6 s and undo in about 3 s in Chromium (`e2e/import.e2e.ts`), so the undo stays the ordinary one.

- `packages/core/src/import/`: parse, detect shape and date format, plan rows; tests with long, wide, Finnish-formatted, and broken files.
- The import flow: file or paste, mapping, preview, write, undo.
- Check the undo stack with a 20,000-row transaction, since `_undo` keeps a previous version per row; if it is too slow, the import's undo deletes by the ids it wrote instead.
- sync.md: the import row in the deterministic writes table, and the `import` id namespace.
- **Exit:** goal 4.

### 6. Health Connect import (M)

- The plugin in `apps/android` with the methods above, and its TypeScript wrapper next to `RestTimer`'s.
- `packages/core`: Health Connect records → `DeterministicRow`s, and the deletion rule; tests that two imports of the same records write nothing the second time, also when only their last-modified times moved, and that a user's edit survives.
- The import run on start and resume, the token store, the settings sheet.
- `MIN_NATIVE`, an APK release, and the device check: first import, a new weigh-in, an edit and a delete in the source app, a refused history grant, a source turned off.
- sync.md: the new row id; architecture.md: the Health Connect section as built.
- **Exit:** goal 1.

### 7. Wrap-up (S)

- features.md, glossary.md, architecture.md (data model notes, charts, repository layout), README status.
- implementation-plan.md: the phase marked done with its result; this file deleted.

## Not in this phase

- Scatter plots and relative strength (P2 in features.md).
- Training series other than per-session exercise metrics: weekly weighted sets, session counts, duration.
- Goals and target lines.
- CSV export of measurements. The snapshot export already contains them.
- Health Connect types other than the three above, and background imports.
