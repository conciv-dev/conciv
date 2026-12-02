# Insights UI spec (the rewrite)

Status: draft for Omri, 2026-12-02. The view layer of `@conciv/plugin-insights` is deleted and rebuilt from this
document alone. Behaviour and data come from `2026-12-02-insights-plugin-design.md` (including "Data loading:
TanStack DB live queries"). The look comes from the mockups in `assets/2026-12-02-insights/` (`sidebar-v3.html`,
`query-ui-v4.html`, `query-ui-v5.html`).

This spec accounts for every element on screen: which component it is, how it behaves, which state it has, and where
that state lives. **An element this spec doesn't list is not built.** A need the build finds is added here first.

## Why a rewrite

The first build matched the brief's words, not the mockups, and hand-built what the kit already has. Examples:

- **Timestamps:** printed raw, while the kit has `RelativeTime`.
- **The level badge:** a home-made pill, while the kit has `StatusDot`.
- **Field lists:** while the kit has `VirtualJsonTree`.
- **The sidebar:** hand-built, while the kit has `Tabs`.
- **Buttons:** raw `<button>`s instead of `Button`.

It also showed empty views, counts that disagree with their lists, raw JSON in cells, two search boxes, a hidden table
header, and a refetch on every event. Nothing is patched; it is replaced.

## Rules

1. **Kit only.**
   - **Where pieces come from.** Every visible piece is a `@conciv/ui-kit-system` component, an Ark UI component
     wrapped by the kit, a `@tanstack/solid-charts` chart, or `d3-flame-graph`.
   - **How a plugin reaches them.** Through `ctx.ui` and `OpaqueUi.toInternal(ctx.ui)`.
   - **No hand-built controls.** No raw `<button>`, `<input>`, `<select>`, `<table>`, `role=switch`, or hand-rolled
     list, tree, tooltip or popover.
   - **A missing piece.** It becomes a kit addition (and an `InternalUiMembers` entry), as its own commit, listed in
     "Kit additions" below.
2. **Tokens only.**
   - **Classes.** UnoCSS classes from the preset's tokens; no arbitrary values where a token exists. The plugin defines
     no colors, fonts, radii or shadows.
   - **Density.** The kit's `xs` and `sm` sizes.
3. **Ark `Format` for every number, size and time.**
   - **Times:** `RelativeTime` (Ark `Format.RelativeTime`); `Format.Number` with `style: 'unit'` for ms and s.
   - **Money, bytes and big numbers:** `style: 'currency'` for USD; `ByteSize` for bytes; `notation: 'compact'` for
     big counts.
   - **Never.** No `toFixed`, no hand-built unit strings, no raw ISO strings, no raw JSON in a cell.
4. **Data.**
   - **TanStack DB live queries.** Every view reads one live query over the events collection.
   - **Derived values.** Charts, counts, p75 and flame trees are memos over the live rows.
   - **No refetch.** Nothing refetches or invalidates on an event.
5. **State.** Every piece of state has one home, listed in "State" below. A component never keeps a copy of address
   state.
6. **Clicks.**
   - **Charts and flame blocks deep-dive.** A click narrows the range or zooms the flame.
   - **Table rows and log lines open the drawer.**
   - **Blocks and marks.** A chart mark or flame block reaches the drawer only through "Details" in its hover card.
7. **Copy.**
   - **Words.** Plain words and sentence case.
   - **Labels.** Field names become labels ("Duration", not `durationMs`).
   - **Empty states.** An empty state says what fills it and offers its one action.
   - **Errors.** They say what failed and what to do.
8. **Quality floor.**
   - **Keyboard and focus.** Every action works by keyboard; visible focus everywhere.
   - **Motion.** `prefers-reduced-motion` is honoured through the preset's `anim-*`.
   - **Narrow panel.** Below the `@md` container width the rail goes horizontal (kit `Tabs orientation="responsive"`)
     and the toolbar wraps; nothing overflows.
   - **Light and dark.** Both are checked on every page.

## Pages: four, each a TanStack Router route (Omri, 2026-12-02)

Four pages, decided by Omri: Overview, Runs, Explore, and the drawer over any page.

- **Each page is a real route.** It is a TanStack Router route through the core's plugin pages (`ctx.router` pages:
  `/panel/$sessionId/$view/$page`), so Back, links and reopening the tab all work as in Settings.
- **A run is a route too:** `runs/$runId`, a page with a typed path param. This needs the core addition "page
  params" below.
- **Every page reads TanStack DB live queries** (rule 4).

| Page     | Route                             | What it is                                                                                                              |
| -------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Overview | `…/insights` (the first page)     | The landing page: tiles, requests and errors, web vitals, the slowest run, one card per plugin.                         |
| Runs     | `…/insights/runs`                 | The agent's runs.                                                                                                       |
| Run      | `…/insights/runs/$runId`          | One run's timeline and its events.                                                                                      |
| Explore  | `…/insights/explore`              | Every event: query bar, chart, table. Opens on a preset: "Logs", "Network", "Traces", "Vitals", "Cost", one per plugin. |
| (drawer) | `item` in the search, on any page | The details of one item, over the page.                                                                                 |

- **The rail** lists Overview, Runs and Explore, then Explore's built-in presets ("Logs 14", "Network 1.2k",
  "Traces 86", "Vitals", "Cost $1.82") and the plugins ("tanstack 2").
- **A preset entry** is a link to `…/explore` with that preset's search.
- **The selected entry** is the one whose query equals the current search; with a custom query, only "Explore" is
  selected.

## Address (URL)

The view's base is `/panel/$sessionId/@conciv/plugin-insights:insights`, followed by the page path.

| Part      | Where                                       | Type                                                                    | Default (left out of the address when equal)    | Written by                                          | History                                                                               |
| --------- | ------------------------------------------- | ----------------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------- |
| page      | path: ``, `runs`, `runs/<runId>`, `explore` | page id plus an optional run id                                         | `` (Overview)                                   | rail, links, breadcrumb                             | push                                                                                  |
| `sidebar` | search                                      | boolean                                                                 | `true`                                          | rail toggle                                         | push                                                                                  |
| `range`   | search                                      | `15m`, `1h`, `24h`, `7d`                                                | `1h`                                            | range segment                                       | push                                                                                  |
| `session` | search                                      | session id                                                              | all                                             | session select                                      | push                                                                                  |
| `where`   | search                                      | CEL string (one term per chip, joined by `&&`)                          | per preset; none on Explore                     | search box, presets, drawer field menu, group click | push on commit; typing an uncommitted term writes nothing                             |
| `mode`    | search                                      | `rows`, `grouped`                                                       | `rows`                                          | mode segment, group click                           | push                                                                                  |
| `group`   | search                                      | field name                                                              | none                                            | group picker, drawer "Group by"                     | push                                                                                  |
| `measure` | search                                      | `{fn, field}`: count, sum, avg, min, max, p75 or p95 of a numeric field | `count`                                         | chart picker                                        | push                                                                                  |
| `top`     | search                                      | 1–20                                                                    | 5                                               | top picker                                          | push                                                                                  |
| `bucket`  | search                                      | `1m`, `5m`, `1h`, `1d`                                                  | follows the range: 15m→1m, 1h→5m, 24h→1h, 7d→1d | bucket picker                                       | push                                                                                  |
| `sort`    | search                                      | `{field, dir}`                                                          | time, newest first                              | sort picker, table header click                     | push                                                                                  |
| `columns` | search                                      | field names                                                             | per preset                                      | drawer "Add as column", column header menu "Remove" | push                                                                                  |
| `window`  | search                                      | `{from, to}` inside the range                                           | none (the whole range)                          | chart bucket click                                  | push                                                                                  |
| `zoom`    | search                                      | span path (list of names)                                               | none                                            | flame block click, breadcrumb                       | push                                                                                  |
| `item`    | search                                      | event id                                                                | none                                            | row click (opens the drawer)                        | push; closing the drawer goes Back if the drawer opened from this view, else replaces |
| `live`    | search                                      | boolean                                                                 | `true` on the Logs preset, else `false`         | Live switch                                         | replace                                                                               |

Rules:

- **Reading.** Through `ctx.router.search(tab, schema)`; zod, every field `.default()` or `.optional()` and `.catch()`.
- **A bad address** reads as the defaults; it never throws.
- **Who reads it.** One `insights-search.ts` holds the schema. Each component reads the fields it needs from it,
  and none copies them.
- **Opening the tab again** restores the last address (core already does this).
- **A preset** sets `where`, `mode`, `group`, `measure`, `columns` and `live`, and never `range` or `session`.

## State: where each thing lives

| State                                                           | Home                                                                                        |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Everything in the table above                                   | the address                                                                                 |
| Events in the current query                                     | the TanStack DB events collection, keyed by query (range, session, where)                   |
| Rail counts, preset counts                                      | live queries over the same collection (a preset's count runs its CEL over the scope's rows) |
| Chart series, table rows, groups, p75, flame tree, run timeline | memos over the live query                                                                   |
| Attribute suggestions                                           | TanStack Query over `logs.attributes`, keyed by range, session, key and prefix              |
| Saved queries                                                   | the project store (`ctx` project scope), per project                                        |
| Text typed in the search box but not committed                  | the TagsInput's own input value (component)                                                 |
| Menus, selects, hover cards open or closed                      | the Ark component itself                                                                    |
| The drawer's folded attributes, open or closed                  | the kit `VirtualJsonTree` itself                                                            |
| Column widths                                                   | the DataTable (TanStack column sizing), kept per project in the project store               |

There is no other state, and no state machine for view state: the address is the state. Effect is used for the
collection's sync only.

## The frame

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│ [▤]  ● Insights / Explore / Logs            (Live ●)  [15m|1h|24h|7d]  [All sessions ▾] │
├────────────────┬──────────────────────────────────────────────────────────────────┤
│ Overview       │                                                                  │
│ Runs        12 │                                                                  │
│ Explore        │                         page                                     │
│   Logs      14 │                                                                  │
│   Network 1.2k │                                                                  │
│   Traces    86 │                                                                  │
│   Vitals       │                                                                  │
│   Cost   $1.82 │                                                                  │
│ Plugins        │                                                                  │
│   tanstack   2 │                                                                  │
└────────────────┴──────────────────────────────────────────────────────────────────┘
```

| Element          | Component                                                                                                                | Behaviour                                                                          | States                                                                                                               |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Rail toggle      | `IconButton` `icon-sm`, `Tooltip` "Hide sections" / "Show sections"                                                      | toggles `sidebar`                                                                  | pressed while hidden                                                                                                 |
| Live dot         | `StatusDot` (success) before "Insights"                                                                                  | none; shows that the tail is connected                                             | success when connected, dim when not                                                                                 |
| Breadcrumb       | text links: `Insights / <page> [/ <preset or run title>] [/ <zoom path…>]`                                               | each part is a link to that level; the last is plain text                          | the run title cut with `TruncatedText`                                                                               |
| Live             | `Switch` `sm`, label "Live"                                                                                              | shown on Explore only; on: the table follows the tail and keeps the newest in view | off: the rows hold still, and a `Button` ghost `xs` "N new" appears above the table, which scrolls to and shows them |
| Range            | `SegmentGroup` `sm`                                                                                                      | `range`                                                                            |                                                                                                                      |
| Session          | `Select` `sm`: "All sessions", then sessions by title, newest first                                                      | `session`                                                                          | a session with no events in range is still listed                                                                    |
| Rail             | `Tabs orientation="responsive"`; triggers carry an icon, a label and a count (`Format.Number` compact; Cost in currency) | links to pages and presets                                                         | the selected one follows the address; counts load as `—`, never 0                                                    |
| Rail group label | kit section label ("Explore", "Plugins")                                                                                 | none                                                                               |                                                                                                                      |

## Logging off (every page)

When the engine's log level is `off`:

- **With stored data:** every page shows it under a kit `Callout` (tone warn), at the top of the page content:
  "Logging is off, so new events aren't stored." It carries a `Button` ghost `sm` "Turn on logging" that calls
  `ctx.layout.settings('general.logLevel')` (Settings opens with Log level focused).
- **With nothing stored:** the page body is only that callout, centred, with one line under it saying what the page
  shows once logging is on.
- **Other parts of the frame.** Live is disabled, with a `Tooltip` "Turn on logging to follow new events". Rail counts
  still show the stored counts.

## Explore

```
[ level == "error" ✕  service != "conciv-widget" ✕  plugin == "te|                         ]
                                            ┌ "test-runner"   31 ┐
                                            │ "tanstack"      12 │
                                            └ values of plugin   ┘
matches() can't run in the store: use startsWith, endsWith or contains, at 5
[Queries ▾] [Rows|Grouped] [Group: path ▾] [Chart: p95 · duration ▾] [Top 5 ▾] [Every 5m ▾] [Sort: time ↓ ▾]
┌ chart ─────────────────────────────────────────────────────────────────────────────┐
└───────────────────────────────────────────────────────────────────────────────────┘
┌ table (visible header, sortable, resizable, virtualized) ───────────────────────────┐
└───────────────────────────────────────────────────────────────────────────────────┘
```

### Query bar

| Element                    | Component                                                                           | Behaviour                                                                                                                                                                                                          | States                                                                                                                                                     |
| -------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Search box                 | `TagsInput` (kit addition 1) with a caret `Combobox`                                | each chip is one CEL term; Enter commits the typed term (validated with `@conciv/protocol/log-where` before it becomes a chip); Backspace on an empty input selects the last chip, a second Backspace removes it   | **empty:** the placeholder "Filter, e.g. status >= 400"; **typing:** suggestions; **refused:** the term stays typed, not committed, with the message below |
| Suggestions                | the `Combobox` content                                                              | keys first (from `logs.attributes`, with counts), then the values of the key being typed, with counts; Up/Down/Enter                                                                                               | **loading:** the kit `Loader` `xs` in the list; **none:** "No matches in this range"                                                                       |
| Refusal                    | text, danger tone, under the box                                                    | the engine's or validator's message, with its position in the typed term                                                                                                                                           | gone once the term is fixed                                                                                                                                |
| Same text the agent writes | the code font line `conciv logs --where '…' --since 1h`, plus `ClipboardCopyButton` | copies the command                                                                                                                                                                                                 | shown when `where` is set                                                                                                                                  |
| Queries                    | `Menu` `sm`; trigger `Button` ghost `xs` "Queries"                                  | groups: "Insights" (built-in presets), "From plugins" (with the plugin name beside each), "Saved in this project", then "Save this query…"; each item shows its name, its CEL in the code font, and its live count | the count shows `—` until it's known; saved items have "Delete" in a submenu                                                                               |
| Save this query            | `Dialog`: `TextField` "Name", `Button` "Save" (accent), `Button` "Cancel"           | saves `{name, where, mode, group, measure, columns}` to the project store                                                                                                                                          | Save is disabled when the name is empty or taken                                                                                                           |
| Mode                       | `SegmentGroup` `xs`: Rows, Grouped                                                  | `mode`                                                                                                                                                                                                             |                                                                                                                                                            |
| Group                      | `Select` `xs`, trigger "Group: <field>"                                             | `group`; options are the attribute keys in range                                                                                                                                                                   | Grouped only                                                                                                                                               |
| Chart                      | `Select` `xs`, trigger "Chart: <fn> · <field>"                                      | `measure`; first the function (count, sum, avg, min, max, p75, p95), then a numeric field                                                                                                                          | Grouped only; count takes no field                                                                                                                         |
| Top                        | `Select` `xs`, trigger "Top <n>"                                                    | `top`: 3, 5, 10, 20                                                                                                                                                                                                | Grouped only                                                                                                                                               |
| Every                      | `Select` `xs`, trigger "Every <bucket>"                                             | `bucket`                                                                                                                                                                                                           | the default follows the range                                                                                                                              |
| Sort                       | `Select` `xs`, trigger "Sort: <field> ↑/↓"                                          | `sort`; also set by a table header click                                                                                                                                                                           |                                                                                                                                                            |

### Chart

| Mode                      | Shape (`@tanstack/solid-charts`)       | Series                                                            |
| ------------------------- | -------------------------------------- | ----------------------------------------------------------------- |
| Rows, events with a level | bars per bucket, stacked by level      | error (danger), warn (warn), info, debug (the dim tones)          |
| Rows, anything else       | count bars per bucket                  | one, in the accent color                                          |
| Grouped                   | one line per top-N group, of `measure` | the shared series scale (the same colors as the table's swatches) |

- **The axis** spans the whole range (or `window`) at the bucket. An empty bucket is zero, never a gap.
- **The legend** gives each series with its total in range ("error 14 · warn 22").
- **Hover** shows a `HoverCard`: the bucket's time span (`Format.DateTime`), each series with its value in its unit,
  and a "Details" `Button` `xs` that lists the bucket's rows in the drawer.
- **Click a bucket.** It sets `window` to that bucket (push): the table follows, and Back widens again. With `window`
  set, a `Button` ghost `xs` "Whole range" appears above the chart.
- **States:**
  - **loading:** the kit `Loader` in the chart's box, at its height (no jump);
  - **empty:** the box shows "Nothing in this range", plus a "Widen to <next range>" `Button` ghost `xs` when the
    wider range has data.

### Table

The kit `DataTable` is virtualized, with a visible header: click a header to sort, drag its edge to resize. A header's
`Menu` has "Remove column" (for a column added from the drawer).

**Rows mode:** the columns depend on what the rows are.

| Rows are                                                | Columns                                                       |
| ------------------------------------------------------- | ------------------------------------------------------------- |
| log lines (Logs preset, plugin presets, a custom query) | Time · Level · Message · Source                               |
| requests (`kind == "request"`, Network)                 | Time · Method · Path · Status · Duration · Initiator · Source |
| spans (`kind == "span"`, Traces)                        | Time · Name · Duration · Spans · Status · Run                 |
| vitals (`kind == "vital"`, Vitals)                      | Time · Vital · Value · Rating · Page                          |
| runs and cost (`kind == "run"`, Cost)                   | Time · Run · Harness · Tokens · Cost · Duration               |

- **Mixed rows.** When rows have different kinds, the log-line columns are used.
- **Added columns** come after these, in the order they were added.
- **Empty columns.** A column that is empty for every row in the query is not shown.

| Column                                                   | Cell                                                                                                                                                                                             |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Time                                                     | `RelativeTime` within the last 24h ("12 s ago"), the clock time (`Format.DateTime` time) beyond that, plus the date when it isn't today; a `Tooltip` shows the full timestamp to the millisecond |
| Level                                                    | `StatusDot` (error = danger, warn = warn, info and debug = dim) plus the level word                                                                                                              |
| Message                                                  | the event's message text, `TruncatedText`, one line. Without a message: the kind and its main field ("request GET /api/users"). Never JSON                                                       |
| Source                                                   | the plugin or service, dim text                                                                                                                                                                  |
| Method, Path, Name, Run, Vital, Page, Harness, Initiator | text, `TruncatedText`, the code font for paths and names                                                                                                                                         |
| Status                                                   | `Badge` (kit addition 2): neutral for 2xx and 3xx, danger for 4xx and 5xx; "error" or "ok" for spans                                                                                             |
| Duration, Value (ms)                                     | `Format.Number` with a unit (ms under 1s, then s, one decimal)                                                                                                                                   |
| Rating                                                   | `StatusDot` (good = success, needs improvement = warn, poor = danger) plus the word                                                                                                              |
| Spans, Tokens                                            | `Format.Number` compact                                                                                                                                                                          |
| Cost                                                     | `Format.Number` currency USD                                                                                                                                                                     |

**Grouped mode:** a swatch · the group value · Count · `<measure>` · Errors. The last row is
"Other (N <group>s)" with its totals.

**Interactions:**

- **Click a row** in Rows: it opens the drawer (`item`).
- **Click a group** in Grouped: it adds `<group> == <value>` to `where` and switches to Rows (push).
- **Keyboard:** Up and Down move across rows, Enter opens.

**States:**

- **loading:** header plus the kit `Loader` rows (no layout jump);
- **empty:** one line saying what fills it, per preset ("Requests appear here as the page makes them");
- **refused query:** the last good rows, dimmed, under the refusal;
- **Live on:** the newest at the top, without a jump when the user has scrolled down (then "N new" shows).

## Overview

```
[Cost $1.82  412k tokens  ~spark] [Errors 14  ▲9 vs previous hour ~spark] [p95 request 310 ms  ▼40 ms ~spark]
┌ Requests and errors ──────────────────────────────────── 1,284 requests, 31 failed ┐
├ Web vitals ───────────────────────────────────────────────────── localhost:5173, p75 ┤
├ Slowest agent run ──────────────────────────────────────────── fix login bug, 14.2 s ┤
├ tanstack: server functions ─────────────────────────────────────────────── 2 errors ┤
└─────────────────────────────────────────────────────────────────────────────────────┘
```

| Element             | Component                                                                                                                              | Data (live query, over the range and session)    | Click                                               | Empty                                         |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------- | --------------------------------------------- |
| Cost tile           | kit card surface: label, `Format` currency, tokens compact, sparkline (`solid-charts` line, no axis)                                   | the sum of `usage.cost` on runs, per bucket      | Explore, Cost preset                                | "$0, no agent runs"                           |
| Errors tile         | the same; the delta against the previous range of the same length, with ▲ in danger, ▼ in success                                      | error-level events per bucket                    | Explore, `level == "error"`                         | "0" (a real zero)                             |
| p95 request tile    | the same; ▼ in success                                                                                                                 | p95 of request durations per bucket              | Explore, Network preset grouped by path, p95        | "No requests yet"                             |
| Requests and errors | chart card: requests as an area, failed requests as bars                                                                               | requests, and status ≥ 400, per bucket           | a bucket opens Explore (Network) with that `window` | "Requests appear here as the page makes them" |
| Web vitals          | three meters (LCP, INP, CLS; whichever have data, in that order): the value at p75, a bar with the good / poor thresholds and a needle | p75 per vital                                    | Explore, Vitals preset                              | "Vitals appear after the page loads"          |
| Slowest agent run   | the run's flame (`d3-flame-graph`, not zoomable here)                                                                                  | the run with the highest duration, and its spans | the run's page                                      | "Runs appear here when the agent works"       |
| Plugin cards        | one card per plugin with events: its top 5 by duration, with a bar and a value, plus a `Badge` danger with its error count             | the plugin's events                              | a line opens Explore with that plugin and name      | not shown when a plugin has no events         |

Loading: each card shows the kit `Loader` at its own height. No tile shows 0 while it's loading.

## Runs

**The list** (`…/runs`):

- **Columns:** Time · Run (title) · Outcome (`StatusDot` plus a word: completed, failed, stopped) · Duration · Tokens ·
  Cost · Tool calls.
- **Behaviour:** sortable, and a row opens the run.
- **Empty:** "Runs appear here when the agent works".

**A run** (`…/runs/<runId>`):

- **The breadcrumb:** `Insights / Runs / <title>`.
- **Above:** a timeline (`solid-charts` rect marks, x from start to end), with lanes agent, spans (by depth), network,
  logs and tests.
  - **Click a mark:** the axis zooms to the mark (`window`).
  - **Hover a mark:** a `HoverCard` with the name, duration, start and "Details".
- **Below:** the run's events, in the table (log-line columns).
- **An unknown run id:** the empty line "This run is no longer stored", with a link back to Runs.

## Details drawer

A kit `Drawer` from the bottom; the page stays visible and usable above it.

| Part       | Component                                                                                                                                                                                                                                                                 | Content                                                                                                                                                                              |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Header     | `StatusDot`, the title (`TruncatedText`), `Badge` (status or outcome), the close `IconButton`                                                                                                                                                                             | the title is the message, or the span, request or vital name                                                                                                                         |
| Key fields | label and value rows                                                                                                                                                                                                                                                      | Time (full, `Format.DateTime`), Kind, Duration, Parent span, Session (its title), Tool call (the tool and its input, short), Request (method, path, status), Error (message, danger) |
| Field menu | a `Menu` on each row, opened by its `IconButton` `icon-xs` (shown on hover and focus)                                                                                                                                                                                     | Filter to this value · Exclude this value · Group by <key> · Add as column · Copy value                                                                                              |
| Attributes | `VirtualJsonTree`, folded                                                                                                                                                                                                                                                 | every other field                                                                                                                                                                    |
| Footer     | `Button` accent "Go to" (opens the chat at the spot; disabled, with a `Tooltip` "This event has no spot in the chat", when there is none) · `Button` "Open trace" (when it has a trace id: Explore, Traces preset, `traceId == …`) · `ClipboardCopyButton` "Copy as JSON" |                                                                                                                                                                                      |

**Behaviour:**

- **Open:** `item` is in the address; Escape or the close button removes it.
- **Up and Down** in the table move the drawer to the next row.
- **An unknown `item`** (out of range, or deleted): the drawer shows "This event is no longer in range", with
  "Widen to 7d".

## Flame graph (Explore's Traces preset, Overview, a run)

- **Library.** `d3-flame-graph`, themed from tokens: blocks colored by status (error is the danger tone), text in the
  code font.
- **Data.** The span-path tree, a memo over the live span rows.
- **The root** is "All runs" when the spans belong to agent runs, else "All traces".
- **A block** shows "name · total" when it fits, and only its color when it doesn't.
- **Hover:** a `HoverCard` with the name, total time, share of the parent, count and "Details" (the slowest span with
  that path, in the drawer).
- **Click:** zooms to the block (`zoom`, push); the breadcrumb shows the path, and the table below filters to spans
  under it. Back zooms out.
- **Keyboard:** Tab through the blocks, Enter zooms, Escape zooms out a level.

## Kit additions

Each is its own commit in the kit, with a story, plus an `InternalUiMembers` entry where plugins need it.

1. **`TagsInput`** with a controlled input value, delimiter "none", and a hosted `Combobox`. In progress, in the kit
   lane.
2. **`Badge`** (small pill: neutral, success, warn, danger), unless the kit already has one under another name.
3. **`DataTable`:**
   - column resizing (65c8b7a759, moves to core);
   - a visible header in the dense size (reverts the screen-reader-only header of c6f88bfe77);
   - a header menu slot;
   - Up/Down/Enter row navigation, if not there.
4. **`Tabs orientation="responsive"`:** done (256d6f2b70).
5. **Core: page params.** A plugin page can declare typed path params (`runs/$runId`), read reactively and set by
   `pages.set`, through TanStack Router (not hand-parsed). An unknown or missing param falls back as an unknown page
   does.
6. **Exposing `HoverCard`, `ClipboardCopyButton`, `RelativeTime`, `VirtualJsonTree`, `Format`** to plugins through
   `InternalUiMembers`, if not exposed already.

## Kept from the current plugin, everything else deleted

- **Kept:**
  - `where-terms.ts` (CEL term helpers);
  - `insights-search.ts`, reshaped to the address table above;
  - `format.ts`, only where Ark `Format` can't do it;
  - the presets' data, moved to the `QueryPreset` registry;
  - `plugin-experimental.tsx`'s registration.
- **Deleted:**
  - every `.tsx` view;
  - `insights-machine.ts` and `insights-driver.ts` (the address is the state now);
  - `insights-queries.ts`, `section-queries.ts` and `live-tail.tsx` (replaced by the collection);
  - the hand-built chart wrappers, replaced by thin `solid-charts` components themed from tokens.
- **Tests:** they are rewritten as journeys over this spec: one `describe` per page, plus the drawer and the query bar.

## How it's built and checked

- **The builder** first loads the skills `frontend-design:frontend-design`, `dataviz`, `emil-design-eng`,
  `fixing-accessibility`, the TanStack DB skill (from `intent list`), and
  `@tanstack/router-core#search-params`. Then it reads every kit component it uses, and the Ark docs in `_ref/ark`.
- **The order:**
  1. the kit additions;
  2. the collection and its live queries;
  3. the frame;
  4. Explore;
  5. the drawer;
  6. Overview;
  7. Runs;
  8. the flame.
- **After each page,** the builder takes screenshots (light and dark, wide and narrow panel), lists every difference
  from the mockup and from this spec, and reports them.
- **Fable checks by using it.**
  - **The walk.** Every page and state in Firefox, with real data on the dev server.
  - **Counts.** Every rail count is checked against its list.
  - **Critique.** An `impeccable:critique` and `impeccable:audit` pass runs.
  - **Timing.** Any interaction that blocks for more than 50ms in Firefox is a defect.
  - **Then Omri.** Only then does it go to him.
