# Insights plugin: one tab for everything the agent and the engine can see

Date: 2026-12-02. Status: design, approved in conversation, not yet planned.

## Intent

conciv collects a lot of data and shows almost none of it. The engine stores every evlog event, every run with its
token usage and cost, every transcript with its tool calls; plugins hold server-function traces, test runs and the
page's recording; nothing draws any of it, and the browser data an agent needs most (network, web vitals) is not
captured at all. Insights is a new plugin with its own tab that shows all of it, and from every mark, block, row or
line lets the user open its details and **Go to** the exact spot in the chat that caused it.

It serves two readers with the same screens: the developer watching conciv itself (runs, cost, engine spans and
errors), and a conciv user seeing their app through the agent's eyes (requests, vitals, server functions, tests).

## Goals

- One tab, landing on an Overview, with a closeable sidebar listing the sections.
- Fill the capture gaps: page network, web vitals, engine spans stored locally.
- Every item in the tab is clickable: it opens a details drawer with all its fields and a **Go to** that opens the
  session at that message or tool call.
- Plugins show up in the tab by logging events; a plugin that is not loaded shows nothing.
- A persisted log level setting, and a notice in the tab when logging is off.

## Non-goals

- No request or response bodies or headers (no patching `fetch`/`XHR` in the user's page).
- No screens built for one plugin (no route tree, no rrweb replay inside Insights). A plugin that needs its own
  screen keeps it in its own tab (test-runner already has one).
- No separate span table, no `runs.list`. The only core contract changes are the redesigned `logs.query` and the new
  `logs.attributes` (see The query API).
- No design-plugin or iOS sections now: neither has an rpc or logs events yet.

## Anti-goals

- A second scroll writer in the chat. Go to lands through the virtualizer, the chat's one scroll owner, or it is
  wrong even if it scrolls.
- A hand-rolled overlay, chart or layout next to a library that does it (Ark Drawer, TanStack Charts,
  d3-flame-graph).
- Insights importing another plugin's code or contract.
- Capture that changes the user's page behaviour.

## Constraints

- AGENTS.md holds: no module state, no comments, functions not classes, no code for tests, UnoCSS tokens only,
  route-scoped router APIs, `validateSearch` never throws, a plugin's code only in its own package.
- Plugins never import `@conciv/backend-app-api`; the engine's tables are reached only through the rpc.
- The log level defaults to `off` (`observability.ts`, `options.level ?? 'off'`), and `logs.query` returns nothing
  when both engine and widget are off. Everything Insights shows from the log store depends on logging being on.
- Pre-release: internal APIs may change; no back-compat shims.

## What exists today (read from the code)

Stored in the engine's SQLite:

- `log_events` (`backend-defaults/src/db/schema.ts`): every evlog wide event from the engine and the widget, with
  timestamp, level, service, method, path, status, `durationMs`, requestId, source, sessionId, error and the rest as
  `data` JSON. Read with `logs.query` (since, until, level, source, text, sessionId, limit) and `logs.tail`; level
  with `logs.level` / `logs.setLevel` (in memory, a `SubscriptionRef`, reset to the config value at restart). The
  widget sends its own events in batches through `logs.write` (`client/src/log/widget-log.ts`). Retention 7 days.
- `chat_runs`, `chat_messages`, the durable `event` table, `permission`, `job`, `tab`.
- Per-session usage (input, output, cache and reasoning tokens, `totalCostUsd`, turns, context window) is already on
  `sessions.list` (`ChatSessionMetaSchema.usage`).

Spans:

- Engine code makes spans through Effect (`withSpan`, `Effect.fn`) and through OpenTelemetry (`inSpan`,
  `streamInSpan` in `backend-defaults/src/ai/spans.ts`, and TanStack AI's otel middleware).
- `Otlp.tracingLayer` installs the OpenTelemetry tracer only when an OTLP endpoint is configured, exporting to
  `/v1/traces`. Without an endpoint there is no OpenTelemetry tracer: `inSpan` runs the work bare, and Effect's
  native tracer makes spans nobody reads. Log lines do carry `spans: {name: elapsedMs}` of the spans they ran in
  (`host-sink.ts`), which is not a trace.
- Span attributes today: `conciv.session.id` on hydrate, compact, codeRunner and transcript spans;
  `conciv.tool.call.id` only on `CodeMode.execute`.

Page (user's app), read on demand by the page plugin, not stored: console, route, DOM, snapshot, screenshot, React
tree and inspect. Another plugin can register its own operations in the tab (`type: 'operation'`, page `rpc.ts`).

Plugins: tanstack (`buildErrors`, `routeManifest`, `serverFnTrace` with name, `durationMs`, ok/error), recorder
(`state`, `presence`, `window`, `log`, `recordings.*`), test-runner (`status`, `current`, `list`, an event stream),
whiteboard (`since`). ios, design, terminal and try-it have no plugin rpc.

Routes: `/panel/$sessionId` opens a session; `/panel/$sessionId/$view` opens a plugin's tab. Nothing opens a session
at a message.

## Approaches considered

How plugins get into the tab:

- A. Insights imports every plugin's rpc contract and draws a section per plugin. Rejected: plugin screens would live
  in the wrong package, and every new plugin means an Insights edit.
- B. Insights defines a registry; each plugin adds its own section from its browser part. Kept for later, only for a
  plugin that needs its own screen.
- **C. evlog as the bus (chosen).** Each plugin logs what is worth showing as wide events with shared fields; Insights
  reads one stream, groups by plugin and draws by kind. No imports between plugins, no rpc, enabled-ness for free.
  Cost: generic charts only, and only while logging is on.

Where spans are kept:

- **(a) As evlog events in `log_events` (chosen).** No contract change, one store, one retention. Cost: filtering by
  trace id goes through the `text` filter over `data`, slower but fine for 7 days of local data.
- (b) A span table and a `traces.query` rpc. Rejected for now: new contract surface for an index we may not need.

Runs and usage: no `runs.list`. `sessions.list` usage covers cost and tokens per session; `session.execution.*`
events cover run status and timing. Lost: per-run usage and run history from before the plugin started.

Charts: ECharts rejected for the TanStack library. Aggregated flame graph: TanStack Charts' sunburst was tried live
and rejected (a sunburst is not a flame graph, and it has no labels); flame-chart-js is unmaintained since 2023;
Grafana and Pyroscope flame graphs are React. d3-flame-graph is the one maintained, framework-agnostic flame graph.

Network capture: Resource Timing (chosen) over wrapping `fetch`/`XHR` (changes the page, risks capturing tokens) and
rrweb (no network plugin installed).

Go-to route: a fixed `at` segment (chosen). An optional param directly under `$sessionId` collides with `$view`;
prefix patterns (`msg_{$id}`) need id prefixes no native harness guarantees; a search param works but the user wants a
path.

## Decisions

### Data

Everything Insights shows from the engine is an evlog event in `log_events`, recorded only while logging is on, kept 7
days, read with `logs.query` / `logs.tail` / `logs.level`. Plus `sessions.list` (usage, cost),
`event.subscribe` (live run status), `chat.hydrate` (tool calls, from the transcript).

Shared fields every Insights-visible event carries where it has them: `plugin` (or `insights.source` for core
sources), `kind` (`timing`, `count`, `error`, `span`, `request`, `vital`), `name`, `durationMs`, `status`,
`sessionId`, `messageId`, `toolCallId`. The builder names them exactly; the set is decided.

### Spans

- The OpenTelemetry tracer is always installed, not only with an OTLP endpoint: one tracer provider.
- A span processor on it writes each finished span as one evlog event: trace id, span id, parent id, name, start,
  duration, status, attributes, `sessionId`, `toolCallId`.
- When an OTLP endpoint is set, the OTLP exporter is a second processor on the same provider, as logs already go to
  both the store and OTLP.
- Spans follow the log level like every other event: one switch.
- Every span inside a run carries the session id and the tool call id it runs under, so any flame block has a spot.

Effect spans are covered by the same provider: `Otlp.tracingLayer` already builds it with
`@effect/opentelemetry/NodeSdk`, which makes Effect's tracer write through OpenTelemetry. Installing that layer
always (not only with an endpoint) bridges `withSpan` / `Effect.fn` spans too; no separate bridge. A child span
needs no tool call attribute of its own when an ancestor has it; the reader takes it from the nearest ancestor.

### The query API (decided after the builder check)

`logs.query` was built for the CLI's tail and grep (2000 rows, a few filters, no aggregation) and cannot drive the
charts. It is redesigned so every chart and table is one query that runs entirely in SQLite. The engine's SQLite is
`node:sqlite` 3.54.1 (through `@effect/sql-sqlite-node`); `->>`/`json_extract`, expression indexes, `GROUP BY`,
`median()` and `percentile(x, p)` were verified to work in it.

- Input: `since` / `until`; `filters: [{field, op, value}]` where `field` is a column or a `data` path and `op` is
  one of `= != < <= > >= in like startsWith exists`; `groupBy` (fields and/or a time `bucket`: `1m`, `5m`, `1h`,
  `1d`); `measures` (`count`, `count_unique`, `sum`, `avg`, `min`, `max`, `median`, `p95`, `p99` of a field);
  `having` (filters on measures, e.g. `count > 5`, `p95 > 300`); `topN` (for a bucketed series: keep the N groups
  that rank highest on the first measure and fold the rest into "other"); `order`; `limit` and `cursor` for raw rows.
- Turned into one drizzle SQL statement. Groups come back whole (they are small); the row cap applies to raw rows
  only.
- New generated, indexed columns on `log_events` for `plugin`, `kind` and `traceId`.
- New `logs.attributes`: the keys present in `data` for a filter (`json_each`), and the most common values of one
  key, for search suggestions and the group-by picker.
- The CLI keeps working on the subset it uses.
- CEL was considered (the design plugin uses `@marcbachmann/cel-js`) and rejected for logs: it evaluates rows in
  memory, which throws away SQLite's indexes and aggregation, and translating CEL to SQL would be a hand-written
  compiler.
- Prior art: Sentry's Explore (`_ref/sentry`, FSL-1.1, read for ideas, no code copied): one query state with samples
  and aggregate modes, `/events/`, `/events-timeseries/` with top N, `/trace-items/attributes/`, filters on
  aggregates.

### Revisions decided by Omri on 2026-12-02 (supersede what they contradict above)

- Insights is a normal plugin, not a built-in. It draws the kit's Drawer, DataTable, SegmentGroup, TagsInput and
  Combobox through the opaque internal UI (`OpaqueUi.toInternal(ctx.ui)`), never by importing a ui-kit. Charts stay
  in the plugin.
- The right change, not the smallest one.
- Query filters are CEL. `logs.query` takes `where`, a CEL string the engine parses with `@marcbachmann/cel-js` and
  compiles to the SQL `WHERE` (comparisons, `&&`, `||`, `!`, `in`, `startsWith`, `endsWith`, `contains`, `has()`,
  column and `data.*` paths). An expression it cannot compile is refused with its position; nothing is evaluated in
  memory. The structured `filters` array is removed; filter chips are CEL terms joined by `&&`; the CLI's
  `--grep`, `--level` and `--since` build CEL too. Grouping, measures (median, p75, p95, p99, ...), buckets, top N
  and having stay structured, because CEL cannot say them.
- Span-path grouping: a group key that merges spans by their ancestor names, compiled to a recursive CTE, so the
  aggregated flame graph comes from SQLite with no cap and no JavaScript merge.
- All state is in the URL. Plugins get typed search params of their own view (validated like route search, never
  throwing) and a navigate, through the plugin API. Every piece of Insights state (section, sidebar, range, session,
  where, group, measures, mode, the open drawer) lives in the address; the project store holds none of it. The same
  navigate makes Go to real.
- Clicking a group adds its value to `where` and switches to Rows, as Sentry's Explore does.
- Presets: useful queries are one click away (see "Query presets" below).
- Settings open at a setting by a dotted path, `ctx.layout.settings('general.logLevel')`; a repeat call replaces
  the history entry.
- Web vitals show p75.

### Query presets (decided by Omri 2026-12-02, mockup `assets/2026-12-02-insights/query-ui-v5.html`)

- A Queries menu in the toolbar lists presets in three groups: Insights' own (Failed requests, Slow tool calls,
  Errors in this session, Cost per run, Slowest pages), presets other plugins contribute, and queries the user saved in
  this project, then "Save this query…".
- A preset is a query state: CEL `where`, mode, group, measures, section. Picking one only changes the address.
- Plugins contribute presets through a registry in the plugin API (core), the same way they contribute other parts.
- Saved queries are stored per project; saving takes a name.
- Each preset shows a live count, one count query per preset when the menu opens.

### Runs (builder check answer, my call)

The engine logs one `run` wide event when a run ends: run id, session id, the message id that started the run,
harness, status, start, end, usage. Runs, "slowest run" and the run timeline are built from these. Runs exist for
the time logging was on; that is what "before the plugin started" means.

### "Around here" without message timestamps (builder check answer, my call)

Chat messages have no guaranteed timestamp (`createdAt` is optional in TanStack AI and absent in some native
transcripts). "Nearest in time" is therefore the run: the last `run` event in the active session that started before
the event; Go to opens that run's starting message. Exact Go to uses the event's `toolCallId` and the message id from
its run.

### Event levels (builder check answer, my call)

Spans, network entries, vitals and run events are written at `info`, so the normal "on" level shows every section.
The store's `dropped` counter already sheds load; no sampling at first. Revisit with a span cap if a busy project
fills the store.

### Page capture (in the Insights plugin's browser part)

- Network: a `PerformanceObserver` on `resource` entries (URL, initiator type, timings, transfer size, response
  status where the browser gives it).
- Web vitals: `web-vitals@6.2.3` attribution build: LCP, INP, CLS, FCP, TTFB with the element or interaction behind
  each.
- Both go to the engine as evlog events through the widget's existing `logs.write` batching. No plugin storage.
- While the agent's tool call runs in the tab, events are tagged with that `sessionId` and `toolCallId`; the page
  plugin knows the running call. How Insights learns it without importing the page plugin is the builder's to settle
  (a field on the shared page contract, an event); importing page internals is not allowed.
- Recording runs from page load whenever logging is on, so page-load vitals and the requests before the tab was
  opened are there.

### Plugins in the tab

- Plugins join by logging wide events with the shared fields. First joiners: tanstack (server-function timings and
  errors, build errors), test-runner (run results: passed, failed, duration), recorder (activity). Each change lives in
  that plugin's own package.
- A plugin with no events in the selected window has no sidebar entry.

### Log level setting

- A new log level setting in Settings, stored in the layered settings (global or project, as every setting; settings
  are engine-side files per scope and namespace, `deps.settings.file`).
- The engine applies the stored level at start and whenever the setting changes; the config `logLevel` is the default
  under it.
- One picker sets engine and widget together (`scope: 'all'`), as the config has one value. Split later if wanted.
- The setting is the one source of the level. `logs.setLevel` and `conciv logs --level` write the setting, so a
  CLI change now persists. The picker writes the project scope by default; project beats global, as every setting.
- Insights shows "Logging is off" with a link to the setting whenever `logs.level` reports both off, and still shows
  the history already stored: `logs.query` stops returning nothing when both levels are off.

### The tab

- A new published plugin, `@conciv/plugin-insights` in `packages/plugins/insights` (`turbo gen package --args plugin
  insights ... both`): engine part (the span processor is engine core, not here; the engine part holds nothing unless
  the builder finds a need) and browser part (the tab, page capture).
- Layout, from the approved mockups (`docs/superpowers/specs/assets/2026-12-02-insights/sidebar-v3.html`, the reference to match):
  - Header: sidebar toggle, title, time range (15m, 1h, 24h, 7d), session filter. With the sidebar closed the header
    shows the section as a breadcrumb.
  - Sidebar, closeable, remembered: Overview, Runs, Network, Traces, Logs, Vitals, Cost, then a Plugins group with one
    entry per plugin that logged events, each with a count.
  - **Overview is the landing section**: KPI tiles with small trend lines (cost, errors, p95 request), requests and
    errors over time, web vitals against their good / poor thresholds, the slowest run's flame chart, a card per
    plugin.
  - Runs: list of runs; a run opens the run timeline: one shared time axis with rows for agent, spans (the per-run
    flame chart), network, vitals, logs, and each plugin.
  - Traces: the aggregated "where time goes" flame graph across runs, then the list of runs.
  - Network, Logs, Vitals, Cost: a chart on top, a table below, and a query toolbar
    (`docs/superpowers/specs/assets/2026-12-02-insights/query-ui-v4.html`): filter chips with key suggestions from
    `logs.attributes`; a **Rows / Grouped** mode switch; in Grouped, group by, the charted measure, top N and the
    bucket; sort. Logs has a **Live** toggle that follows `logs.tail`.
  - Plugin sections: generic charts by `kind` (timings as latency charts, counts as bars, errors as a list).
- Clicking a chart or a flame graph deep-dives and never opens the drawer (Omri, 2026-12-02: "I need to be able to deep
  dive without opening the drawer"). A flame block zooms into its subtree, a chart mark narrows the range to its bucket.
  The rows below follow, and every step is in the address, so Back steps out. A block or mark reaches the drawer only
  through an explicit Details action on it.
- A table row and a log line open the details drawer: an Ark UI Drawer
  (`@ark-ui/solid` Drawer, zag) from the bottom, the chart staying visible above. It shows all fields, parent span,
  session, tool call, related request and error, the remaining attributes folded, and the actions **Go to**,
  **Open trace** (when the item has a trace id) and **Copy as JSON**. Each attribute has actions: filter to this
  value, exclude it, group by it, add it as a column, copy.
- Styling is the widget's tokens (UnoCSS preset), in every skin, light and dark.

### Components: use what exists, add what is missing to the kit

Every piece of the tab is built from the existing kits; no hand-rolled widget where a kit component or an Ark UI
part exists. Existing, to use as they are:

| Tab piece                                                    | Component                                                                                            |
| ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| The tab itself                                               | the plugin panel API (`frontend-app-api/plugin/panels.tsx`, `/panel/$sessionId/$view`)               |
| Closeable, remembered sidebar                                | `Splitter` or `Collapsible` (ui-kit-system), state in the plugin's own store                         |
| Time range, Rows / Grouped                                   | `SegmentGroup`                                                                                       |
| Session filter, group by, chart measure, top N, bucket, sort | `Select` / `ComboboxSelect`                                                                          |
| Filter chips with key and value suggestions                  | `TagsInput` with `Combobox` suggestions fed by `logs.attributes`                                     |
| Attribute actions (filter, exclude, group by, column, copy)  | `Menu`                                                                                               |
| Live toggle                                                  | `Switch`                                                                                             |
| Log rows, long tables                                        | `VirtualList` (on `@tanstack/solid-virtual`)                                                         |
| "N more attributes", raw `data`                              | `VirtualJsonTree` (and the preset's `json-tree` styles)                                              |
| Copy as JSON, copy value                                     | `ClipboardCopyButton`                                                                                |
| Times, sizes, long names                                     | `RelativeTime`, `ByteSize`, `TruncatedText`                                                          |
| Level and status marks                                       | `StatusDot`                                                                                          |
| "Logging is off" notice                                      | `Callout`                                                                                            |
| Hover details on chart marks                                 | `HoverCard` / `Tooltip` (or the chart's own tooltip)                                                 |
| Loading                                                      | `Loader`                                                                                             |
| Log level setting                                            | `SettingsHeader`, `Group`, `ActionRow` (`frontend-app-api/plugin/settings-layout.tsx`) with `Select` |

Missing, flagged:

| Missing                                                                         | Plan                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Drawer**                                                                      | Wrap Ark UI's `Drawer` (`@ark-ui/solid` 5.40 ships it, `@zag-js/drawer` is installed) as a ui-kit-system component, the same way the kit wraps `Dialog`, `Popover` and `Splitter`. Generic, so it goes in the kit. |
| **Data table** (sortable columns, add or remove a column, column per attribute) | No table exists in the kits. `@tanstack/solid-table` (TanStack, pre-approved) for the model, rendered on `VirtualList`. Generic: a kit component.                                                                  |
| **Chart**                                                                       | A thin Solid wrapper over `@tanstack/solid-charts` that applies the tokens (colors, fonts, grid, tooltip) in every skin, light and dark. Lives in the insights plugin until a second user appears.                 |
| **Flame graph**                                                                 | A Solid component around `d3-flame-graph`, themed through its color mapper and CSS. Insights plugin.                                                                                                               |
| **KPI tile with trend line**                                                    | Composition of a tile and a small Chart; Insights plugin.                                                                                                                                                          |
| **Vitals meter** (value against good and poor thresholds)                       | Built with Chart `band` + `rule`; Insights plugin.                                                                                                                                                                 |

Any other Ark part the builder finds missing is added to ui-kit-system as a wrapper in the kit's existing pattern, not
built by hand in the plugin.

### Go to

- New route `/panel/$sessionId/at/$messageId/{-$toolCallId}` (TanStack Router optional param), a child of the chat
  layout. The chat renders as usual; the route tells the virtualizer where to land, and the target row is
  highlighted (a tool call also expanded).
- The message is required: a tool call always lives in a message, and it is the paging target when the spot is older
  than what is loaded; the chat pages back until it holds the message.
- Events no tool call caused (the user's own clicks, page-load vitals, a test run the user started): Go to opens the
  session that was active then, at the message nearest in time, labelled "around here". No session active: no Go
  to, only the details.

### Libraries

- `@tanstack/solid-charts@1.5.0` (pre-approved, TanStack): every chart and the per-run flame chart (`rect` marks, x
  from start to end, y by depth; the catalog's interval timeline and nested Gantt are the same shape), with its zoom,
  brush, tooltip and selection.
- `d3-flame-graph@5.0.0` (approved 2026-12-02): the aggregated flame graph only, themed through its color mapper and
  CSS to the widget's tokens, wrapped in one Solid component.
- `web-vitals@6.2.3` (approved 2026-12-02).
- `@ark-ui/solid` Drawer (already in the catalog).

### Second review answers (my calls unless marked)

- **Spans must not feed themselves.** Effect SQL opens a `sql.execute` span per statement, and the log store writes
  through that client; the `logs.*` rpc opens spans too. Without a guard, storing spans makes more spans forever. The
  log store runs its own reads and writes with tracing off (`Effect.withTracerEnabled(false)`, in effect 4.1.5), and
  the span processor drops spans of the `logs.*` rpc procedures. Every other span is stored, SQL included.
- **Percentiles work on every Node the engine supports.** The engine's packages declare `node >= 22.19.0`, and
  `median()`/`percentile()` were verified only on Node 26 (SQLite 3.54.1); whether older Node builds include SQLite's
  percentile extension is unknown. `median`, `p95` and `p99` are therefore computed in SQL with window functions
  (nearest rank over `row_number()` and `count()` per group), which every SQLite since 3.25 has. No floor change, no
  JavaScript aggregation.
- **`$messageId` is the run's starting user message**, the same message the chat's `before` cursor pages by (user
  messages with a non-null `message_id`). A tool call is found inside the assistant turn that follows it. A run whose
  starting message has no id (imported native transcripts) has no exact Go to; it opens the session with the callout
  "This spot is no longer in the chat".
- **Go to survives the session redirect.** When `/panel/$sessionId` redirects to the resolved session id, it keeps the
  `at/...` child path.
- **The mockups are committed** beside this spec, in `docs/superpowers/specs/assets/2026-12-02-insights/`
  (`sidebar-v3.html`, `query-ui-v4.html`, `flame-compare.html`); they are the layout reference.
- **Sidebar plugins** are the plugins loaded now (the plugin list) that have events with a `kind` in the window. The
  host's own failure logs carry `plugin` but no `kind`, so they never create an entry. Each plugin sets `plugin` and
  `kind` on its events by hand; no host stamping, no plugin API change.
- **Capture runs once, in the host page.** Only the plugin instance whose window is the host page observes
  `performance`; the pop-out and other windows do not capture.

- **Who changes the saved level (Omri, 2026-12-02).** Settings and the CLI write the saved `logLevel`. The agent's
  `set_log_level` tool stays as today: temporary, asks the user first, reset at restart; it never writes the setting.
  The Settings picker shows no page-data warning: the user choosing there is the consent.

- **No redaction work (Omri, 2026-12-02).** conciv is a dev tool: the data stays on the developer's machine and the
  reader already has the real values. Request rows keep the full URL; redaction stays exactly as it is today.

- **`status` vs `outcome` (my call, 2026-12-02).** `status` is the HTTP status number only (it is an integer column).
  Spans and runs carry their text result as `outcome` (`'ok'|'error'` for spans, the `RunStatus` for runs). Stored spans
  keep sub-millisecond `durationMs`/`startMs`, and drop `gen_ai.input.messages`/`gen_ai.output.messages` from their
  stored attributes (the chat history holds them; OTLP keeps them).

## Left to the builder

- The exact field names and the span event's shape, within the decided set.
- How the running tool call reaches the page capture without importing the page plugin.
- The OpenTelemetry wiring details for an always-on provider with one or two processors.
- How the chat route's `at` target reaches the virtualizer through its existing scroll owner, and the paging loop.
- Chart choices inside each section, within TanStack Charts and the tokens.
- Test placement per AGENTS.md: capture and the tab in the plugin's own `test/e2e`, span writing in
  `backend-defaults`, the route in `frontend-defaults`.

## Data loading: Insights' own engine rpc, cached per query, rows on demand (Omri, 2026-12-02)

Insights is a plugin with an engine part, like every plugin that needs the backend. The engine part computes; the
browser part asks and shows. The browser never holds a whole range and never computes a whole-range number.

- **Engine part** (`packages/plugins/insights/src/insights.ts`, its own rpc contract, each input validated by zod).
  - Procedures, one per thing a screen needs: Overview numbers (KPIs plus the comparison period), a chart series
    (bucketed and stacked), Grouped rows, a rows page (where, order, limit, cursor), the runs list, one run's spans and
    flame, one event and its parent, and rail counts.
  - Each computes over the engine's log store in SQLite.
  - Each result is cached per query with Effect `Cache.makeWith` (the pattern in `backend-app-api/src/core/form.ts`):
    keyed by the procedure and its input, `timeToLive` one bucket, and a new matching event invalidates the key.
    Concurrent identical asks share one lookup.
  - Core does not change for this.
- **Browser part.**
  - Numbers, series, groups, the runs list and the flame use TanStack Query `useQuery` on the plugin's procedures,
    keyed by the full query, with `placeholderData: keepPreviousData`, and `refetchInterval` one bucket while Live is
    on.
  - Rows use TanStack DB with `@tanstack/query-db-collection` (`queryCollectionOptions`, `syncMode: 'on-demand'`). A
    live query's where, orderBy and limit go through `loadSubset` to the rows-page procedure, so a table loads only
    its window.
  - Live rows: the tail upserts an event only into a loaded subset it falls in.
- **Loading.** A piece shows its loader only before its first data. On a refetch it keeps its last data. No Suspense
  boundary wraps more than the one piece that loads.
- **Budget.** At 7d with 10K+ logs: first rows under 300ms after a pick, and no frame over 50ms idle or on a pick
  (Firefox).
- **Not taken.** A browser-only plugin that syncs the whole range and computes in the page. It froze the tab at 13K
  events (2026-12-02).

## Revisions 2 (Omri, 2026-12-02 evening; supersede what they contradict above and in the UI spec)

- **The engine part reads the log store through `ctx.logs`**: a read-only domain added to the backend plugin API
  (`query`, `attributes`, `tail`, `level`), backed by core's `LogStore`, with the same SQL as `logs.query`. This is the
  one core addition for the plugin. "Core does not change for this" above is replaced.
- **The rail lists Overview, Runs and Explore.** The presets live in Explore's Queries menu. A preset shows only when
  the retained store holds events it matches. An app without React therefore has no React preset and no React card.
- **React render analytics, captured by the page plugin** beside its bippy bridge:
  - one exact `render` event per component per second: renders, wasted renders, self time sum and max;
  - `commit` events, kept whole when slower than 16 ms or while a tool call runs, else 1 in 10, with `sampleRate` on
    each so measures weight back;
  - the vital's attribution element named by its component.
  - All are tagged with the running tool call, as requests are.
  - "As much data as we can, as long as we sample it correctly." This replaces "no sampling at first" for React only.
- **Redaction.** Logs are stored raw by default. A "Redact logs" setting in General (layered like Log level, config
  default `logRedact`) turns on evlog's redaction for engine and widget events. It replaces "No redaction work".
- **`logs.setLevel`** saves the setting only for scope `all`. A one-side change is temporary.
- **Text matches** (`text`, CEL `contains`/`startsWith`/`endsWith`, `conciv logs --grep`) all ignore case.
- **Data in the UI spec.** Rule 4 and the "State" rows that put whole-range data in a TanStack DB collection with
  memos are replaced by the data-loading section above. Numbers, series, groups, flames and runs come from Insights
  procedures through TanStack Query. Only table rows use the on-demand collection.

## Revisions 3 (Omri, 2026-12-03; supersede the caching and loading above)

- **Live results, as Neon's realtime collections.** The engine keeps each open view's query and its last result. When
  a new event is stored it recomputes, at most once a second, and sends only the result rows that changed. The
  browser holds those result rows in a TanStack DB collection and reads them with live queries, so charts and counts
  update by themselves. The browser never holds raw events, except the visible window of the table.
- **What recomputes.** A chart's series recomputes its newest bucket only; finished buckets never change. Range
  totals, p95, top-N groups, runs and flame rerun their whole query. A closed window never recomputes.
- **Lifetime.** A view lives while the browser renews it (every 30 s, dropped after 60 s without renewal). Identical
  queries share one view: one SQL run, one result. This replaces the per-procedure `Cache.makeWith` and the
  "refetchInterval one bucket" above.
- **Unchanged.** Table rows stay the on-demand collection with the tail. One run and one event are plain asks.
- **Budget.** Cold, at 7d on a copy of Omri's DB: under 300 ms per view. A live recompute: under 100 ms. Measured
  before any UI is built; over budget stops the plan.
- **TanStack DB stays on 0.6.14.** Checked against 1.0.0-rc.1.7 (`_ref/tanstack-db`): neither pushes `groupBy` or
  aggregates to the source (`LoadSubsetOptions` carries where, orderBy, limit, cursor, offset), and neither has a
  percentile, so whole-range numbers must come from the engine. The 1.0 upgrade is a separate repo-wide decision.
