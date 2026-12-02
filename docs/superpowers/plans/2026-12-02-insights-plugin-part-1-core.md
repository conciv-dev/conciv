# Insights, Part 1: Core Changes Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every change outside the Insights plugin that the plugin needs, landed and merged first, on its own branch
and in its own PR, before any Insights plugin code exists.

**Architecture:** The engine gains the redesigned `logs.query` and `logs.attributes`, an always-on tracer whose spans
and runs become evlog events, and a persisted log level; the shell gains the Go to route and the log level setting;
the kits gain `Drawer`, `DataTable` and the thread's `landOn`; the page plugin and plugin API carry the running call.
Each change is useful on its own (the CLI, the agent and the shell use it) and ships with its own tests.

**Tech Stack:** Effect, drizzle on `node:sqlite`, oRPC, evlog, OpenTelemetry (`@effect/opentelemetry`), Solid,
TanStack Router, `@tanstack/solid-table`, Ark UI (`@ark-ui/solid` 5.40), UnoCSS preset.

**Spec:** `docs/superpowers/specs/2026-12-02-insights-plugin-design.md`. Read it with this plan. Layout reference:
`docs/superpowers/specs/assets/2026-12-02-insights/` (match it).

**Order:** this plan merges first. Part 2 (`2026-12-02-insights-plugin-part-2-plugin.md`) starts from `main` with
this merged.

## Exactly what changes in core

| Package                       | Change                                                                                                                                                                                                                                                            | Task    |
| ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `@conciv/protocol`            | `logs.query` input and output redesigned; new `logs.attributes` procedure in the contract                                                                                                                                                                         | 1, 2    |
| `@conciv/backend-defaults`    | `log_events` generated columns `plugin`, `kind`, `trace_id` plus indexes and a migration; new `log-query.ts`; `log-store.ts` query, attributes, tracing off for its own work; `rpc/logs.ts` (off-gate removed, `setLevel` writes the setting, attributes handler) | 1, 2, 3 |
| `@conciv/backend-defaults`    | `log-level.ts` seeded from and following the `conciv` settings `logLevel`; `engine/app.ts` wiring                                                                                                                                                                 | 3       |
| `@conciv/backend-defaults`    | `otlp.ts` provider always on; new `span-events.ts` processor; `observability.ts` merges tracing in the local layer; span attributes in `ai/spans.ts`, `ai/code-mode.ts`, `backend-defaults.ts`; one `run` event at run end                                        | 5       |
| `@conciv/cli`                 | `conciv logs` flags mapped onto the new query, output unchanged                                                                                                                                                                                                   | 1       |
| `@internal/frontend-defaults` | `logLevel` preference; Logs group in General settings; route `panel.$sessionId._chat.at.$messageId.{-$toolCallId}.tsx`; `panel.$sessionId.tsx` redirect keeps the child path; chat pane lands on the target                                                       | 4, 6    |
| `@conciv/ui-kit-chat`         | `ThreadScroller.landOn(key)` through the virtualizer's one-shot scroll path                                                                                                                                                                                       | 6       |
| `@conciv/ui-kit-system`       | `Drawer` (Ark) and `DataTable` (`@tanstack/solid-table` on `VirtualList`), exported, with stories                                                                                                                                                                 | 7       |
| `@conciv/frontend-plugin-api` | `Page.running` on the `Page` contract (**plugin API addition, needs Omri's yes**)                                                                                                                                                                                 | 8       |
| `@conciv/plugin-page`         | page calls carry `toolCallId` and `sessionId`; the browser side sets and clears `running`                                                                                                                                                                         | 8       |
| `pnpm-workspace.yaml`         | catalog entry `@tanstack/solid-table`                                                                                                                                                                                                                             | 7       |

Nothing else outside `packages/plugins/insights` changes in Part 2 except the one line in `packages/app/src/builtins.ts`
and the event logging in tanstack, test-runner and recorder.

## Global Constraints

- AGENTS.md rules hold in every task: functions not classes, no IIFE, zero comments, no module state, no `any`/`as`/
  non-null, no identifier ending in `Of`, oxfmt style, UnoCSS preset tokens only, no new `.css` files.
- Solid: no raw `createSignal`/`createEffect` in new code (`createMemo`, `createResource`, solid-query,
  `@solid-primitives/*`, stores).
- Router: route files use route-scoped APIs; `validateSearch` never throws.
- Tests: the five folders, kind in the file name, no mocks, no sleeps, no CSS/DOM/geometry reads, role/label/text
  queries, `user-event`, one `describe` per flow. Engine behaviour in `backend-defaults`, shell behaviour in
  `frontend-defaults`, the tab in `packages/plugins/insights/test/e2e`. No code exists for tests.
- Dependencies: only those approved: `@tanstack/solid-charts@1.5.0`, `@tanstack/solid-table` (TanStack,
  pre-approved), `d3-flame-graph@5.0.0`, `web-vitals@6.2.3`. All through the pnpm catalog. Nothing else.
- Every subagent: commit locally, do NOT push, do NOT open a PR. Run only the test files the task touches; the
  orchestrator runs package gates once per wave.
- Shared field names on every Insights-visible event (exact): `plugin`, `kind`, `name`, `durationMs`, `status` (HTTP number only), `outcome` (text result),
  `sessionId`, `messageId`, `toolCallId`, `runId`, `traceId`, `spanId`, `parentSpanId`, `startMs`.
  `kind` is one of `span`, `request`, `vital`, `run`, `timing`, `count`, `error`.
- Events Insights reads are written at level `info`.
- Retention stays the existing log retention (default 7 days).

## Review Focus

1. **Huge windows**: a 7d grouped query over hundreds of thousands of rows must answer from SQLite (no rows pulled
   into JS); a raw-rows query never returns more than `limit` rows. Test in Task 1.
2. **Hostile filter fields**: a `field` like `x') OR 1=1 --` or `__proto__` is refused by the schema before SQL;
   values are bound parameters, never spliced. Test in Task 1.
3. **Logging off with history stored**: `logs.query` returns stored rows and `level: 'off'`. Test in Task 1.
4. **Go to an old or deleted spot**: a message beyond the loaded window pages in; a message or session that no longer
   exists lands on the session with a "This spot is no longer in the chat" callout. Test in Task 6.
5. **The CLI after the redesign**: `conciv logs --grep x --level error --since <iso>` prints the same lines as before.
   Test in Task 1 (`packages/cli` own test for the logs command).

## Done checklist

The core PR is done only when every line is true and was checked by the orchestrator:

- [ ] `logs.query` answers raw rows (paged by `cursor`) and grouped results (`groupBy`, `bucket`, `measures`,
      `having`, `topN`) from one SQL statement each; the 2000 cap applies to raw rows only.
- [ ] `log_events` has generated, indexed `plugin`, `kind`, `trace_id` columns; the migration runs on an existing
      database with rows in it.
- [ ] `logs.attributes` lists the `data` keys for a filter and the top values of one key.
- [ ] `logs.query` returns stored rows while both levels are `off`, and reports the level so the tab can show the
      notice.
- [ ] `conciv logs`, `--grep`, `--since`, `--level`, `--follow` and `conciv logs level` behave as before for the user
      (same output), on the new query.
- [ ] The log level is a setting in Settings (General), stored in the `conciv` settings namespace as `logLevel`;
      project beats global; the engine applies it at start and on change; `logs.setLevel` and the CLI write it.
- [ ] Storing spans does not feed itself: with logging on and no run, the span count stays flat.
- [ ] `median`, `p95`, `p99` are computed with window functions, so they work on the engine's Node floor (22.19).
- [ ] With no OTLP endpoint, the engine has a tracer, and a run's spans (Effect and OpenTelemetry, chat plane included)
      appear in `log_events` as `kind: 'span'` with trace, span and parent ids; with an endpoint they also reach OTLP.
- [ ] Each finished run writes one `kind: 'run'` event with `runId`, `sessionId`, `messageId` (the starting message),
      harness, status, `startMs`, `durationMs`, usage.
- [ ] Spans inside a tool call resolve to that `toolCallId` (own attribute or nearest ancestor).
- [ ] `/panel/$sessionId/at/$messageId/{-$toolCallId}` opens the chat at that message (paging back if needed),
      highlights it, expands and highlights the tool call; a missing spot shows the callout; the session redirect
      keeps the path.
- [ ] ui-kit-system exports `Drawer` (Ark) and `DataTable` (TanStack Table on `VirtualList`), each with a story.
- [ ] The page plugin stores page network and web vitals as `plugin:'page'` rows from page load on, stamped with the
      running page call's `toolCallId`/`sessionId`; once per host page, never from the pop-out.
- [ ] The CLI's `conciv logs` journeys pass in `packages/cli`'s own tests, unchanged output.
- [ ] `turbo run test --filter` green for every touched package; `typecheck`; `pnpm lint`; `pnpm format`;
      `pnpm exec fallow audit --changed-since main` shows nothing introduced; a changeset naming `@conciv/app`,
      `@conciv/backend-defaults`, `@conciv/protocol`, `@conciv/cli`, `@conciv/ui-kit-chat`, `@conciv/ui-kit-system`,
      `@conciv/plugin-page`; test budgets raised only with the per-test account in the PR body.
- [ ] The Settings log level row and the Go to landing looked at in Chromium and Firefox, both skins, light and dark.

## No list

- No request or response bodies, no headers, no wrapping or patching `fetch`, `XMLHttpRequest` or any page global.
- No new core rpc beyond the redesigned `logs.query` and the new `logs.attributes`. No `runs.list`, no
  `traces.query`, no span table.
- No CEL in the logs API. No filter or aggregation done in JavaScript over rows pulled from SQLite.
- No SQL built by string concatenation of user input; field paths are schema-validated and values are bound.
- No second scroll writer in the chat; Go to lands through the thread virtualizer's scroller only. No `scrollTo*` on
  the virtualizer instance, no scroll flag, no pin.
- No hand-rolled drawer, table, chart, flame graph layout, overlay, tooltip, select or menu: Ark wrappers in
  ui-kit-system, TanStack Charts, TanStack Table, d3-flame-graph.
- No new `.css` file, no arbitrary values where a token exists, no colour outside the tokens (charts and the flame
  graph read token values).
- No Insights code in core, defaults or app other than the one line registering the built-in; no other plugin's code
  inside Insights; Insights imports no other plugin.
- No module-level state; no globals; no `globalThis` writes; the capture observers are owned by the plugin's setup and
  disconnected on dispose.
- No sampling, span cap or retention change in this lane.
- No React, no `createEffect`/`createSignal`, no `useEffect` equivalents.
- No test-only option, export or branch in product code; no mocks, stubs, sleeps, timeouts, test ids, CSS reads.
- No push, no PR, no changeset version bump run locally.
- No storing the store's own spans or the `logs.*` rpc spans; no SQLite `median()`/`percentile()` calls.
- No capture from the pop-out or any window other than the host page; no duplicate rows per window.
- No host stamping of `plugin` and no plugin API change for it.
- No redaction changes (dev tool; data stays local).
- No sunburst, no ECharts, no `flame-chart-js`, no Grafana or Pyroscope components.
- No copying code from `_ref/sentry` (FSL-1.1); ideas only.

- No `packages/plugins/insights` in this PR. No Insights UI. No chart, flame graph or web-vitals dependency.

---

### Task 1: The query API on SQLite

**Files:**

- Modify: `packages/protocol/src/schema/logs.ts` (new `LogsQueryInput`, `LogsQueryOutput`)
- Modify: `packages/backend-defaults/src/db/schema.ts:48-75` (generated columns and indexes)
- Create: migration under `packages/backend-defaults/drizzle/` (drizzle-kit generate, then `pnpm --filter
  @conciv/backend-defaults gen-migrations`)
- Create: `packages/backend-defaults/src/util/observability/log-query.ts` (input to SQL)
- Modify: `packages/backend-defaults/src/util/observability/log-store.ts` (`query` uses `log-query.ts`)
- Modify: `packages/backend-defaults/src/engine/api/rpc/logs.ts` (drop the off-gate, return `level`)
- Modify: `packages/cli/src/logs.ts:59-62` (map flags onto the new input)
- Test: `packages/backend-defaults/test/it/logs-query.it.test.ts`; update `test/it/start.it.test.ts:41-46`

**Interfaces:**

- Produces (protocol, exact):
  ```ts
  LogField = z.string().max(128).regex(/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$/)
  LogFilter = {field: LogField, op: '='|'!='|'<'|'<='|'>'|'>='|'in'|'like'|'startsWith'|'exists',
               value?: string|number|boolean|(string|number)[]}
  LogMeasure = {fn: 'count'|'count_unique'|'sum'|'avg'|'min'|'max'|'median'|'p95'|'p99', field?: LogField}
  LogsQueryInput = {since?, until?, text?, filters?: LogFilter[] (max 20), groupBy?: LogField[] (max 3),
                    bucket?: '1m'|'5m'|'1h'|'1d', measures?: LogMeasure[] (max 6),
                    having?: {measure: number, op: '='|'!='|'<'|'<='|'>'|'>=', value: number}[] (max 6),
                    topN?: number (1..20), order?: {by: LogField | `measure:${number}`, dir: 'asc'|'desc'},
                    limit: number (1..2000, default 200), cursor?: string}
  LogsQueryOutput = {level: LogLevel, events: LogEvent[], groups: LogGroup[], next: string | null}
  LogGroup = {keys: Record<string, string|number|null>, bucket: string | null, values: number[]}
  ```
  Raw mode is "no `measures`": `events` filled, `groups` empty. Grouped mode: `groups` filled, `events` empty, `next`
  null. `topN` needs `bucket` and at least one `groupBy`; the rest fold into one group whose keys are all `null` with
  `other: true` in `keys`.
- Produces (store): `LogStore.Interface.query(input: LogsQueryInput) => Effect<LogsQueryResult>`.

- [ ] **Step 1: Write the failing tests** in `logs-query.it.test.ts`, against a real engine through the rpc, writing
      events with `logs.write`:
  - `describe('reading the stored logs')`, one test walking: raw rows newest first; `filters` on a column
    (`status >= 500`) and on a `data` path (`kind = 'request'`, `plugin in ['tanstack']`); `cursor` returns the next
    page with no overlap and `next: null` at the end; `limit` 2000 refuses 2001.
  - grouped: `groupBy: ['path']`, `measures: [{fn:'count'},{fn:'p95',field:'durationMs'},{fn:'count_unique',
    field:'sessionId'}]` equals hand-computed values for a fixed table of 12 events; `bucket: '1m'` splits by minute;
    `having: [{measure: 0, op: '>', value: 2}]` drops small groups; `topN: 2` keeps two series and one `other`.
  - `it.each` of hostile fields: `"x') or 1=1 --"`, `"__proto__.a"`, `"a..b"`, `"$.a"` each fail validation with the
    contract's input error and no rows.
  - with both levels `off`, stored rows still come back and `level` is `'off'`.
- [ ] **Step 2: Run** `pnpm vitest run test/it/logs-query.it.test.ts` in `packages/backend-defaults`. Expected: FAIL
      (unknown input keys).
- [ ] **Step 3: Implement** the protocol schemas; the generated columns
      (`plugin`, `kind`, `trace_id` as `json_extract(data, '$.<name>')`, stored, each indexed); and
      `toQuery(db, input): SQL` in `log-query.ts`. A field that names a `logEvents` column uses the column; any other path
      uses `json_extract(data, ?)` with `'$.' + path` bound. Measures map to `count(*)`, `count(DISTINCT x)`, `sum`,
      `avg`, `min`, `max`; `median`, `p95`, `p99` by nearest rank with window functions (`row_number() over (partition by
  <groups> order by x)` against `count(*) over (partition by <groups>)`), never SQLite's `median()`/`percentile()`
      (the engine supports Node >= 22.19 and those functions are verified only on Node 26). Bucket is
      `(cast(unixepoch(timestamp, 'subsec') * 1000 as integer) / size) * size` as an ISO string in `bucket`. `topN` ranks
      groups by the first measure over the whole window in a CTE, then joins. `cursor` is base64url of
      `{timestamp, id}` of the last row; order ties break on `id`. `text` keeps today's `message`/`data` `like`.
- [ ] **Step 4:** Drop the both-off early return in `rpc/logs.ts`. Map the CLI: `--level` to a `level in` filter,
      `--since` to `since`, `--grep` to `text`, `limit: 200`; output unchanged.
- [ ] **Step 5: Run** the new file and `test/it/start.it.test.ts` (update its `{level:'off', events: []}`
      expectation to the new output shape: rows present, `level: 'off'`). Expected: PASS.
- [ ] **Step 6: Commit** `feat(backend-defaults): logs.query groups, measures and pages in SQLite`.

### Task 2: `logs.attributes`

**Files:**

- Modify: `packages/protocol/src/schema/logs.ts`, `packages/protocol/src/contract.ts:575-582`
- Modify: `log-query.ts`, `log-store.ts`, `rpc/logs.ts`
- Test: `packages/backend-defaults/test/it/logs-query.it.test.ts` (same file, new `describe`)

**Interfaces:**

- Produces: `logs.attributes(input: {since?, until?, filters?: LogFilter[], key?: LogField, limit?: number (1..50,
  default 20)}) => {keys: {key: string, count: number}[], values: {value: string|number|boolean|null, count:
  number}[]}`. Without `key`: `keys` from `json_each(data)` plus the column names, by count. With `key`: its top
  values. One SQL statement each.

- [ ] **Step 1: Failing test** `describe('suggesting what to filter on')`: after writing events with
      `{plugin:'tanstack', name:'getUser'}` and `{plugin:'page'}`, keys include `plugin` (count 2) and `name` (1);
      `key: 'plugin'` gives `tanstack` and `page` with counts; a hostile `key` fails validation.
- [ ] **Step 2: Run**, expect FAIL. **Step 3: Implement.** **Step 4: Run**, expect PASS.
- [ ] **Step 5: Commit** `feat(backend-defaults): logs.attributes lists keys and top values`.

### Task 3: The log level is a persisted setting

**Files:**

- Modify: `packages/backend-defaults/src/util/observability/log-level.ts` (seed from settings, follow changes)
- Modify: `packages/backend-defaults/src/engine/app.ts` (~629, where settings storage is created: hand it to the
  level service)
- Modify: `packages/backend-defaults/src/engine/api/rpc/logs.ts` (`setLevel` writes the setting)
- Test: `packages/backend-defaults/test/it/settings-rpc.it.test.ts` (new `describe`)

**Interfaces:**

- Consumes: `createSettingsStorage(...).file(scope, 'conciv')` and its `changes`.
- Produces: the setting key `logLevel` (a `LogLevelSchema` value) in namespace `conciv`. Effective level =
  project's `logLevel` ?? global's `logLevel` ?? config `logLevel` ?? `'off'`, for both engine and widget.
  `logs.setLevel({level, scope})` writes `logLevel` to the project file; the `scope` input stays for the CLI and
  `engine`/`widget` still split in memory until the next settings change.

- [ ] **Step 1: Failing test** `describe('the log level setting')`: `settings.set({scope:'global', namespace:'conciv',
  key:'logLevel', value:'info'})` makes `logs.level` report `info`; a project `warn` wins over it; restarting the
      engine with the same home and state dir starts at `warn`; `logs.setLevel({level:'debug', scope:'all'})` makes the
      project setting read `debug`.
- [ ] **Step 2: Run**, FAIL. **Step 3: Implement** with a stream over `changes` feeding `levels.set`; no polling.
- [ ] **Step 4: Run**, PASS. **Step 5: Commit** `feat(backend-defaults): the log level persists as a setting`.

### Task 4: The log level picker in Settings

**Files:**

- Modify: `packages/frontend-defaults/src/settings/preferences-schema.ts` (`logLevel`)
- Modify: `packages/frontend-defaults/src/routes/panel.$sessionId_.settings.general.lazy.tsx` (a `Group` "Logs"
  with an `ActionRow` and `Select`)
- Test: the existing General settings e2e in `packages/frontend-defaults/test/e2e/` (extend its journey)

**Interfaces:**

- Produces: `PreferencesSchema.logLevel = LogLevelSchema.default('off').catch('off')`, written through
  `preferences.write(scope, 'logLevel', value)`.

- [ ] **Step 1: Failing test**: in the settings journey, the user opens General, picks "Info" in the combobox named
      "Log level", and the fake engine's `settings.set` received `{namespace:'conciv', key:'logLevel', value:'info'}` for
      the shown scope; the row's hint reads "What the engine and the widget keep in the Insights tab and `conciv logs`."
- [ ] **Step 2–4:** run (FAIL), implement, run (PASS). **Step 5: Commit** `feat(frontend-defaults): log level in
  Settings`.

### Task 5: Spans and runs as evlog events

**Files:**

- Modify: `packages/backend-defaults/src/util/observability/otlp.ts` (`tracingLayer` always builds the provider;
  OTLP processor only with an endpoint)
- Create: `packages/backend-defaults/src/util/observability/span-events.ts` (a `SpanProcessor` writing to the log
  store's `drain`)
- Modify: `packages/backend-defaults/src/util/observability.ts` (merge the tracing layer in `local` too)
- Modify: `packages/backend-defaults/src/ai/spans.ts`, `src/ai/code-mode.ts:404`, the tool call path in
  `src/backend-defaults.ts` (`conciv.tool.call.id`, `conciv.session.id`, `conciv.run.id` on the spans they open)
- Modify: the run end in `src/ai/chat-stores.ts` (or where `outcomeColumns` is written) to log the `run` event
- Test: `packages/backend-defaults/test/it/observability.it.test.ts` (rewrite the "no tracer" test),
  `packages/backend-defaults/test/it/engine-spans.it.test.ts` (new `describe`)

**Interfaces:**

- Produces: span event fields `kind:'span'`, `name`, `traceId`, `spanId`, `parentSpanId`, `startMs`, `durationMs`,
  `status` (`'ok'|'error'`), `sessionId`, `toolCallId`, `runId`, `attributes` (object). Run event fields
  `kind:'run'`, `runId`, `sessionId`, `messageId`, `name` (harness id), `status` (`RunStatus`), `startMs`,
  `durationMs`, `usage` (`TokenUsage`).

- [ ] **Step 1: Failing tests**: "without an OTLP endpoint the engine has a tracer and stores spans": start with
      `ConfigProvider.fromEnv({env: {}})` and level `info`, run one scripted turn with a tool call (`TestLLM.toolCall`),
      then `logs.query({filters:[{field:'kind',op:'=',value:'span'}]})` holds `Engine`/chat plane spans whose
      `parentSpanId`s resolve inside the same `traceId`, and one whose `toolCallId` equals the scripted call's id; and
      `kind:'run'` has exactly one row for the turn with `messageId` of the user message and a `durationMs >= 0`. With an
      endpoint (existing collector helper), the same span names arrive at `/v1/traces`.
      Also: after 20 log batches with the level at `info` and no run in progress, the count of `kind:'span'` rows stops
      growing (no `sql.execute` span from the store's own writes, no `logs.*` rpc span is stored).
- [ ] **Step 2: Run**, FAIL. **Step 3: Implement.** The processor buffers nothing itself; it calls `drain` on `onEnd`
      and drops spans of the `logs.*` rpc procedures. The log store wraps its own insert, query, attributes and cleanup in
      `Effect.withTracerEnabled(false)`.
- [ ] **Step 4: Run** both files, PASS. **Step 5: Commit** `feat(backend-defaults): spans and runs are stored as
  log events`.

### Task 6: Go to: open the chat at a message or tool call

**Files:**

- Create: `packages/frontend-defaults/src/routes/panel.$sessionId._chat.at.$messageId.{-$toolCallId}.tsx`
- Modify: `packages/ui-kit-chat/src/behaviors/create-thread-virtualizer.ts` (`landOn(key)`),
  `packages/ui-kit-chat/src/primitives/thread/viewport-context.tsx` (`ThreadScroller.landOn`),
  `packages/ui-kit-chat/src/primitives/thread/thread.tsx` (pass it through)
- Modify: `packages/frontend-defaults/src/routes/panel.$sessionId.tsx` (its `beforeLoad` redirect keeps the child
  path)
- Modify: the chat pane (`packages/frontend-defaults/src/pane/chat-pane.tsx`) to read the target, page older history
  until the message is held, then call `landOn`, and mark the row (and the tool card) highlighted
- Test: `packages/frontend-defaults/test/e2e/` chat journey file (new `describe('opening the chat at a spot')`)

**Interfaces:**

- Produces: route `/panel/$sessionId/at/$messageId/{-$toolCallId}`; `ThreadScroller.landOn(key: string) => boolean`
  (false when the key is not a row). Highlight is the row's existing selected style (`data-active`-style attribute
  read by the kit), not a new colour.

- [ ] **Step 1: Failing test** with the fake engine holding a 300-message session: navigating to
      `/panel/s1/at/<message 12>` shows message 12 visible and marked current (`aria-current="location"`); with
      `/<toolCallId>` the tool card is expanded and current; an unknown message id shows the callout "This spot is no
      longer in the chat" and the session's end; a URL naming an old session id that resolves to a new one keeps the
      `at/...` path after the redirect.
- [ ] **Step 2: Run**, FAIL. **Step 3: Implement** `landOn` through the virtualizer's existing `elementScroll`
      one-shot path (the same path `landOnEnd` uses). **Step 4: Run**, PASS.
- [ ] **Step 5: Commit** `feat(frontend-defaults): open the chat at a message or tool call`.

### Task 7: `Drawer` and `DataTable` in ui-kit-system

**Files:**

- Create: `packages/ui-kit-system/src/drawer.tsx`, `drawer.stories.tsx`, `data-table.tsx`, `data-table.stories.tsx`
- Modify: `packages/ui-kit-system/src/ui-kit-system.tsx` (exports), `package.json` (`@tanstack/solid-table`
  catalog dep)
- Test: `packages/ui-kit-system/test/e2e/` (one file covering both, or the kit's existing component journey file)

**Interfaces:**

- Produces: `Drawer` = the Ark `Drawer` parts wrapped as `Dialog` is wrapped (`Root`, `Trigger`, `Content`,
  `Title`, `CloseTrigger`, `Backdrop`, `Positioner`), bottom placement default, kit motion shortcuts.
  `DataTable<Row>(props: {rows: readonly Row[], columns: ColumnDef<Row>[], sorting?, onSortingChange?, onRowClick?:
  (row: Row) => void, label: string})`, rows drawn with `VirtualList`, header buttons for sort with `aria-sort`.

- [ ] **Step 1: Failing tests**: opening a drawer by its trigger shows a dialog named by its title, Escape closes and
      focus returns to the trigger; a table labelled "Requests" sorts by "Duration" on header click (`aria-sort`
      `descending`, first row the slowest), Enter on a row calls the row action.
- [ ] **Step 2–4:** FAIL, implement, PASS. **Step 5: Commit** `feat(ui-kit-system): Drawer and DataTable`.

### Task 8: The page plugin captures network and vitals, stamped with the running call

Decided by Omri 2026-12-02: capture lives in the page plugin (it owns the host page and knows the running call); no
plugin API change, no `Page.running`.

**Files:**

- Modify: `packages/plugins/page/src/rpc.ts` (`Command` gains `toolCallId` and `sessionId`: the page plugin's own
  engine-to-browser wire)
- Modify: `packages/plugins/page/src/connection.ts` (send them; `given.toolCallId` and the session are known there)
- Create: `packages/plugins/page/src/capture.ts` (+ a `capture-machine.ts` if the capture has states) and wire it in the
  page plugin's browser setup
- Modify: `packages/plugins/page/package.json` (`web-vitals` 6.2.3 through the catalog)
- Test: the page plugin's existing call journey in `packages/plugins/page/test/e2e/` (extend)

**Interfaces:**

- Produces: request events `{plugin:'page', kind:'request', name: path, url, path, initiator, status|null, durationMs,
  transferSize, sessionId?, toolCallId?}`; vital events `{plugin:'page', kind:'vital', name:
  'LCP'|'INP'|'CLS'|'FCP'|'TTFB', value, rating, target, sessionId?, toolCallId?}`, written through the widget's evlog
  `log` at `info`. `status` is `null` when the browser gives `0`. `toolCallId`/`sessionId` are set while a page call
  runs in this tab (from the delivered `Command`) and absent otherwise.
- Observers (Resource Timing `PerformanceObserver`, `web-vitals` attribution build by dynamic import) start in setup and
  stop on dispose; only the instance whose window is the host page captures (never the pop-out).

- [ ] **Step 1: Journey steps** (in the existing page call journey): a host-page `fetch` while a gated page call runs is
      stored with that call's `toolCallId`; one after it settles has none; a cross-origin image without
      `Timing-Allow-Origin` has `status: null`; with the panel popped out, one fetch makes one row; an `FCP` vital row
      exists after load.
- [ ] **Step 2–4:** implement; orchestrator runs. **Step 5: Commit** `feat(plugin-page): capture page network and web
  vitals`.

### Task 9: Core PR close

- [ ] **Step 1:** Changeset (packages listed in the Done checklist).
- [ ] **Step 2:** `pnpm exec fallow audit --changed-since main --format json`: nothing introduced.
- [ ] **Step 3:** Test budgets: list every new test case per package with the existing test checked against it; raise
      only survivors, account in the PR body.
- [ ] **Step 4:** The orchestrator runs every touched package's gate, walks the Done checklist and the screens.
- [ ] **Step 5:** Omri opens or asks for the PR; nothing is pushed before that.
