# Insights plugin rebuild: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A new `@conciv/plugin-insights` built from scratch: its engine part computes every number in SQLite through
core's log store and keeps each open view's result live (as Neon's realtime collections do), and its browser part
shows those results through TanStack DB live queries. It has three pages (Overview, Runs, Explore)
and the details drawer, and React render data is captured by the page plugin.

**Architecture:**

- The engine part (`src/insights.ts`) registers its own rpc (`src/rpc.ts`). Each procedure is one or a few calls to a
  new core plugin domain, `ctx.logs` (the same SQL as `logs.query` / `logs.attributes`).
- **Live results, as Neon** (spec "Revisions 3"): a view that covers "up to now" is watched. The engine keeps the
  view's query and its last result, recomputes on new events at most once a second, and emits only the changed
  result rows. The browser holds those rows in a TanStack DB collection (custom `sync`) and reads them with live
  queries. The page never holds raw events except the visible table window.
- The browser part (`src/plugin-experimental.tsx`): watched views through the results collection, table rows through
  a TanStack DB on-demand collection, fixed lookups (one run, one event) through TanStack Query. Every piece of view
  state is in the address.
- React data is captured by the page plugin through its existing bippy bridge, and reaches Insights as evlog events
  (evlog is the bus).

**Tech Stack:**

- Effect 4, oRPC (plugin `Rpc.define`), zod, SQLite through core `LogStore`;
- Solid, `@tanstack/solid-query`, `@tanstack/solid-db` + `@tanstack/query-db-collection`, `@tanstack/solid-charts`
  1.5.0, `d3-flame-graph` 5.0.0;
- the kit through `ctx.ui` / `OpaqueUi.toInternal(ctx.ui)`;
- bippy 0.6.1 and web-vitals 6.2.3, both already in the page plugin.

**Spec:**

- `docs/superpowers/specs/2026-12-02-insights-plugin-design.md`. Its last two sections win over anything above them:
  "Data loading: Insights' own engine rpc…" and "Revisions 2 (Omri, 2026-12-02 evening)".
- `docs/superpowers/specs/2026-12-02-insights-ui-spec.md`: every element, state and address field.
- Mockups: `docs/superpowers/specs/assets/2026-12-02-insights/`.

**Starts from:** `feat/insights-core` with the review-fix lane (`feat/insights-core-fixes`) merged in. The old
`feat/insights-plugin` branch is not read and not reused. This is a clean slate.

## Global Constraints

- **Repo rules.** AGENTS.md holds in every task:
  - functions, not classes; no IIFE; zero comments; no module state; no `any`, `as` or non-null;
  - no identifier ending in `Of`; oxfmt style; UnoCSS preset tokens only; no new `.css` file;
  - Solid: no `createSignal`/`createEffect`.
- **Briefs.** Every brief carries `briefs/common.md`:
  - commit locally, do NOT push, do NOT open a PR;
  - agents run no tests (only build, typecheck with a bare filter, and oxlint/oxfmt on the changed files);
  - the orchestrator runs every test, through turbo.
- **Where code lives.** A plugin's code stays in its own package:
  - Insights imports no other plugin;
  - no Insights code in core, defaults or app, except the `ctx.logs` domain (Task 1).
- **Computing.** The browser computes no whole-range number and never holds a whole range. Every count, series,
  percentile, group, flame tree and run list comes from an Insights procedure.
- **Event fields.** The shared fields are named exactly:
  - `plugin`, `kind`, `name`, `durationMs`, `status` (the HTTP number only), `outcome`, `sessionId`, `messageId`,
    `toolCallId`, `runId`, `traceId`, `spanId`, `parentSpanId`, `startMs`, `sampleRate`;
  - `kind` is one of `span`, `request`, `vital`, `run`, `render`, `commit`, `timing`, `count`, `error`.
- **Levels.** Events Insights reads are written at `info`. A sampled event carries `sampleRate` (≥ 1), and every
  measure over sampled kinds weights by it.
- **Budget, at 7d with 10K+ events in Firefox:**
  - first rows under 300 ms after a pick;
  - no frame over 50 ms, idle or on a pick;
  - each procedure under 100 ms warm and 300 ms cold.
- **Dependencies.** Added through the catalog, nothing else:
  - `@tanstack/solid-charts@1.5.0`, `d3-flame-graph@5.0.0`, `@tanstack/query-db-collection`;
  - `@tanstack/solid-db` and `@tanstack/solid-query` are already in it.
- **Looking at it.** No link goes to Omri before the orchestrator has:
  - used the slice in Firefox at 7d with 10K+ logs;
  - compared it with the mockup;
  - posted screenshots (light and dark, wide and narrow) and the timing numbers.

## Review Focus

1. **A page with no React.** No render or commit events appear, the React card and the React presets don't show, and
   nothing errors. The test goes in Task 2 (a plain page logs no render event) and Task 6 (Overview without React
   shows no React card).
2. **Logging off with history stored.** Every page shows the stored data under the warn `Callout`, never an empty
   screen. The test goes in Task 4.
3. **A sampled commit stream.** Counts read from sampled `commit` events weight by `sampleRate`, so a 1-in-10 stream
   of 100 commits reads as about 100, not 10. Render counts come only from the exact rollups. The test goes in Task 3
   (the `series` procedure over seeded sampled events).
4. **A live view goes stale or leaks.** A new event inside a watched range shows up in the result rows within about
   one second; a closed window is never recomputed; a view whose lease is not renewed is dropped. The test goes in
   Task 3.
5. **A bad address.** Garbage in `where`, `sort`, `item` or `zoom` reads as the defaults (or a refusal under the
   box), and never throws or blanks the page. The test goes in Task 4.

---

### Task 1: Core: `ctx.logs` on the backend plugin API

**Files:**

- Create: `packages/backend-plugin-api/src/effect/logs.ts`, `packages/backend-plugin-api/src/promise/logs.ts`
- Modify:
  - `packages/backend-plugin-api/src/effect/plugin.ts` and `promise/plugin.ts` (the `logs` domain on the Context);
  - `promise/adapter.ts`;
  - the engine host that builds a plugin's context in `packages/backend-app-api` (where `storage` and `event` are
    wired);
  - `packages/backend-defaults` (provide `LogStore` to it);
  - both READMEs.
- Test: `packages/backend-defaults/test/it/logs-query.it.test.ts` (extend the "reading the stored logs" journey).

**Interfaces:**

- Produces (Effect ctx):
  - `ctx.logs.query(input: LogsQueryInput): Effect<LogsQueryResult, EvlogError>`;
  - `ctx.logs.attributes(input: LogsAttributesInput): Effect<LogsAttributesOutput, EvlogError>`;
  - `ctx.logs.tail: Stream<LogEvent>`;
  - `ctx.logs.level: Stream<{engine: LogLevel; widget: LogLevel}>`.
- Promise ctx: the same names, returning `Promise` and `AsyncIterable`.
- The types are `@conciv/protocol`'s.
- Read-only: no write, no setLevel.

- [ ] Step 1: test. A plugin object passed in `start.plugins` has an engine part that registers an rpc method
      answering `ctx.logs.query({where: 'level == "error"', limit: 5})`. The test calls that method after two seeded
      error events and gets both, newest first. A `where` that doesn't compile comes back as the same `BAD_REQUEST`
      refusal `logs.query` gives.
- [ ] Step 2: the orchestrator runs it and expects FAIL.
- [ ] Step 3: wire the domain to the existing `LogStore` service. No new SQL.
- [ ] Step 4: the orchestrator runs `turbo run test --filter=@conciv/backend-defaults` plus typecheck
      `--filter=...@conciv/backend-plugin-api`, and expects PASS.
- [ ] Step 5: commit `feat(backend-plugin-api): a plugin's engine part reads the log store through ctx.logs`.

### Task 2: Page plugin: React renders and commits

**Files:**

- Create: `packages/plugins/page/src/react-capture.ts`, `packages/plugins/page/src/react-capture-machine.ts`
- Modify:
  - `packages/plugins/page/src/react.ts` (one `instrument` call carrying `onCommitFiberRoot`; read bippy 0.6.1's
    source for how two handlers coexist);
  - `telemetry.ts` (the vital's `component`);
  - the page README.
- Test: `packages/plugins/page/test/e2e/page.e2e.test.tsx` (extend the "requests and vitals are logged once each"
  journey), plus one React fixture page in `test/fixtures`.

**Interfaces:**

- Produces these events, all `plugin: 'page'`, level `info`, carrying `sessionId` and `toolCallId` while an agent's
  call runs in the tab (the same source the request events use).
  - **`kind: 'render'`, once per component per second, exact:** `name` (display name), `renders`, `wasted`,
    `durationMs` (sum of self time), `maxMs`, `sampleRate: 1`.
    - A render is wasted when its props, state and context are each shallow-equal to the previous commit's.
  - **`kind: 'commit'`, sampled:** `durationMs`, `fibers` (the count rendered), `top` (the 5 slowest components:
    `{name, selfMs, changed: string[]}`), `sampleRate`.
    - It is kept when `durationMs > 16` or a tool call is running (`sampleRate: 1`).
    - Otherwise 1 in 10 is kept (`sampleRate: 10`).
  - **`kind: 'vital'` gains `component`:** the nearest composite fiber's display name of the attribution element
    (LCP element, INP target, CLS largest shift source), through `getFiberFromHostInstance`.
- Capture runs only in the host page's instance (the same rule as requests), only while the widget level stores
  `info`, and is disconnected on dispose.
- **The roll-up window state** (counts per component, the sampler's counter) lives in a pure machine:
  `react-capture-machine.ts`, `State`/`Event`/`Effect` unions, `transition`, driven as `telemetry-machine.ts` is.

- [ ] Step 1: extend the journey. The fixture renders a counter that re-renders a memo-less child with equal props
      ten times.
  - One `render` event names the child with `renders: 10` and `wasted: 10`.
  - A `commit` event exists with `sampleRate` 1 or 10.
  - An LCP vital names the fixture's component.
  - On the existing plain (non-React) page, no `render` or `commit` event is written.
- [ ] Step 2: the orchestrator runs it through turbo and expects FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: the orchestrator runs `turbo run test --filter=@conciv/plugin-page` and expects PASS. The orchestrator
      also measures on a real React app (`apps/examples/tanstack-start`): the per-commit cost added at 60 commits/s.
      It must stay under 1 ms a commit in Firefox.
- [ ] Step 5: commit `feat(plugin-page): React renders and sampled commits are logged`.

### Task 3: The package, its rpc and the engine procedures

**Files:**

- Create:
  - `turbo gen package --args plugin insights "Insights: the engine's and the page's data in one tab" both install`;
  - `src/rpc.ts` (contract), `src/insights.ts` (engine part), `src/procedures/*.ts` (one file per procedure),
    `src/scope.ts` (range to bucket-aligned since/until), `src/views.ts` (watched views: leases, recompute, diff).
- Test: `packages/plugins/insights/test/it/procedures.it.test.ts`. It runs on the real engine through
  `@conciv/backend-test-utils` with `plugins: ['@conciv/plugin-insights']`, over events seeded through the engine's
  `logs.write`.

**Interfaces (the `Insights` contract, every input zod):**

- Shared input types:
  - `Scope = {range: '15m'|'1h'|'24h'|'7d'; session?: string; window?: {from: string; to: string}; where?: LogWhere}`;
  - `Measure = {fn: 'count'|'sum'|'avg'|'min'|'max'|'p75'|'p95'; field?: LogField}`.
- `overview(Scope)` returns:
  - `{cost, errors, p95Request}`, each `{value: number | null, previous: number | null, spark: number[]}`;
  - `requests: {bucket, requests, failed}[]`;
  - `vitals: {name, p75, rating}[]`;
  - `slowestRun: {runId, title, durationMs} | null`;
  - `plugins: {plugin, errors, top: {name, durationMs}[]}[]`;
  - `react: {name, renders, wasted, durationMs}[]` (empty with no React).
- `series({scope, mode, group?, measure, top, bucket})` returns `{buckets: string[]; series: {key, total, values:
  number[]}[]}`.
  - Every bucket is present, and an empty one is 0.
  - Grouped series fold the rest into `other`.
- `groups({scope, group, measure, top})` returns `{rows: {value, count, measure, errors}[]; other: {groups, count,
  measure, errors} | null}`.
- `rows({scope, sort, limit, cursor?})` returns `{events: LogEvent[]; next: string | null}`.
- `runs({scope, sort})` returns `{runId, title, outcome, startMs, durationMs, tokens, cost, toolCalls}[]`.
- `run({runId})` returns `{run | null; spans: SpanRow[]; lanes: {network, logs, tests}}`.
- `flame({scope, zoom?: string[]})` returns `{path: string[]; totalMs; count; errors}[]` (from `groupBy: [{path:
  'span'}]`).
- `event({id})` returns `{event: LogEvent | null; parent: LogEvent | null}`.
- `counts({scope, wheres: string[]})` returns `{runs: number; wheres: (number | null)[]}`. A `where` that doesn't
  compile gives `null`.

**Measures:** over `kind == "commit"`, a count weights by `sampleRate` (`sum(sampleRate)`).

**Live views (spec "Revisions 3"):**

- `watch({view: ViewQuery})` returns `{key: string; rows: ResultRow[]}` and starts or renews the view's lease.
  - `ViewQuery` is a tagged union of the inputs of `overview`, `series`, `groups`, `runs`, `flame` and `counts`.
  - `key` is the canonical JSON of the query. Identical queries share one view: one SQL run, one result.
  - `ResultRow = {id: string; ...}`, where `id` is stable per result row (`bucket|group` for a series, the group value
    for groups, `runId` for runs, the joined path for flame, the KPI name for overview).
- `unwatch({key})` ends it. A view whose lease is not renewed for 60 s is dropped; the browser renews every 30 s.
- On a stored event (`ctx.logs.tail`), each view whose range is open recomputes, at most once a second:
  - `series`: the open bucket only, so finished buckets are never recomputed;
  - the others (range totals, p95, top-N groups, runs, flame): the whole query.
- The engine diffs the new result against the last one and emits the event `results` `{key, upserts: ResultRow[],
  deletes: string[]}` only when something changed.
- A view with a closed `window` computes once and never recomputes.
- The plain procedures above stay; `watch` calls them. `rows`, `run` and `event` are not watched.

- [ ] Step 1: tests, one journey "the insights procedures answer from the store". Over 5 runs, 40 requests (6 failed),
      spans of 2 traces, 30 sampled commits at `sampleRate: 10` and vitals:
  - `overview` gives the cost sum, 6 errors and the p95;
  - `series` gives a zero for an empty bucket, and a commit count of about 300;
  - `groups` with `top: 2` gives `other`;
  - paging `rows` returns every row once;
  - `flame` sums the trace;
  - `counts` gives `null` for a bad `where`;
  - `watch` on a 1h `series`, then a written event: one `results` event upserts only the open bucket's row;
  - two `watch` calls with the same query return the same `key` and one store read;
  - a `watch` on a closed `window` emits nothing after a new event;
  - a view not renewed past its lease (engine clock advanced through `clock`) is dropped: a new event emits nothing.
- [ ] Step 2: the orchestrator runs it and expects FAIL.
- [ ] Step 3: implement.
- [ ] Step 4: the orchestrator runs it and expects PASS. Then the **real-size check**, before any UI:
  - copy the user's engine DB into a temp home;
  - call each procedure at 7d, cold;
  - time one live recompute of each watchable view at 7d (the open-bucket `series`, and the whole-query others);
  - record each answer and time in the lane notes;
  - a cold time over 300 ms, or a recompute over 100 ms, stops the plan here and goes to Omri.
- [ ] Step 5: commit `feat(plugin-insights): the engine part answers every Insights number from the log store`.

### Task 4: The frame and Explore

**Files:** `src/plugin-experimental.tsx`, `src/insights-search.ts` (the one address schema, UI spec "Address"),
`src/frame.tsx`, `src/explore/*.tsx`, `src/presets.ts`, `src/rows-collection.ts`, `src/results-collection.ts`. Test:
`test/e2e/explore.e2e.test.tsx`.

**Interfaces:**

- The pages are `ctx.router.pages('insights', () => ['', 'runs', 'runs/$runId', 'explore'])`.
- **The rail lists Overview, Runs and Explore only.** The presets live in Explore's Queries menu (Omri, 2026-12-02).
- **A preset shows only when** its `counts` over the whole retained store is above 0. A page without React has no
  React preset.
- Insights' own presets: Logs, Network, Traces, Vitals, Cost, Slow renders (`kind == "render"`, grouped by `name`,
  sum of `durationMs`), Wasted renders (grouped by `name`, sum of `wasted`), Failed requests, Slow tool calls.
- Rows come from a `queryCollectionOptions({syncMode: 'on-demand'})` collection whose `loadSubset` calls `rows`.
- **The results collection** (`src/results-collection.ts`): one TanStack DB collection per watched `key`, `getKey:
  (row) => row.id`, with a custom `sync` (`begin`, `write`, `commit`, `markReady`, the 0.6.14 API in
  `@tanstack/db` `types.d.ts`): it calls `watch`, writes the rows, applies each `results` event for its key, renews
  every 30 s, and calls `unwatch` in its cleanup. Charts and counts are `useLiveQuery` over it.
- `run` and `event` are `useQuery`.

- [ ] Step 1: tests, journeys per the UI spec's Explore section:
  - pick a preset, commit a chip, get a refusal;
  - switch to Grouped, click a group (it adds `where` and switches to Rows);
  - click a chart bucket (sets `window`; Back widens);
  - Live, and "N new";
  - logging off with stored data (the Callout plus rows);
  - a garbage address reads as the defaults.
- [ ] Step 2: FAIL. Step 3: implement. Step 4: PASS, then the Firefox walk (Global Constraints).
- [ ] Step 5: commit.

### Task 5: The drawer and Go to

The details drawer, per the UI spec "Details drawer", in `src/drawer/*.tsx`, reading `event`. It adds Go to
(`ctx.router.navigate({to: 'message', …})`), Open trace and Copy as JSON, and the field menu actions. Tests extend
`explore.e2e.test.tsx`:

- a row opens the drawer;
- Up and Down move it;
- filtering to a value adds a chip;
- Go to lands at the message (the real `frontend-test-utils` app);
- an unknown `item` shows "This event is no longer in range".

Commit `feat(plugin-insights): the details drawer`.

### Task 6: Overview

Per the UI spec "Overview", from `overview` only. A React card ("Slowest components": name, renders, wasted, time;
a line opens Explore on Slow renders filtered to that name) shows only when `react` is non-empty. Test
`test/e2e/overview.e2e.test.tsx`:

- the tiles, the vitals meters and a plugin card from seeded data;
- no React card on a page without React;
- each click lands on its Explore address.

Commit `feat(plugin-insights): Overview`.

### Task 7: Runs, the run page and the flame graphs

Per the UI spec "Runs" and "Flame graph", from `runs`, `run` and `flame`:

- the flame component wraps `d3-flame-graph`, themed from tokens;
- the run timeline uses `solid-charts` rect marks.

Test `test/e2e/runs.e2e.test.tsx`:

- the list sorts;
- a row opens `runs/<id>`;
- a flame block zooms (`zoom`; Back zooms out);
- an unknown run shows "This run is no longer stored".

Commit `feat(plugin-insights): Runs and the flame graphs`.

### Task 8: Plugins log their events

tanstack (server-function timings and errors, build errors), test-runner (run results) and recorder (activity) each
log wide events with `plugin`, `kind` and `name` from their own package, plus one `QueryPreset` each. Each plugin's
own journey asserts its event in the store. Commit one per plugin.

## Order and gates

- **Order.** Task 1 lands before Task 3. Task 2 runs beside Tasks 1 and 3. After that, one task at a time: 4, 5, 6,
  7, 8.
- **After each task:**
  - I read the full diff;
  - I run the touched packages' tests and their dependents' typecheck;
  - for 4–7, I walk it in Firefox at real size with screenshots and numbers, then show Omri.
- **After 7, before the PR:** the cross-task walk (every page from every entry point), fallow, check-changesets and
  check-test-budget with the per-test account, and the bundle size before and after.

## Decisions taken on Omri's answers today, written into the spec

- `ctx.logs` is the core addition. Insights computes in its own engine part.
- React: exact per-component per-second rollups plus tail-sampled commits (slow or during a tool call kept whole,
  else 1 in 10), captured in the page plugin.
- The rail is Overview, Runs and Explore; presets are in the Queries menu, shown only when they have data.
- Logs are stored unredacted by default, with a "Redact logs" setting (core-fixes lane).

## Answered by Omri (2026-12-02)

- `ctx.logs` goes into the core PR (#1329).
- The old `feat/insights-plugin` branch and worktree are deleted.

## Open for Omri (not built until answered)

1. Component behind a slow request: a service worker sees requests but not the code that made them (see the chat
   answer); vitals only, unless Omri picks otherwise.
2. ~~Cache refresh on a new event~~: answered 2026-12-03, live results as Neon (spec "Revisions 3"). Stays on
   TanStack DB 0.6.14; the 1.0 RC upgrade is a separate, repo-wide decision.
