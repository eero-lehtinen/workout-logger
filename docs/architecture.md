# Architecture

The UI targets two screens: logging is phone-first, while history, routine
editing, settings, and charts must be comfortable on a PC screen.
Narrow screens get one pane with bottom navigation; wide screens (Tailwind
`lg`) get a sidebar and side-by-side panes, e.g. the session's exercise list
next to the logging pane, their content centered together like a single
screen's.

The window never scrolls. Every screen is a `Screen`: a fixed header, a body
that alone scrolls, and an optional fixed footer (the set entry while
logging). On phones, a screen's main action goes in the footer or the body
is aligned to the bottom, so it sits in thumb reach: the Today screen's
Start session button or running session, the Start screen's days, the
exercise editor's Save. The logging screen does both: its ledger, with the
exercise history button, sits at the bottom right above the set entry.
Scrollbars therefore run only beside what scrolls, and sticky
elements never overlap content. Header, body, and footer span the full width,
so on a wide window the scrollbar stays at the edge; their content is
centered within the screen's width. The body pads its content at the top
and bottom, the same on every screen, so a screen's content starts with no
spacing of its own; repeated sections drop their top spacing when first
(`first:pt-0`). The router restores each
screen body's scroll position when returning to the screen, keyed by path.

Toasts (undo, errors) appear at the bottom on phones, in thumb reach above
whatever is fixed there: the tab bar, a screen's footer, or the rest timer,
each marked `data-bottom-chrome`. On wide screens they appear top right.

Shared UI pieces live in `components/`: `SectionHeading` above every card or
block and `FieldLabel` for form labels and chart titles (`headings.tsx`),
`Chip` for every rounded choice, `MoreMenu` for a header's rarer actions,
`IconTip` to name an icon-only header button on hover (it keeps its own
`aria-label`). A screen has at most one `primary` (ink-filled) button;
destructive actions are `danger` text, last on the screen.

Corners come in three sizes. Cards, sheets, dialogs, and floating panels
(menus, select popups, toasts, popovers) are `rounded-2xl` (16px). Every
control is `rounded-xl` (12px): buttons of every size, icon buttons, inputs,
selects, stepper fields and buttons, the segmented control's track, and rows
inside a floating panel. Anything inside a control is `rounded-lg` (8px), with
4px of padding between, so the corners are concentric (the segmented
control's thumb, the rest timer's buttons; a tooltip is this size too). Chips
and small badges stay `rounded-full`, which marks them as toggles, as do
dots, switches, the calendar's today circle, and other shapes whose roundness
is their meaning.

On phones, the on-screen keyboard resizes the layout instead of panning the
page (`interactive-widget=resizes-content` in the viewport meta, honored by
Chrome and Firefox on Android). The shell's height (`h-dvh`) shrinks to the
space above the keyboard, so the header stays and only the footer moves up
with the keyboard. Safari ignores the setting and pans the page.

Colors are `light-dark()` tokens in `styles.css`, so the system's color
scheme picks the theme. Settings can force light or dark through
`data-theme` on the root. The choice is a device view preference
(`lib/theme.ts`), not a synced setting: a phone and a PC may differ, and it
must apply before the database loads. An inline script in `index.html` sets
it before the first paint; the app then pins the matching `theme-color`
and, on Android, the system bar style. The UI language (English or
Finnish) is a device view preference for the same reasons
([translations.md](translations.md)).

## Overview

```
 ┌────────────────────── one TypeScript UI codebase ──────────────────────┐
 │  Web (PWA, browser)                Android (Capacitor shell)           │
 │  ┌──────────────┐                  ┌──────────────┐ ┌───────────────┐  │
 │  │  UI (React)  │                  │  UI (React)  │ │ native plugins│  │
 │  ├──────────────┤                  ├──────────────┤ │ rest timer,   │  │
 │  │ core: domain,│                  │ core         │ │ live update   │  │
 │  │ queries, sync│                  │              │ │ keep-awake    │  │
 │  ├──────────────┤                  ├──────────────┤ └───────────────┘  │
 │  │ SQLite (WASM)│                  │ SQLite       │                    │
 │  └──────┬───────┘                  └──────┬───────┘                    │
 └─────────┼─────────────────────────────────┼────────────────────────────┘
           │  login, push / pull changes (HTTPS; cookie on the web,
           │  bearer token on Android)
           ▼                                 ▼
      ┌──────────────────────────────────────────────┐       ┌─────────┐
      │ Server (Hono): auth, each user's rows,       │◀──────│   CLI   │
      │ snapshots. VPS (Dokploy) + SQLite            │       └─────────┘
      └──────────────────────┬───────────────────────┘
                             │ Litestream replica + daily DB copies
                             ▼
                    Cloudflare R2 (backups)
```

Principles:

- **Local-first.** Every read and write goes to the on-device SQLite database. The network is used for login and sync only. The app is fully usable without an account; an account adds sync and server backups.
- **One UI codebase.** The web build is the product. Android is the same build inside a Capacitor shell, plus a few native plugins.
- **Server stores data, not domain logic.** The server handles accounts, quotas, and the newest version of each user's rows as opaque JSON. It never interprets workout data, so app schema changes never need server migrations.
- **Small data.** Years of training for one user are on the order of 10^4-10^5 sets. Analytics run on-device with plain SQL. No server-side aggregation.
- **Several isolated accounts, not a production service.** Each user's data is separate and private. Robustness targets are "a few users the owner knows", not the public internet. See [accounts.md](accounts.md).

## Tech stack

| Concern | Choice | Reason |
| --- | --- | --- |
| Language | TypeScript everywhere | One language for UI, core, server, CLI. Shared types for the sync protocol. |
| Repo | pnpm workspace monorepo | Shared `core` package. |
| UI | React + Vite | Largest ecosystem for components and charts. |
| Drag and drop | `@dnd-kit` (`core`, `sortable`) | Sortable lists: routines, days, slots, session exercises. |
| Styling | Tailwind CSS | Utility classes, no separate stylesheet architecture to maintain. |
| Routing | TanStack Router, file-based routes | Type-safe routes and search params. |
| Components | Base UI (`@base-ui/react`) | Headless, accessible primitives from the Radix authors, actively released since v1; Radix Primitives releases have slowed. Styling is our own. Its bundled docs (`node_modules/@base-ui/react/docs`) match the installed version. |
| React compilation | React Compiler (`babel-plugin-react-compiler` through `@rolldown/plugin-babel`) | Automatic memoization; no hand-written `useMemo`/`useCallback`. The native Rust port in `@vitejs/plugin-react` is still experimental. |
| Icons | `lucide-react` | Tree-shaken SVG icons. |
| Dates | `Temporal` (built in) | Calendar dates in a session's zone, week starts, and day counts in `core` without DST arithmetic or a date library. Shipped in Chrome 144, Firefox 139, and Node 26; the Android WebView follows Chrome. Safari gets it in 27.3; before that the page and the DB worker load `temporal-polyfill` (`lib/temporal.ts`). Browsers with `Temporal` never run it; the service worker still precaches it everywhere. |
| UI text | i18next + react-i18next | English and Finnish. The most used i18n library for React; typed keys, plurals, and interpolation variables checked by `tsc`. See [translations.md](translations.md). |
| Validation | Valibot | Small and fast at runtime and in type-checking. Used where stored or imported data may come from another app version, e.g. settings. |
| Worker RPC | Comlink | Calls into the DB worker and proxies change events back. |
| Lint/format | Biome | One fast tool for both. |
| Tests | Vitest; Storybook stories as browser tests; Playwright end-to-end | See [testing](#testing). |
| Charts | Apache ECharts (`echarts`, tree-shaken through `echarts/core`), loaded lazily by screens with a chart | Multi-series time charts with an overview slider for zoom, linked axes and crosshairs for stacked panels, tooltips, and the later chart types (scatter, calendar heatmap) built in. Chosen over uPlot on the owner's real history: uPlot is 25 kB gzipped against ECharts' 196 kB and never blocks page scrolling, but needed hand-written tooltips and touch zoom, and gives no visible sign that a chart zooms. See [charts](#charts). |
| Statistics | `simple-statistics` | Least-squares trend lines. |
| Local DB | Official SQLite WASM build (`@sqlite.org/sqlite-wasm`, pinned; verified on 3.54.1-build1) with the OPFS SAH-pool VFS, on both web and Android | One code path: Android runs the same build inside the Capacitor WebView. Real SQL for analytics, same engine as the FitNotes backup. Runs in a worker and doesn't need COOP/COEP headers. Verified in Chrome, Firefox, and the Android WebView; see [client runtime](#client-runtime). |
| Query layer | Kysely, with its stock SQLite dialect over a small `Driver` interface in `core`: sqlite-wasm in the browser, better-sqlite3 on Node (tests, CLI, server) | Typed SQL builder that still allows hand-written analytics SQL (CTEs, window functions). The same tool on client, server, and CLI. |
| Ids | `uuid` (v7 for new rows, v5 for deterministic ids) | Maintained, implements both versions. |
| Ordering | `fractional-indexing` | Position keys that sort as plain strings. |
| Property tests | fast-check | Shrinking finds minimal failing sequences; used by the sync fuzz test. |
| Reactive queries | TanStack Query + table-tag invalidation | See [client runtime](#reactive-queries). |
| Android shell | Capacitor | Reuses the web UI unchanged. |
| Android live updates | `@capawesome/capacitor-live-update` (pinned 8.10.0) | Downloads a zip of the web build from our own server and runs it from the same origin. See [live updates](#live-updates). |
| Server | Hono on Node (`hono`, `@hono/node-server`) | Small, typed, and portable across runtimes. In development Node runs the TypeScript sources by stripping types; the image runs a bundle. |
| Auth | Better Auth (pinned 1.7.29), Google sign-in (GitHub behind a flag) | TypeScript auth library with Hono and Kysely/SQLite support, a bearer-token plugin for the native app, and an API-key plugin for the CLI once it is built. See [accounts.md](accounts.md#login). |
| Hosting | Owner's VPS under Dokploy, behind a Cloudflare Tunnel | See [deployment.md](deployment.md). |
| Server storage | SQLite file on a Docker volume (better-sqlite3 via Kysely) | Same engine as the clients. No platform row limits. Kysely's migrator for the server's tables. |
| Server jobs | `croner` | In-process cron with overrun protection; the daily DB copy. |
| R2 uploads | `aws4fetch` | SigV4 signing over `fetch` for single PUTs, instead of the much larger AWS SDK. |
| Server bundle | esbuild | The image runs one bundled file; see [deployment.md](deployment.md#build-and-release). |
| Server backups | Litestream to Cloudflare R2 | Continuous replication with point-in-time restore, at a different provider than the VPS. |
| Object storage | Cloudflare R2 | Litestream replica and daily DB copies, in separate buckets. |
| CLI (not built yet) | Node/Bun script in the monorepo | Reuses `core` for the schema and sync client. |

## Repository layout

```
apps/
  web/        React app; also the Capacitor web asset source, with the
              Capacitor config and plugin dependencies, and the script
              that packs the build for live updates
  android/    Gradle project of the Android app: the Capacitor shell and
              the RestTimer plugin (Kotlin)
  server/     Hono server: the web build, /api/status, Android updates,
              auth, sync, quotas, DB copies to R2, the server CLI
  cli/        `wl` command (not built yet)
packages/
  core/       schema, migrations, domain logic (e1RM, records, next-day,
              idle end), queries, sync client
  exercises/  seed exercise catalog + muscle list, seeding routine,
              built-in routines
docs/
```

`packages/core/src`:

```
db/          Driver interface, better-sqlite3 and sqlite-wasm drivers
schema/      table types, SCHEMA_VERSION, synced column registry
migrations/  version steps, runner, row upgrade chain
store/       Store: write API, undo, change events, deterministic writes
sync/        HLC, ids, protocol types, client push/pull/apply, the sync run
             (syncOnce) and its HTTP transport, account binding, clock repair
sync/server/ server push/pull/snapshot, shared with apps/server
domain/      pure functions: e1RM, markers, prefill, next day, session end, units,
             calendar dates, history series and records, frequency stats,
             time series (smoothing, % change), chart series references
queries/     read queries for the UI, each tagged with the tables it reads
commands/    domain writes for the UI, each one write transaction
settings.ts  setting keys, defaults, and validation
snapshot/    snapshot file export and import (merge or replace)
import/      measurements from a CSV or TSV file: parse, suggest a mapping
             of columns to metrics, plan the rows against the stored ones
api.ts       runQuery / runCommand: the dispatch the DB worker exposes
testing.ts   in-memory store and server, migration fixture helpers
```

`apps/web/src`:

```
db/          DB worker, Comlink client, tab ownership, query and command hooks
components/  Base UI wrappers and shared UI, styled with Tailwind; chart/ is
             the chart API the screens use and its ECharts implementation
features/    screens by area: session, history, exercises, routines, settings
i18n/        the language preference and the English and Finnish messages
lib/         formatting, device-only view preferences (`localStorage`, not
             synced), the rest timer and its web and Android alarms,
             storage persistence, PWA install, the account and sign-in, the
             sync scheduler, and the Android-only parts: snapshot files, the
             APK update check, live updates, the token store
routes/      TanStack Router file routes; thin, they preload their screen's
             queries and render feature components
```

Entry points: `@workout-logger/core` (browser-safe), `/node` (better-sqlite3
driver), `/wasm` (sqlite-wasm driver), `/sync-server`, `/testing`, and
`/import`, which only the import screen's route loads, so its CSV parser
(`papaparse`) stays out of the app's first load. The import functions are
pure (file text and a mapping in, rows and counts out), for the CLI to reuse.

`apps/server/src`:

```
app.ts             routes: static files, /api/status, /api/auth, /api/me,
                   /api/native-auth, /api/sync/v1, /api/android
auth/              Better Auth setup, the session middleware, the Android sign-in
db/                database (pragmas) and migrations (own, then Better Auth's)
backup/            DB copies (VACUUM INTO, check, Brotli), R2, Litestream status
sync-routes.ts     /api/sync/v1 over the shared sync module
android-release.ts /api/android: the APK release from GitHub
android-bundle.ts  /api/android/bundle: the live-update bundle
jobs.ts            scheduled jobs with catch-up
status.ts          /api/status, the owner's backup view
config.ts          settings from the environment
startup.ts         open, pre-migration copy, migrate, a new epoch after a
                   restore, the daily copy job
main.ts, cli.ts    the server, and the `server` command (create-owner, new-epoch)
testing.ts         `openTestApp` for the server tests
```

## Data model (client)

Every table below is synced, so every row also carries:

- `id` (UUIDv7, or a deterministic UUIDv5)
- `hlc` (hybrid logical clock)
- `deleted` (soft-delete flag)

See [sync.md](sync.md). `position` columns are fractional index strings.
Timestamps (`*_at`) are INTEGER UTC epoch milliseconds. Flags (`deleted`,
`archived`) are INTEGER 0/1. The local-only tables `_outbox`, `_sync_state`,
and `_undo` are described in [sync.md](sync.md#client-side).

```
muscle            (id, name, group_name)               -- seeded, effectively static
exercise          (id, name, type, default_rest_s?, weight_increment_kg?, notes, archived, builtin_key?)
exercise_muscle   (id, exercise_id, muscle_id, factor)  -- factor 0..1

routine           (id, name, position, archived, description)
routine_day       (id, routine_id, name, position)
slot              (id, day_id, exercise_id, position, rest_s?, note?)
slot_alternative  (id, slot_id, exercise_id, position)

session           (id, routine_id?, day_id?, started_at, tz, ended_at?, end_reason?, notes)
                  -- tz: IANA zone at start; end_reason: manual | unknown (imported, no duration)
session_exercise  (id, session_id, slot_id?, exercise_id, position, notes)
set_log           (id, session_exercise_id, position, logged_at,
                   weight_kg?, reps?, duration_s?, distance_m?)

metric            (id, name, unit, builtin_key?, position, archived, sided)
measurement       (id, metric_id, measured_at, value, source, external_id?, note, side?)
                  -- side: left | right, or null
chart_view        (id, name, position, mode, series_json)
                  -- mode: stacked | scaled | overlay

setting           (id = key, value_json)
```

Notes:

- Weight is stored in kg as REAL. See [units and rounding](#units-and-rounding).
- The routine's active day is not stored. It is derived (see [features.md](features.md#starting-a-session)), so the derived state cannot get out of sync with the logs.
- **Session end.** `ended_at` is written only by a manual stop. Idle end is derived at query time, not stored:
  - effective end = `ended_at`, or else the last `set_log.logged_at` (or `started_at` without sets) if `now` minus that time exceeds the idle end time (`idle_threshold_s`), or else still running;
  - deriving it means nothing is written in the background and no device can overwrite another's edits with a computed value.
- **Logging into an idle-ended session.** Opening a session whose effective end has passed and logging a set asks "continue that session or start a new one?". Continuing writes nothing extra; the idle rule then simply measures from the new last set.
- **Calendar date** of a session is the local date of `started_at` in the session's `tz`. Weeks start on Monday (a setting).
- Editing a routine never rewrites past sessions. History queries go by `exercise_id`.
- The `set_log` columns are deliberately minimal. There are no set types (warm-up, superset, drop set), RPE, or per-set notes.
- e1RM, set records, PRs, and weighted sets are computed by queries, not stored. If they get slow, cache them in a local table that is not synced.
- Built-in exercises, muscles, and metrics use deterministic ids and HLCs, so every device seeds identical rows. Seeding never overwrites user edits ([sync.md](sync.md#deterministic-writes)).
- **Metric units.** `metric.unit` is free text. Values of a `kg` metric are stored in kg and shown in the weight unit; values of a `cm` metric are stored in cm and shown in the `length_unit` setting (cm or in, by default following the weight unit). Any other unit is shown as written. Conversion happens only in the UI (`metricDisplayUnit`, `fromMetricUnit`, `toMetricUnit`).
- **Left and right.** A `sided` metric holds both sides, and each measurement names its side. A measurement without a side stays valid on a sided metric (an older import, or a metric made sided later) and forms a series of its own. Making a metric unsided again rewrites nothing: the sides stay on its measurements and are ignored.
- **A measurement's day** is the local date of `measured_at` in the device's current zone. `measurement` has no `tz`: nothing is derived per day.
- **Chart views.** A `chart_view` row is one named, saved chart: its mode and, in `series_json`, an array of series references (`SeriesRef` in `core`: a metric with a side, or an exercise with a per-session history metric), each with its smoothing window in days. A row per view, so edits to different views on two devices both survive. A reference whose metric or exercise is missing or deleted is skipped on read and leaves the row at the next edit; an entry that doesn't parse is dropped the same way. At most 6 series, the size of the chart palette.
- Every exercise has at least one primary muscle (factor 1.0). The editor enforces this, because frequency stats count primary muscles.

## Units and rounding

The weight unit is a per-user display setting. Storage is always kg.

- **Input.** A value entered in lb is converted with the exact factor (1 lb = 0.45359237 kg) and stored unrounded. Converting it back for display gives the entered value again, e.g. 225 lb → 102.0582 kg → 225 lb.
- **Display.** Weights are converted to the display unit, rounded to 2 decimals, and trailing zeros are trimmed (`100`, `102.5`, `220.46`). e1RM and other derived values are rounded to 1 decimal.
- **Weight step.**
  - Defaults: the `weight_increment_kg` and `weight_increment_lb` settings (2.5 kg and 5 lb unless changed), by display unit. The value is overridable per exercise (`weight_increment_kg`), e.g. 1 kg for dumbbells.
  - The +/- buttons snap to the nearest multiple of the step first, then step. A converted 220.46 lb becomes 225 after +, not 225.46.
- **Prefill.** The prefilled weight is kept unrounded and shown in display units with at most 2 decimals, not snapped to the weight step. If the unit changed since the value was logged, it shows as e.g. 220.46 lb; the first +/- press snaps it.
- **Comparisons** for set records and PRs run on kg values with a small epsilon (1e-6). Unit conversion then cannot create false records.
- **Measurements.** A metric whose unit is `kg` or `cm` converts the same way, to the weight unit and to the length unit (`length_unit`: cm or in, by default following the weight unit), 1 in = 2.54 cm, shown with at most 2 decimals and changes with 1. Any other unit is shown as stored. An edited measurement writes its value only when the text changed, so opening and saving one doesn't round it.

## Client runtime

### Database worker and tabs

- SQLite runs in a dedicated module worker. All queries go through it. Writes are short transactions. Heavy analytics queries are indexed, and split if they would delay set logging noticeably (target: logging a set under 100 ms).
- The `Driver` is synchronous, so Kysely and the `Store` live in the worker too. The main thread can't pass callbacks or transactions across, so it calls named queries and commands from `core` (`QUERIES`, `COMMANDS`) through Comlink. Each command runs as one undoable write transaction and returns its undo transaction id; the undo snackbar undoes exactly that transaction, and only while it is still the latest.
- The main-thread bundle must not pull in Kysely: the workspace packages are marked `"sideEffects": false` so the query registry is tree-shaken out of it.
- The database file is `/workout-logger.sqlite3` in the pool. Like the pool directory, the name never changes. The pre-migration copy is `/pre-migration.sqlite3`; snapshot imports go through a temporary `/import.sqlite3`. The pool reserves capacity for all three and their journals.
- On open, the worker migrates, then seeds the built-in catalog (`seedCatalog`).
- Vite setup: exclude `@sqlite.org/sqlite-wasm` from `optimizeDeps`, and create the worker with `new Worker(new URL("./db.worker.ts", import.meta.url), { type: "module" })`. This works in dev and in the production build. The build also emits the library's unused `sqlite3-worker1` and `sqlite3-opfs-async-proxy` scripts (about 250 KB). Keep them out of the PWA precache.
- VFS init takes about 50-70 ms on desktop and on the phone, and up to 200 ms on the first run on the phone.

### VFS configuration

`installOpfsSAHPoolVfs` options:

- `preserveOnInitFailure: true`. This is required. The default is `false`, and then any init failure calls `removeVfs()`, which recursively deletes the pool directory and the database with it. With the option set, a failed init releases its handles and leaves the files alone. Verified with injected handle-acquisition failures in Chrome, Firefox, and the Android WebView.
- `directory` is set explicitly (`.opfs-sahpool`, the current default), so a changed library default can't move it. Changing it orphans the database, like a Capacitor origin change.
- Never `clearOnInit`.
- A failed init is cached for that JS context. Retry by starting a fresh worker, not with `forceReinitIfPreviouslyFailed`.

### Tab ownership

- The SAH-pool VFS holds a sync access handle on every pool file, so only one context can open the database. A second open fails with `NoModificationAllowedError`, in Safari with `InvalidStateError`.
- The tab holding the Web Lock `workout-logger-db` owns the database. Other tabs get the lock with `ifAvailable: true`, see that it's taken, and show "open in another tab" with a "use here" button. Proxying queries between tabs is not worth it.
- "Use here" requests the lock with `steal: true`. The old tab's lock request rejects with `AbortError`. It then terminates its worker, which releases the handles, and shows "open in another tab". The new tab opens the database with a fresh worker, retrying on failure. In Chrome and Firefox the first attempt succeeded, in about 50 ms.
- A frozen page runs no code, so it can't see that its lock was stolen, and its worker keeps the files. Android freezes a background Chrome tab, for example while the installed app is in front. Two measures:
  - On the Page Lifecycle `freeze` event, the owning tab terminates its worker and releases the lock. A waiting tab takes over by itself. On `resume`, the tab asks for the lock again and opens, or shows "open in another tab". A write in flight at that moment is lost and rolled back. A `resume` without a handled `freeze` is ignored: the tab still holds the lock, and asking again would leave it waiting for itself.
  - The Android app does neither. Its WebView is the only context, so there is nobody to hand the database to, and its `resume` events arrive without a `freeze`.
  - If the files are still held after a steal's ten retries, the new tab keeps the lock and shows "still open in another window". It retries every 2 s, when the page becomes visible, and on "try again". Keeping the lock means the old tab, once it runs again, terminates its worker and waits instead of taking the database back. This covers tabs frozen without the event, which is every suspended tab in Safari, and tabs running a version without the handler.
  - Headless Chromium doesn't freeze pages, so the e2e tests dispatch `freeze` and `resume` themselves, and stall a tab's main thread to stand in for a frozen tab.
- A worker terminated mid-transaction leaves a rollback journal, which SQLite recovers on the next open.

### Storage durability

- **Web:** call `navigator.storage.persist()` on first run and show the result next to the backup status. Without it, the browser may evict the database under storage pressure.
  - Chrome grants it based on engagement or PWA install, without a prompt. A fresh profile gets `false`.
  - Firefox shows a permission prompt, so the automatic request runs once in a browser tab and once more on the first launch as the installed app, never on every start.
  - Settings has an "Install app" button. The app catches `beforeinstallprompt` before the first render and shows the browser's install prompt from the button. Where the browser has no such event (Safari, Firefox), Settings tells the user to install from the browser's menu.
  - Installing asks for persistence again: on `appinstalled`, which fires for installs from the button and from the browser's own menu, and on the first launch as the installed app, in case Chrome hadn't counted the install yet when the tab asked.
- **Android:** the database lives in the app's private WebView storage. It survives reload, process kill, force stop, and an update installed over the top with a higher versionCode (tested on Android 16, WebView 157). Uninstalling deletes it.
  - `persist()` always returns `false` in the WebView: there is no grant path. Whether the WebView can evict storage under disk pressure is not documented. The on-device snapshots and server sync are the protection.
- **Android origin:** `server.androidScheme: "https"` and `server.hostname: "localhost"`, set explicitly in the Capacitor config, so the origin is `https://localhost`. These are Capacitor 8's defaults, and `https` gives a secure context, which OPFS and Web Locks require. They never change: changing them changes the WebView origin and orphans the database (an invariant in AGENTS.md). The application id `fi.eerolehtinen.lift` is equally permanent.

### Client migrations

- Run in the worker, before any other query, in one transaction.
- Before migrating, copy the database file inside OPFS, and keep the last copy. On Android, the snapshot file written after the last session is a second copy outside the WebView.
- Migrations of local tables and upgrades of incoming sync rows with an older `v` share the same functions. See [migrations.md](migrations.md).

### Reactive queries

- The `core` write API knows which tables each transaction touched, for local writes and for sync applies alike.
- After commit, it emits the table names.
- Each query in `QUERIES` lists the tables it reads. The worker maps changed tables to affected query names and posts those; the main thread invalidates TanStack Query queries keyed `["db", name, args]` by name. This is simple, and coarse enough to be correct.
- Queries use `networkMode: "always"` and never go stale on their own: the data is local, and only commits change it.
- Components read with `useDbQuery`, which suspends until a query first has data. A screen must not suspend when it opens: the router's state updates synchronously, so React can't keep the previous screen and shows the shell's empty Suspense fallback instead. Each route's `loader` therefore preloads every query its screen reads, with `context.preload` (`loaderDeps` for queries that depend on search params), and the router keeps the previous screen until the loader is done. Loaders also block when the router revisits a screen it has loaded before (`defaultStaleReloadMode: "blocking"`): the queries may have left the cache since, or the database may have been reopened with a new one. A query missing from a loader shows up as an empty frame; the `Screens/Navigation` story and `SwitchExercisesPc` check for one.

### Updates and version compatibility

- **PWA:** `vite-plugin-pwa` precaches the app shell, fonts, icons, and the SQLite WASM file, in prompt mode, so a new version waits until the app switches to it. The app does that without asking (`WebUpdate`), whenever the switch can't lose what is on screen. Logged sets are in the database either way; a reload would only lose what is on screen.
  - **Finding a version.** The browser checks for a new service worker on each page load. The app also checks when it comes back to the front (at most once a minute) and hourly while open, because a tab or an installed app can stay open for days.
  - **Waiting at start.** A version that had already finished installing when the app opened is applied right away, also during a session: nothing has been typed yet. So a reload, or reopening the app, after a version was found shows it. Only the tab that owns the database registers the service worker, so this never reloads another tab mid-workout.
  - **Found while open.** A version found later waits until no session is running and the page has been hidden for a second (another tab or app, or the screen off). The reload happens out of sight and never mid-workout. A reload also hides the page, but switching then would race the reload, which the old version already answered; the delay leaves it to the reloaded page, which finds the version waiting at start. During a session it waits until the session ends, manually or by idle end. Closing every tab of the app also switches.
- **Build identity:** every web build carries its commit SHA and build time (`import.meta.env.BUILD_COMMIT`, `BUILD_TIME`), shown in Settings → About on every platform. Docker passes the commit as `GIT_COMMIT`, the APK build has `GITHUB_SHA`, and a local build asks `git`. The commit is also the version of the [live-update](#live-updates) bundle.
- **Android, web build:** replaced by [live updates](#live-updates), without an APK and without a prompt. The app registers no service worker.
- **Android, shell (APK):** asks the server for the latest release on start and offers a newer one as a toast; Settings can check again. "Download" opens the APK in the phone's browser, and Android installs it over the app. Needed only for native changes. See [deployment.md](deployment.md#android-releases).
- **Server:** the Android app sends its version in `X-Client-Version` on `/api/sync/*` and `/api/me`. Below `MIN_CLIENT_VERSION` the server returns 426, and Settings shows "update the app". Local builds (`0.0.0`) pass. The web app sends no version: the server it talks to serves it, and a stale PWA switches to the new version as above. Sync additionally guards schema versions per change ([sync.md](sync.md#schema-evolution)).

### Live updates

The Android app downloads newer web builds from the server and runs them instead of the one in the APK. Almost all code is web code, and every APK is a manual install on each phone. Build, endpoints, and signing: [deployment.md](deployment.md#live-updates).

- **Same origin.** The plugin unpacks a bundle into the app's files directory and points Capacitor's local server at it (`Bridge.setServerBasePath`). The WebView still loads `https://localhost`, so the database, `localStorage`, and the secure-storage token are the same ones. Pointing the WebView at the live site with Capacitor's `server.url` was rejected: another origin starts with an empty database, there would be no copy for offline starts, and Capacitor documents it for development only.
- **Versions.** A web build's version is its commit (`BUILD_COMMIT`). A bundle also names the oldest shell it runs in (`minNative`). The app compares its shell's version (`versionName`) with that, so a build that calls a plugin the installed APK lacks is never run there; the APK prompt covers it.
- **Check.** At each start, after the running build is confirmed (below), and when the app returns to the front more than an hour after the last check, `lib/live-update.ts` asks the server for its bundle and decides (`planUpdate` in `lib/live-update-plan.ts`):
  - nothing, if the phone runs that commit, has it waiting, has rolled it back before, or has a shell below `minNative`;
  - otherwise download it in the background and set it as the next bundle.

  Commits are compared for equality, not order: the phone runs what the server serves, like a browser does, also after a server rollback. Local builds (`0.0.0`) are below every `minNative` and keep their own web build.
- **Switch.** As in the PWA, out of sight and never mid-workout (`LiveUpdateSwitch`): when a build waits, no session is running, and the app goes to the background, the app reloads the WebView into the new build (the plugin's `reload()`). The reload loads the app's root URL, so the app keeps the route in `sessionStorage` and the new build opens on the same screen; `sessionStorage` doesn't outlive the process, so a cold start still opens Today. During a session the build waits until the session ends. A cold start also switches, because Capacitor then reads the next bundle's path. Android can keep the app's process for days, so cold starts alone would leave an old build running that long. The "Update the app" screen shown for a database from a newer build offers the switch directly, because no database is open there.
- **Confirmation and rollback.** The shell gives a build 20 s of foreground time (`readyTimeout`) to call `ready()`. The app calls it when the database is open and the app shell has rendered (`markAppReady`), or when the database turns out to be from a newer build, which a rollback wouldn't cure. Without the call, the plugin switches back to the web build in the APK, reloads, and blocks the failed bundle: it is never downloaded again. That build may be far older than the bundle that ran before the failed one, which is still on the phone, so the app stages it again for the next start (`planAfterReady`). A migration runs inside the 20 s; if the rollback interrupts one, its transaction rolls back like after any killed worker.
- **A rolled-back build and the database.** A bundle that migrated the database and then failed leaves a database that older builds refuse to open (`SchemaTooNewError`, "Update the app"). The data is untouched, and the next good build opens it. That screen confirms the build, so the update check runs there too. The check also runs 30 s after a start that never got confirmed, so that a fix still arrives when the APK's own build can't open the database.
- **Storage.** At most two bundles stay on the phone: the running one and the one waiting. Installing an APK makes Capacitor start from the APK's web build again.
- **Integrity.** The plugin verifies the zip's RSA-SHA256 signature against a public key in the Capacitor config before unpacking. The app validates the version string, because it becomes a directory name.

**Plugin choice.** Checked against the 8.10.0 Android source and the docs:

- `@capawesome/capacitor-live-update`, chosen:
  - MIT, supports Capacitor 8, actively released.
  - `downloadBundle` takes any URL. Only `sync`, `fetchLatestBundle`, and `fetchChannels` talk to Capawesome Cloud, and they fail without an `appId`, which we don't set. The automatic update strategy is off by default.
  - Signature verification with a key we hold.
  - Uses Capacitor's own server-path mechanism, so there is no second web server and no origin change, and Capacitor's reset on a new APK applies.
  - Sends an `X-Capawesome-Device-Id` header (a random id it generates) with the download, to our server only.
- `@capgo/capacitor-updater` in manual mode, rejected:
  - MPL-2.0.
  - Built around Capgo's service: the update, statistics, and channel URLs default to Capgo's servers and each has to be turned off or redirected.
  - Its manual-update guide leaves checksum and signature checks of a self-hosted bundle to the app.

## Navigation and back

Back (the browser's, and Android's button and gesture, which Capacitor maps
to the WebView's history) walks the history the app builds, so the app keeps
that history short and free of loops:

- **Tabs** (`switchTab` in `lib/navigation.ts`) leave Today, then the tab: back from a tab goes to Today, back from Today leaves the app. Switching goes back through the history to the entry after Today and replaces it with the tab.
- **Views of a tab.** The History tab has two views, Training (`/history`) and Body (`/history/body`), with a switch at the top of both (`HistoryViewSwitch`). Switching replaces the entry, so back still leaves the tab in one step. The tab opens at the view the device showed last, a device preference: the tab's click passes that path to `switchTab`. A URL opened directly is not redirected. Both paths highlight the History tab.
- **Back arrows** (`goBack`) go back through the history when the screen was opened from the arrow's target, so the target keeps its filters and scroll position. Otherwise they replace the screen with the target, never push it. Returning after a save or a delete works the same way.
- **Dialogs** (`Sheet`, `FullScreen`, `Confirm`, through `useCloseOnBack`) push an entry for the same URL while open, so back closes the dialog instead of leaving the screen. Closing a dialog any other way goes back over its entry.
- **Screens that stand in for another** replace it instead of pushing: a new session replaces the start screen, a substituted exercise the one it replaced.

Each history entry records the path it was pushed from (`from` in the
history state, `lib/history-stack.ts`); a back arrow compares it with its
target. A browser `back` or `go` lands later, on `popstate`, so pushes and
replaces wait for it, e.g. a picker that closes and then opens the logging
screen. Leaving a screen while one of its dialogs has an entry replaces that
entry.

## Charts

- **API.** Screens use `TimeChart`, `BarChart`, and `MultiTimeChart` from `components/chart`, whose props don't mention ECharts. `MultiTimeChart` draws series of different units in three modes: a grid per series with a fixed left edge, linked axis pointers, and one zoom over all x axes (`stacked`); one grid with each series fitted to its own min–max in view and each range stated under the chart (`scaled`); or one grid of % change rebased to the range in view (`overlay`). The library is loaded with a dynamic import when a chart first renders, so the logging screens never download it; the PWA precaches it in the background.
- **Height.** Every non-fullscreen chart has a drag handle on its bottom edge (and keyboard arrows / double-click to reset) so its height can be adjusted. Heights are remembered per screen on the device (`localStorage`, not synced); stacked charts remember the height per panel so adding or removing a series scales cleanly. Without a saved height, wide screens start taller than phones.
- **Theme.** Canvas can't read CSS variables, so `useChartTheme` resolves the color tokens to `rgb()` values. The cache is keyed by the theme (the forced `data-theme` and the system scheme), so a chart that mounts after a theme change, with none mounted to hear it, still gets the right colors.
- **Colors.** Series are colored from `seriesColor(n)`: the routine day palette (`day-1`..`day-6`), distinct hues that are none of the marker colors. A lone series' trend line is a neutral dashed line, so it reads apart from the data; with several series, each trend takes its series' color, and a legend names them.
- **Page scrolling.** Every screen body scrolls vertically, and a chart must not swallow that. The chart has `touch-action: pan-y`; the inside zoom has `preventDefaultMouseMove: false`; plain wheel events are stopped before ECharts sees them, so the wheel scrolls the page and ctrl+wheel (a trackpad pinch) zooms. ECharts' own pinch zooms a fixed step per touch event, so a small handler (`pinch.ts`) zooms by the fingers' distance instead. A swipe that starts on the slider strip still moves the slider. On touch screens the slider is 32 px tall with round handles as tall as it, since the default handles are a few pixels wide; with a mouse it stays 22 px.
- **Tooltips.** Touch events outside the zoom slider are intercepted before zrender sees them (`touch-tooltip.ts`), because zrender maps `touchstart` and `touchmove` straight to `mousemove`, which would flash tooltips during vertical page scrolling. A tap opens the tooltip on lift, a clearly horizontal drag on a plot scrubs across points and keeps the tooltip on lift, and vertical drags, pinches, or page scrolls hide any open tooltip without opening one. Narrow viewports and touch screens use compact typography and cap tooltip width inside the chart box, truncating long series labels or notes while keeping values intact.
- **Zoom.** Time charts start at the full range. Mouse: ctrl+wheel, drag, or the slider; touch: pinch or the slider. "Show all" and a double click go back to the full range.
- **Shown range.** The time axis labels only month or year starts, so a window of a few months shows no year, and no label marks where the window starts or ends. A 20 px row above every time chart states the days in view, e.g. "Apr 27 – Nov 17, 2025", and holds "Show all" when zoomed, so the button doesn't cover the plot. A line chart's range is its window, which before a zoom runs from the first point to the last; a weekly bar chart's runs from the first shown week's start to the last one's end.
- **Trend lines.** A series can ask for a least-squares line (`simple-statistics`) fitted to its points in view. It is refitted on every zoom, and its rate is shown below the chart, e.g. "+0.4 kg per month".

## Testing

| Layer | Runs | Covers |
| --- | --- | --- |
| Unit (Vitest, Node) | `pnpm test` | Everything in `core`: domain functions, queries, commands, migrations, snapshots, and the sync fuzz test. The server's routes, auth, and backups on an in-memory database. The exercise catalog. The live-update bundle script. Pure web helpers. |
| Stories (Storybook + `@storybook/addon-vitest`, Chromium) | `pnpm test`, `pnpm storybook` to browse | Every screen at phone and PC widths, light and dark, with interaction checks in `play` functions and axe accessibility checks that fail the test. |
| End-to-end (Playwright, Chromium and WebKit) | `pnpm e2e` | What only the real app shell shows: OPFS persistence across reloads, tab ownership through the Web Lock, the DB worker, offline use and updates through the service worker, and two devices syncing through the server. Runs against the production build, served by `apps/server` with its production caching headers. The sync test creates its user and session straight in the server's database and sends the token as a bearer header, so it needs no GitHub. |

The e2e tests run in two projects: `phone` (Chromium as a Pixel 7) and
`iphone` (WebKit as an iPhone 15), the closest thing to Safari that runs
without an iPhone. Two limits of Playwright's WebKit shape the setup:

- Its ordinary contexts are private browsing, where OPFS fails. The tests
  import `test` from `e2e/test.ts`, which gives WebKit a persistent profile
  per context.
- Its Windows build has no OPFS sync access handles, so the `iphone` project
  exists only on Linux and macOS. On Windows, `apps/web/e2e/in-docker.sh`
  runs the tests in Playwright's Linux image; the command is in the script.

Screen stories don't mock data. They render the real router at a URL over
`openMemoryDb()`: the real `core` store on an in-memory SQLite in the page,
seeded with the catalog and filled by fixtures (`apps/web/src/stories/fixtures.ts`)
through the real commands at past timestamps. Story data therefore can't
drift from what the queries return. `Date` and `Temporal.Now` are faked
(`@sinonjs/fake-timers`, `apps/web/src/stories/clock.ts`): each story starts
at the same midday instant, `STORY_NOW`, and the clock ticks from there, so
screens don't depend on when the tests run.

The phone viewport is 390 px wide. Rows that must fit side by side, such as
the logging footer's actions, also get a story at the `phoneNarrow` viewport
(320 px, the WCAG reflow width) in Finnish, whose labels are the longest.

Storybook keeps the PWA plugin's virtual modules but drops its service worker
build. Telemetry is disabled.

## Sync

Each user's devices push and pull that user's rows through the server. Row-level last-writer-wins by HLC. Full design: [sync.md](sync.md).

## Deployment

A single Node container on the owner's VPS, managed by Dokploy, at <https://lift.eerolehtinen.fi>. It serves the API and the web app. Images are built in CI and deployed on every push to `main`. Full design and recovery procedures: [deployment.md](deployment.md).

## Accounts

An owner role without limits; open sign-up up to an account cap, and per-user quotas. Full design: [accounts.md](accounts.md).

## Backups

Layered:

- a Litestream replica
- daily full-DB copies in R2
- on-device snapshot files

Full design: [backups.md](backups.md).

## Android

The native app exists for the rest timer and health data. The web cannot reliably alert while the page is backgrounded or the screen is locked, and it has no access to Health Connect.

### App shell

`apps/android` is a Capacitor 8 shell around the web build. It is the same build as the PWA: the app checks `Capacitor.isNativePlatform()` at runtime where the two differ (the rest alarm, snapshot files, updates, no service worker, no install or storage-persistence rows in Settings). The APK carries a copy of the web build, which [live updates](#live-updates) replace.

- **Capacitor lives in `apps/web`:** `capacitor.config.ts` and the plugin packages are there, because the CLI finds native plugins through the dependencies of the package that holds the config. `android.path` points at `../android`.
- **`pnpm android:sync`** builds the web app and runs `cap sync`: it copies `dist` into the Gradle project and writes the plugin wiring (`capacitor.settings.gradle`, `app/capacitor.build.gradle`). Those files hold pnpm store paths with version numbers, so they are generated, not committed, and Gradle needs a sync first.
- **Plugins:** `@capacitor/app` (the installed version, deep links), `@capacitor/browser` (the sign-in in a Custom Tab), `@aparajita/capacitor-secure-storage` (the session token in Keystore-backed storage), `@capacitor/filesystem` (snapshot files), `@capacitor-community/keep-awake`, `@capawesome/capacitor-live-update` ([live updates](#live-updates)), and the app's own `RestTimer`.
- **Deep link:** `MainActivity` handles `<application id>://auth`, where the sign-in returns ([accounts.md](accounts.md#login)). The scheme is the application id, so the debug build has its own.
- **Versions:** `minSdk` 30 (Android 11), where writing to the shared Documents folder needs no storage permission; target and compile SDK 36. `versionName` is the release tag and `versionCode` is `major * 1 000 000 + minor * 1 000 + patch`.
- **Build types:** debug builds have the id `fi.eerolehtinen.lift.debug` and the name "Workouts (debug)", so they install next to the release app with their own database. Release builds are signed in CI ([deployment.md](deployment.md#android-releases)); without the keystore they come out unsigned. A release build never falls back to the debug key: replacing an install signed with another key needs an uninstall, which deletes the database.
- **No backups:** `allowBackup="false"`, `fullBackupContent="false"`, and data extraction rules that exclude everything from cloud backup and device-to-device transfer (Android 12+ ignores `allowBackup` for transfers). A restored database would carry another install's device id and sync state ([sync.md](sync.md#client-side)).
- **Orientation:** the main activity requests portrait on phones. Android 16 ignores this restriction on large screens.
- **Insets:** the app draws edge to edge (required when targeting API 36). Capacitor's default inset handling makes the WebView honor `viewport-fit=cover`, so the `env(safe-area-inset-*)` paddings the PWA already uses apply. Popups placed by Base UI (popovers, menus, selects, tooltips) keep inside the viewport, which includes the system bars, so their positioners take `usePopupCollisionPadding()` (`lib/safe-area.ts`) to keep clear of them.
- **System bars:** their icons follow the system theme, so a theme forced in Settings also sets them through Capacitor's built-in `SystemBars` plugin.
- **Icon:** an adaptive icon from vector drawables, with a monochrome layer for themed icons.

### Rest timer

A custom Capacitor plugin in Kotlin, `RestTimer`, registered in `MainActivity` before `super.onCreate`. It works like FitNotes: a foreground service stays alive for the whole rest and counts down itself. There is no alarm and no exact-alarm permission.

In the UI, the rest timer (`lib/rest-timer.ts`) owns what is shown and delegates the alert to a `RestAlarm`: the in-page one on the web, the plugin on Android. The service decides when a rest ends and whether it has; the page adds what only it knows (the full length, the exercise).

- **API:** `start({ endsAt, volume? })` starts a rest or moves the running one, `cancel()` stops the countdown or dismisses a finished rest, and `getState()` returns the rest as the service knows it. `preview({ volume })` plays the alert for the volume setting; `notificationPermission()` and `requestNotificationPermission()` check and ask for the notification permission. Events back to JS: `finished`, and `adjusted` and `cancelled` for the notification's buttons. The rest (`endsAt`, `finished`) is persisted in `SharedPreferences`. The page calls `getState()` on start and whenever it becomes visible, so it shows the right countdown, or a finished rest, after a cold start or after the notification's buttons were used while the WebView was gone.
- **Start:** `start` runs when a set is logged, with the app visible. It starts `RestTimerService` with `startForegroundService` (`foregroundServiceType="mediaPlayback"`; permissions `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `WAKE_LOCK`). Android only allows this while the app is visible. Otherwise it throws `ForegroundServiceStartNotAllowedException`, which the plugin catches; `start` then rejects, and the UI clears the rest and says that the timer didn't start, instead of the app crashing.
- **Countdown:** the service acquires a non-reference-counted `PARTIAL_WAKE_LOCK` with a timeout of the remaining time plus 30 s, and posts the end on a main-thread `Handler`. The wake lock keeps the CPU running in Doze, so the handler fires on time. A changed end time re-arms the handler, extends the wake lock, and re-posts the notification.
- **Countdown notification** (the foreground-service notification):
  - channel with default importance, sound and vibration disabled;
  - ongoing, `CATEGORY_STOPWATCH`, `VISIBILITY_PUBLIC`, a title and no text, `BigTextStyle`;
  - `setUsesChronometer(true)`, `setChronometerCountDown(true)`, `setWhen(endsAt)`, so the system draws the live countdown without reposting;
  - actions "+15 s" and "Skip", delivered to the service through `PendingIntent.getService`;
  - `setRequestPromotedOngoing(true)` (AndroidX `NotificationCompat`, core 1.17.0+) and the `POST_PROMOTED_NOTIFICATIONS` permission. This asks for an Android 16 QPR1 (API 36.1) Live Update, a status-bar chip with the countdown. It needs `BigTextStyle` or another allowed style, a title, ongoing, and no colorization. Not verified on a device yet; the test phone runs API 36.0, where `canPostPromotedNotifications()` is false.
- **End of rest:** the service
  - requests `AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK` and plays two beeps (0.75 s, a bundled file generated by `apps/android/tools/rest-beep.mjs`, which also writes the web's copy, held at full level and saturated so they are loud at the media volume) through `MediaPlayer` with `USAGE_ASSISTANCE_NAVIGATION_GUIDANCE` / `CONTENT_TYPE_SONIFICATION`. That usage routes like media: to headphones only when they are connected, otherwise the speaker, at the media volume, which the ringer mode doesn't affect. The system ducks other apps' music by a fixed −14 dB while the focus is held. The `rest_alert_volume` setting scales the player's volume down from the media volume (`start` passes it, and the plugin remembers it);
  - vibrates with `VibrationAttributes.USAGE_ALARM` (API 33+; `AudioAttributes` with `USAGE_ALARM` below), so it vibrates in silent mode;
  - posts a "rest over" notification on a default-importance channel with sound and vibration disabled. Default importance keeps it out of the heads-up banner, which would cover the top of the app;
  - after playback, abandons focus, removes the countdown notification, releases the wake lock, and stops itself.

  Audio focus works because the service is in the foreground. On Android 15+, apps targeting API 35+ get focus only as the top app or with a foreground service; without focus, music isn't ducked.
- **Notifications permission:** without `POST_NOTIFICATIONS` the countdown and the alert still run, but no notification is shown. The app asks before the first rest, and only while Android would still show its dialog: after a refusal it doesn't ask again.
- **Known gap:** if the process dies during a rest (force stop, crash, an OEM killer), that alert is lost. This is accepted: missing an alert in rare cases isn't harmful, and a foreground service with a wake lock survived swipe-away and deep Doze in testing. On the next app start, `getState()` reports a rest whose `endsAt` has passed as finished, and restarts the service for one that is still counting.
- **Web:** the alarm is in-page only: `setTimeout`, then Web Audio plays the same sound as Android (`lib/rest-beep.wav`, precached by the service worker) with the volume as its gain, plus `navigator.vibrate`. It works while the page is visible. The audio context is unlocked by the tap that logs the set. The end time is kept in `localStorage`, so a reload still shows the countdown, or a finished rest. A finished rest clears itself one minute after it ended.

#### Alternatives tested and rejected

- **`AlarmManager.setAlarmClock`, firing an alert service.** Exact in every case, including after swipe-away (cold start, ~300 ms). Rejected because it needs `USE_EXACT_ALARM` and replaces the user's wake-up alarm as the system's next alarm clock while a rest runs. Revoking `SCHEDULE_EXACT_ALARM` kills the app and deletes pending alarms.
- **`setExactAndAllowWhileIdle`.** Not exact on OxygenOS: alarm batching delivered one 27 s early and another 8 s late.
- **Inexact alarms** (`setAndAllowWhileIdle`): about 3 minutes late on a locked phone.
- **Playing the alert from a `BroadcastReceiver`.** The audio focus request fails on Android 15+, so music isn't ducked.
- **`USAGE_ALARM` for the sound.** It plays at the alarm volume, independent of the media volume, but with headphones connected Android routes it to the speaker and the headphones. For an output with two devices, the audio policy mutes every strategy that uses only one of them (`checkDeviceMuteStrategies`), so music in the headphones goes silent instead of ducking, and the beep is heard around the phone.
- **The stock local-notifications plugin.** It falls back to inexact alarms and can't show a countdown.

#### Device test results

From the phase 1 spike; the app runs the same service and alert code. On the owner's OnePlus 12R (CPH2581), Android 16 (API 36.0), OxygenOS 16.0.10.601, app targeting API 36. Checked through `dumpsys` (audio player state, focus, ducking, vibration, wake locks), not by ear. Latency is the time from the scheduled end of the rest to the alert.

| Case | Countdown service |
| --- | --- |
| Screen locked | Pass, 30 ms. |
| Forced deep Doze, 2 min | Pass, 51 ms. Wake lock held throughout. |
| App swiped away from recents | Pass, 31 ms. The task is removed; the process stays alive with its foreground service. |
| Process killed mid-rest | No alert (the accepted gap). |
| Started while the phone was locked | Refused by Android (`ForegroundServiceStartNotAllowedException`). |

The alert itself, started by an alarm, with the sound on `USAGE_ALARM` (since replaced by navigation guidance):

| Case | Result |
| --- | --- |
| Alert slider on vibrate or silent | Pass. Sound plays unmuted on the speaker; vibration plays in full. |
| DND (priority mode, alarms allowed) | Pass. |
| Music playing (YouTube Music on the speaker) | Pass from a foreground service: music ducks to 20% for the alert and resumes. The duck depends only on the focus request. |
| Music playing in headphones | Fail, reported by a user: music cut out instead of ducking. Led to the navigation-guidance usage. |

Not tested with the navigation-guidance usage: any of the cases above, the alert slider on silent, DND with media blocked, Bluetooth earbuds connected with no music playing (an idle A2DP link may clip the start of the beep; if so, add leading silence in `rest-beep.mjs`). Not tested at all: battery saver, the "+15 s" and "Skip" notification actions, the Live Update chip.

### Health Connect

The Android app imports body weight, body fat, and lean body mass records that other apps (a scale's app) wrote to Health Connect, into the built-in metrics `body_weight`, `body_fat`, and `lean_body_mass`. It only reads. Health Connect has no circumference types.

- **Plugin.** `HealthConnectPlugin.kt`, an own plugin on `androidx.health.connect:connect-client`, wrapped by `lib/health-connect-native.ts`: `availability`, `access`, `requestAccess`, `readRecords` (1000 a page), `changesToken`, `changes`. A record crosses as id, type, time, value in the storage unit, the writing app's package, and its last-modified time. The free Capacitor health plugins expose neither the last-modified time nor deletions. The plugin logs counts, never values.
- **Permissions.** One read permission per type, each refusable, and `READ_HEALTH_DATA_HISTORY`. Without history access Health Connect returns only the 30 days before the first grant, with no error, so the settings sheet checks the permission, says so, and offers the grant again. Android stops showing the permission screen after two refusals; the sheet then points to Health Connect's settings. A sideloaded APK gets the permissions like a Play one.
- **Manifest.** The permissions, the `<queries>` entry for Android 13, and the rationale intent filter with its Android 14 `activity-alias`, which Health Connect requires before it shows the permission screen. Both start `MainActivity`; the plugin tells the web code, which opens `/privacy`.
- **The run** (`lib/health-connect.ts`) happens on app start, on resume, and from the settings sheet, never in the background. It reads the types that are turned on in the synced `health_connect` setting and allowed on this phone, and hands the records to `importHealthRecords` in `core`, which writes them as `measurement` rows with `source = 'health_connect'` ([sync.md](sync.md#health-connect-rows)).
- **Incremental.** Start and resume read the Changes API from a token per type, kept in `localStorage` with the last import's time and counts, the writing apps seen, and which record made which row. All of it is stored only after the records are in the database. A missing or expired token (30 days) means a full read, which changes nothing that is already there. Turning a type or a source on or off, on this phone or another, and "Import now" read in full; the changes since the token are read first and their token kept, since a deletion is only ever there. A deletion made in the source while a token expired is missed, and the row stays until the user deletes it. A source turned off and on again on another phone while this one was offline leaves the rows only this phone can read removed until "Import now". Discarding the device's data for another account waits for a running import and forgets all of this, so the next import reads everything.
- **Logging.** `loggingBehavior` is `none` in the Capacitor config: a debug build would otherwise log every plugin result, the records included, to logcat.
- **Sources.** Several apps can write the same weigh-in. The sheet lists the writing apps by package with their record counts and a switch each; the apps turned off are in the synced setting, so every phone of the account skips them.
- **Older history.** Health Connect only has what the source app wrote since it was connected. Earlier values come from the source's own export through the file import.
- **Settings → Measurements → Health Connect** exists only in the Android app. Each phone needs its own permissions; the types and sources are shared.

Checked on a phone (Android 16, debug APK, one writing app): the first import, a second import writing nothing, a source turned off and on, the incremental read on resume, and the rationale intent on a warm and a cold start. Not checked: a new weigh-in, an edit, and a delete arriving from the source app, a refused history grant on the built sheet (the spike saw the 30-day read), two writing apps, and the rationale link tapped inside Health Connect.

### Other

- **Keep screen on:** the `keep_screen_awake` setting keeps the screen on while a session is running, through `@capacitor-community/keep-awake`: `FLAG_KEEP_SCREEN_ON` on Android, the Screen Wake Lock API in browsers that have it. The setting is hidden elsewhere.
- **Snapshot files:** after each session ends, the app writes a snapshot to `Documents/WorkoutLogger/` and keeps the newest 10 ([backups.md](backups.md#layers)). Settings → Export snapshot writes to the same folder, because a WebView can't download a file.
- **Distribution:** an APK built in CI and attached to GitHub releases, sideloaded. No Play Store. Other users install the same APK, which the server hands out ([deployment.md](deployment.md#android-releases)). Web changes reach installed apps as [live updates](#live-updates).

## iPhone

There is no iOS app. On an iPhone the product is the web app in Safari,
installed to the Home Screen (Share, then Add to Home Screen). Its colors
need the CSS `light-dark()` function, which Safari has from 17.5; no test
runs a Safari that old, so other requirements may be newer.

Nothing here is checked on an iPhone. The e2e tests' `iphone` project
([testing](#testing)) runs Playwright's current WebKit on Linux, and covers
only what the first item lists.

- **Passes in WebKit:** opening the database and keeping it across reloads, taking it over between tabs, offline use and updates through the service worker, sync, logging, running on the `Temporal` polyfill, and the rest alert after a simulated audio interruption (the test suspends the audio context itself).
- **Handled differences:**
  - No `Temporal` before Safari 27.3: the polyfill.
  - A database file held by another tab fails with `InvalidStateError` ([tab ownership](#tab-ownership)).
  - No `freeze` event: a suspended tab keeps the database until it runs again, and a tab that takes over waits for it.
  - iOS stops a page's audio while it is in the background and leaves it stopped. A rest that ends while the page is hidden and its audio stopped stays armed until the page returns, and the alert then tries to resume the audio context before it plays. Whether iOS lets it resume without a tap is not known.
- **Limits:**
  - The rest alert only works while the app is on screen: iOS suspends a page in the background. A rest that ended less than a minute before the app returns is shown as over, with the sound if the audio resumes; an older one is just cleared.
  - No vibration: Safari has no `navigator.vibrate`.
  - The on-screen keyboard pans the page instead of resizing it, so the header scrolls away while typing.
  - The Home Screen app and Safari's tabs each have their own storage, so a log started in a tab reaches the installed app only through sync.
  - Private browsing has no OPFS, so the database doesn't open there.
- **Not checked, needs an iPhone:** whether the alert sound plays at all (the silent switch, music from another app), storage eviction and `persist()`, the Google sign-in redirect inside the Home Screen app, the snapshot download there, and the status bar and safe-area appearance.

## CLI

Not built yet ([future work](implementation-plan.md#future-work)).

`wl` logs in with a personal API key and keeps a local SQLite mirror by using
the same pull protocol as the app. It can also read a snapshot file instead.

```
wl login                                  # store API key
wl pull                                   # sync mirror from server
wl sessions --since 2026-01-01 --json
wl exercise "Barbell Row" --history --json
wl measurements --metric "Body weight" --json
wl export --format json|csv|sqlite
wl sql "select ..."                       # raw read-only SQL on the mirror
wl backup <dir>                           # snapshot file, see backups.md
wl restore <file>                         # replace the account's data with a snapshot, needs write-scoped key
```

The JSON output uses denormalized, readable names, so AI tools can consume it
directly.

## Exercise catalog seed

`packages/exercises` holds a hand-curated catalog of 112 common gym exercises,
drawn from [free-exercise-db](https://github.com/yuhonas/free-exercise-db)
(public domain, the Unlicense). Entries record the source id they were curated
from, where the dataset has one.

- Muscle targets are set by hand, as factors 1.0 (primary) and 0.5 (secondary). The source data's targets are too coarse ("shoulders" instead of front, side, and rear delts) and sometimes wrong.
- The muscle list has 19 muscles in 6 groups: Chest, Back, Shoulders, Arms, Legs, Core.
- Names are what people call the exercise in a gym: `Barbell Curl`, `Lat Pulldown`, `Leg Press`, `Back Squat`. Equipment (Barbell, Dumbbell, EZ Bar, Cable, Machine, Smith) comes first, and only when the catalog has the same movement with other equipment (`Barbell Bench Press`, `Dumbbell Bench Press`, `Smith Bench Press`) or when the name is unclear without it (`Cable Pull-Through`). Search matches words in any order, so variants are found together without a movement-first name. English, Title Case, singular, hyphenated compounds.
- Keys (`barbell_bench_press`) are permanent: ids derive from them, and the owner's FitNotes mapping refers to them. Renaming an exercise doesn't change its key.
- Built-in metrics (`METRICS`): body weight, body fat, lean body mass, and circumferences (neck, shoulders, chest, waist, hips, and the sided upper arm, forearm, thigh, and calf). New ones are appended, since list positions follow the order.
- `seedCatalog(store)` writes everything as deterministic rows ([sync.md](sync.md#deterministic-writes)) and is safe to run on every start.
- Built-in routines (`ROUTINES`) are catalog data, not seeded rows. Adding one runs `createRoutineWithDays`, which writes a new routine with UUIDv7 ids, so the user owns it and catalog changes never touch it.
