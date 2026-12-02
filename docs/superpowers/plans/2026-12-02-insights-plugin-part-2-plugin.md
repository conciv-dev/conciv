# Insights, Part 2: The Plugin Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The built-in Insights plugin and its tab, plus the event logging in tanstack, test-runner and recorder, as
one PR on top of Part 1 merged.

**Architecture:** `@conciv/plugin-insights` is a normal plugin, as the spec says (decided by Omri 2026-12-02): its browser
part is `src/plugin-experimental.tsx` built by `experimental()`, it is not in `packages/app/src/builtins.ts`, and it
never imports a `@conciv/ui-kit-*` package. It draws the kit's `Drawer` and `DataTable` through the opaque internal UI,
`OpaqueUi.toInternal(ctx.ui)` from `@internal/frontend-app-api` (Part 1 adds both to `InternalUiMembers`), as recorder
and whiteboard use `BasicTool`. The charts (TanStack Charts, d3-flame-graph) are Insights-only and live in the plugin.
Capture lives in the page plugin (Part 1 Task 8); the tab reads Part 1's `logs.query` and `logs.attributes`.

**Tech Stack:** Solid, `@tanstack/solid-charts` 1.5.0, `d3-flame-graph` 5.0.0, `web-vitals` 6.2.3, ui-kit-system
(`Drawer`, `DataTable` and the rest), solid-query, UnoCSS preset.

**Spec:** `docs/superpowers/specs/2026-12-02-insights-plugin-design.md`. Read it with this plan. Layout reference:
`docs/superpowers/specs/assets/2026-12-02-insights/` (match it).

**Starts from:** `main` with Part 1 (`2026-12-02-insights-plugin-part-1-core.md`) merged. No core change happens in
this PR; a core gap found here goes back to Omri, not into this branch.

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

1. **Logging off with history stored**: the tab shows stored rows plus the notice, never an empty screen. Test in
   Task 3.
2. **Pages the user did not let the agent touch**: network and vitals with no running tool call carry no
   `toolCallId`; a cross-origin resource without `Timing-Allow-Origin` shows "unknown", not a failure. Test in Task 1.
3. **Panel popped out**: one fetch makes one row, not one per window. Test in Task 1.
4. **A plugin with host failures only**: no sidebar entry. Test in Task 3.
5. **Big windows in the tab**: 7d with tens of thousands of rows stays responsive (grouped queries only, raw rows
   paged). Test in Task 4.

## Done checklist

The plugin PR is done only when every line is true and was checked by the orchestrator in the real product:

- [ ] `@conciv/plugin-insights` is a normal plugin (experimental bundle, internal UI for Drawer/DataTable, no ui-kit import); its tab opens from the pane's
      status bar.
- [ ] Page network (Resource Timing) and web vitals (LCP, INP, CLS, FCP, TTFB with attribution) arrive in
      `log_events` from page load on, tagged with the running call when there is one.
- [ ] The tab: closeable remembered sidebar; Overview lands first; Runs (with the run timeline and per-run flame
      chart), Network, Traces (aggregated flame graph), Logs (Live), Vitals, Cost, one entry per plugin with events.
- [ ] Every mark, flame block, row and log line opens the Drawer with all fields, attribute actions (filter, exclude,
      group by, add column, copy), Go to, Open trace (when it has a trace id), Copy as JSON.
- [ ] tanstack, test-runner and recorder log their events with the shared fields and appear under Plugins.
- [ ] Charts, the flame graph, `web-vitals` and the table load lazily: the widget's initial bundle does not grow by
      more than the Insights entry itself (`pnpm conciv-bundle-size` before and after, numbers in the PR body).
- [ ] Every new screen looked at by the orchestrator in Chromium and Firefox, conciv and terminal skins, light and
      dark, sidebar open and closed, empty, loading, error and logging-off states; screenshots kept in the lane notes.
- [ ] `turbo run test --filter` green for every touched package; `typecheck`; `pnpm lint`; `pnpm format`;
      `pnpm exec fallow audit --changed-since main` shows nothing introduced; a changeset naming `@conciv/app` and
      `@conciv/plugin-insights`; test budgets raised only with the per-test account in the PR body.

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
- No Insights code in core, defaults or app; no other plugin's code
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
- No sunburst, no ECharts, no `flame-chart-js`, no Grafana or Pyroscope components.
- No copying code from `_ref/sentry` (FSL-1.1); ideas only.

- No change to any core package (protocol, backend-_, cli, frontend-_, ui-kit-*, frontend-plugin-api, client).

---

### Task 1: The Insights built-in (capture now lives in the page plugin, Part 1 Task 8)

**Files:**

- Create: `packages/plugins/insights/` with `turbo gen package --args plugin insights "The conciv Insights plugin:
  logs, spans, network, vitals and plugin events in one tab." browser install`, then reshape to a built-in like
  `page`: `src/builtins.ts`, `src/insights.tsx` (setup), `src/capture.ts`
- Modify: `packages/app/src/builtins.ts` (add `...insightsBuiltins`), `packages/app/package.json`
- Test: `packages/plugins/insights/test/e2e/capture.e2e.test.tsx`

**Interfaces:**

- Consumes: `Page.running` (Part 1, Task 8), evlog `log` (the widget's instance, bundled).
- Produces: request events `{plugin:'page', kind:'request', name: url path, path, initiator, status|null,
  durationMs, transferSize, sessionId?, toolCallId?}`; vital events `{plugin:'page', kind:'vital', name:
  'LCP'|'INP'|'CLS'|'FCP'|'TTFB', value, rating, target (attribution selector), sessionId?, toolCallId?}`.
  `status` is `null` when the browser gives `0`. Observers start in setup and stop on dispose; `web-vitals` loads by
  dynamic import. Only the instance whose window is the host page captures; the pop-out window does not.

- [ ] **Step 1: Failing test** (real engine through `createEngine`, `renderTestApp` with the built-in): a `fetch` from
      the host page lands in `logs.query({filters:[{field:'kind',op:'=',value:'request'}]})` with its path and a
      numeric `durationMs`; a fetch made while a gated page call runs carries that `toolCallId`; one made after carries
      none; a cross-origin image without `Timing-Allow-Origin` has `status: null`; with the panel popped out, one fetch makes
      exactly one row. A click on the host page produces an
      `INP` or `FCP` vital row.
- [ ] **Step 2–4:** FAIL, implement, PASS. **Step 5: Commit** `feat(plugin-insights): capture page network and web
  vitals`.

### Task 2: Chart, FlameGraph, KpiTile, VitalsMeter

**Files:**

- Create: `packages/plugins/insights/src/charts/chart.tsx`, `flame-graph.tsx`, `kpi-tile.tsx`, `vitals-meter.tsx`,
  and their stories
- Modify: `packages/plugins/insights/package.json` (`@tanstack/solid-charts`, `d3-flame-graph`, `web-vitals` via
  the catalog; add to `pnpm-workspace.yaml` catalog)
- Test: `packages/plugins/insights/test/e2e/charts.e2e.test.tsx`

**Interfaces:**

- Produces: `Chart(props: {definition: ChartDefinition, label: string, height: number, onSelect?: (datum) => void})`
  reading token colours and fonts from the host element's computed custom properties once per skin change;
  `FlameGraph(props: {root: FlameNode, label: string, onSelect: (node: FlameNode) => void})` with
  `FlameNode = {name: string, value: number, children: FlameNode[], spanIds: string[]}`; `KpiTile(props: {label,
  value, delta?, trend: number[], tone?: 'ok'|'warn'|'danger'})`; `VitalsMeter(props: {name, value, good: number,
  poor: number, unit})` with LCP 2500/4000 ms, INP 200/500 ms, CLS 0.1/0.25, FCP 1800/3000 ms, TTFB 800/1800 ms.
  Each is loaded with `lazy()` from the section that uses it.

- [ ] **Step 1: Failing tests**: a `FlameGraph` labelled "Where time goes" exposes each frame as a button named
      "<name>, <value> ms" and clicking one calls `onSelect` with it; a `Chart` with `onSelect` exposes its marks to the
      keyboard and Enter selects; a `VitalsMeter` for INP 280 reads "INP 280 ms, needs improvement".
- [ ] **Step 2–4:** FAIL, implement, PASS. **Step 5: Commit** `feat(plugin-insights): themed charts and flame graph`.

### Task 3: The tab shell and Overview

**Files:**

- Create: `packages/plugins/insights/src/tab/insights-tab.tsx`, `sidebar.tsx`, `header.tsx`, `overview.tsx`,
  `queries.ts` (solid-query hooks over `logs.query` / `logs.attributes` / `sessions.list`)
- Test: `packages/plugins/insights/test/e2e/insights-tab.e2e.test.tsx`

**Interfaces:**

- Consumes: `logs.query`/`logs.attributes` (Part 1, Tasks 1-2), `Drawer`/`DataTable` (Part 1, Task 7), the Task 2 components.
- Produces: the `Panel` registration (`ctx.add(Panel, ...)`) titled "Insights"; in-tab section state in the plugin's
  store (`section`, `sidebarOpen`, `range`, `sessionId`), remembered per project. Sidebar plugin entries = loaded
  plugins (the plugin list) that have events with a `kind` in the window.

- Empty and off states (Omri, 2026-12-02): every section with no rows shows a designed empty state (the kit's
  existing empty-state parts, the section's icon, one line saying what appears here and what produces it). With logging
  off and no stored rows, the empty state says "Logging is off" with a "Turn on logging" link that opens Settings ›
  General with the Log level row focused; with logging off and stored rows, the rows show under a `Callout` carrying the
  same link.

- [ ] **Step 1: Failing test** `describe('the Insights tab')`: the user opens Insights from the status bar and sees
      the Overview heading, KPI tiles for Cost, Errors and p95 request with values from seeded events, the vitals meters
      and the slowest run; a host failure log with `plugin: 'tanstack'` and no `kind` makes no sidebar entry; closes the
      sidebar with "Close sidebar", reloads, and it stays closed; with logging off the
      callout "Logging is off" with a link "Turn on in Settings" shows above stored data.
- [ ] **Step 2–4:** FAIL, implement, PASS. **Step 5: Commit** `feat(plugin-insights): the tab, sidebar and Overview`.

### Task 4: Sections, the drawer and Go to

**Files:**

- Create: `packages/plugins/insights/src/tab/sections/{runs,run-timeline,network,traces,logs,vitals,cost,plugin}.tsx`,
  `query-toolbar.tsx`, `details-drawer.tsx`
- Test: `packages/plugins/insights/test/e2e/insights-sections.e2e.test.tsx`

**Interfaces:**

- Consumes: everything above; `Page.running` not needed here.
- Produces: one query state per section `{mode:'rows'|'grouped', filters, groupBy, measure, topN, bucket, order}`;
  the drawer's actions: Go to builds `/panel/$sessionId/at/$messageId/{-$toolCallId}` (exact when the item has
  `toolCallId` and its run's `messageId`; "around here" = the last `run` event in that session starting before the
  item); Open trace switches to Runs at that trace; attribute actions edit the section's query state.

- [ ] **Step 1: Failing test** `describe('finding the request that failed')`: in Network the user switches to
      Grouped, groups by path, sees `/_server/getUser` first by p95, clicks it, the drawer "POST /_server/getUser"
      opens, "Filter to this value" adds the chip `path = /_server/getUser`, "Go to" opens the chat with the tool call
      `page.click` current. `describe('reading one run')`: Runs, a run, the flame block `getUser` opens the drawer with its
      parent and tool call. `describe('where time goes')`: Traces shows the flame graph with `CodeModeJob.execute`.
      `describe('live logs')`: with Live on, a new event appears without reload.
- [ ] **Step 2–4:** FAIL, implement, PASS. **Step 5: Commit** `feat(plugin-insights): sections, details and Go to`.

### Task 5: Plugins log their events

**Files:**

- Modify: `packages/plugins/tanstack/src/serverfn-trace.ts` (timing and error events), the build error path in
  `packages/plugins/tanstack/src`; `packages/plugins/test-runner/src/run.ts` (one `kind:'count'` event per
  finished test run: `name` the runner, `passed`, `failed`, `durationMs`); `packages/plugins/recorder/src` flush path
  (`kind:'count'`, bytes, events)
- Test: each plugin's existing e2e or it journey, one assertion each that the event lands in `logs.query`

**Interfaces:**

- Consumes: the shared field names (Global Constraints). Each event sets `plugin` to the plugin id.

- [ ] **Step 1: Failing assertions** in each plugin's journey. **Step 2–4:** FAIL, implement, PASS.
- [ ] **Step 5: Commit** per plugin: `feat(plugin-<id>): log events Insights shows`.

### Task 6: Plugin PR close

- [ ] **Step 1:** Changeset naming `@conciv/app`, `@conciv/plugin-insights` and each touched plugin.
- [ ] **Step 2:** `pnpm exec fallow audit --changed-since main --format json`: nothing introduced.
- [ ] **Step 3:** `pnpm conciv-bundle-size` before (main) and after; the widget's initial chunk grows only by the
      Insights entry.
- [ ] **Step 4:** Test budgets: list every new test case per package with the existing test checked against it; raise
      only survivors.
- [ ] **Step 5:** The orchestrator walks the Done checklist in the real product and keeps the screenshots.
- [ ] **Step 6:** Omri opens or asks for the PR; nothing is pushed before that.
