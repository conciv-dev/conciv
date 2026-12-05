# Insights details: what a click shows, the same way for every row

Status: design for review. Nothing is built until it is agreed.

## The rule

Every row Insights shows opens the same way: a click, Enter or Space on a log, run or session row, whether in a list or inside another details view. The row's details open in **a drawer over the list**, the kit Drawer that `ctx.ui.Drawer` already renders, contained in the section.

- **It opens small.** About half the section's height, so the list stays readable above it and the row you opened stays in view. Drag the handle up to read long details at full height (the kit Drawer's snap points: half and full).
- **It closes on a click outside.** A click on the list or the dimmed area closes it, and so do Escape and the close button. Focus returns to the row that opened it. A click on another row in the visible list closes the drawer and opens that row's details instead.
- **The scrim dims the list evenly.** The sticky table header is dimmed like the rows, not turned into a grey band. The sheet uses the panel's surface.

Today logs and sessions open a drawer that covers the whole list and shows a dump of fields, and runs open nothing. All three become the one drawer below.

Details link to each other: a log names its session, a run names its session, and a session lists its runs and its errors. Following a link changes the drawer's content and never opens a second drawer. The header then shows a back step ("‹ Error log › Fix the checkout"), and Back walks the steps one at a time. Closing the drawer drops them all.

## Anatomy (the same for log, run and session)

The panel is about 480px wide; every wireframe is drawn at that width.

```
┌────────────────────────────────────────────────────┐
│ Error log                             ↑  ↓  ⋯  ✕  │  1 header
├────────────────────────────────────────────────────┤
│ ● Error · Widget · 2 min ago                       │  2 status line
│ Upload of cart.png failed after 2 attempts         │  3 title
│                                                    │
│ ┌ facts ─────────────────────────────────────────┐ │  4 facts
│ │ Time         Dec 5, 11:20:31.042               │ │
│ │ Service      widget                            │ │
│ │ Session      Fix the checkout  ›               │ │
│ │ Duration     249 ms                            │ │
│ └────────────────────────────────────────────────┘ │
│                                                    │
│ Error                                              │  5 sections
│ ┌────────────────────────────────────────────────┐ │
│ │ TypeError: Failed to fetch                     │ │
│ │   at upload (cart.ts:42)                       │ │
│ └────────────────────────────────────────────────┘ │
│ Data                                    Copy JSON  │
│ ▸ { file: "cart.png", attempt: 2 }                 │
└────────────────────────────────────────────────────┘
```

1. **Header**:
   - Above it, the drawer's drag handle.
   - On the left, only after following a link inside the drawer: a back step naming the previous details ("‹ Error log"), then the current one's short name. With no steps, the left shows the current details' short name alone.
   - On the right, Previous and Next icon buttons that step to the neighbouring row of the list you came from without going back. They are disabled at the ends. ArrowUp and ArrowDown do the same while focus is in the header.
   - Then a ⋯ menu with the row's secondary actions (copy id, copy as JSON), and Close.
   - The header stays pinned while the body scrolls.
2. **Status line**: the state, where it came from and when, one line in `text-chat-sm text-chat-text-2`. It starts with the kit `StatusDot` in the level's or status's tone. Time is `RelativeTime`, with the exact time in its tooltip.
3. **Title**: what the row is, in `text-chat-lg text-chat-text-hi`. It wraps up to three lines, then truncates with the rest in a tooltip. It never repeats in the facts.
4. **Facts**: a label/value list, sans text, labels in `text-chat-text-3` on the left at a fixed width, values in `text-chat-text` on the right.
   - Mono is used only for ids, URLs and code.
   - Numbers are `tabular-nums`.
   - Facts with no value are left out, and so are zeros that mean "nothing happened" (cost $0.00 and 0 tokens on a session that never ran).
   - An id gets a copy button on hover and focus.
   - A fact that is another row (Session) is a link that opens it, marked with ›.
5. **Sections**:
   - Each section has a small heading (`text-chat-sm font-medium`) and holds one kind of content: an error block, a table of related rows, a JSON tree, or a usage breakdown.
   - Sections with nothing in them are left out. The one exception is the section the view exists for (a session's runs), which shows an `Empty` instead.
   - A related table is the same Insights `Table`, and its rows open the same way.

## What each kind shows

### Log

| Part        | Content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Path        | "Logs › <Level> log"                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Status line | level dot and level · Widget or Engine · relative time. If the row stands for repeats, "· logged 3 times"                                                                                                                                                                                                                                                                                                                                                                                                         |
| Title       | the message (the `msg` of a JSON message, as the list shows it)                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Facts       | Time (exact, with milliseconds) · Service · Environment · Session (link) · Request id (mono, copy) · Tool call (when the log came from an agent tool call, `data.toolCallId`)                                                                                                                                                                                                                                                                                                                                     |
| Sections    | **Error**: the error text in a danger block, the stack in mono under it. **Request**: for a request log, method, path or URL (mono), status with its tone, duration, initiator and size, as facts. **Web vital**: for a vital, the metric, its value, its rating dot and the page. **Data**: the remaining `data` keys as the JSON tree, collapsed past the first level, with Copy JSON. **Around this time**: up to 10 logs from the same source within 5 seconds either side, as a table, with this one marked. |
| Actions     | Copy log as JSON · Copy id · "Show only this message" (sets the search to this message and goes back to the list)                                                                                                                                                                                                                                                                                                                                                                                                 |

### Run

Runs are clickable for the first time.

| Part        | Content                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Path        | "Runs › <Status> run"                                                                                                                                                                                                                                                                                                                                                                                                            |
| Status line | status dot and status · harness · relative start time · duration                                                                                                                                                                                                                                                                                                                                                                 |
| Title       | the session's title, or "Untitled session"                                                                                                                                                                                                                                                                                                                                                                                       |
| Facts       | Model (mono) · Session (link) · Started (exact) · Finished (exact) · Turns                                                                                                                                                                                                                                                                                                                                                       |
| Sections    | **Error**: a failed run's error and error code in a danger block. **Usage**: four stats in a row (Cost, Input tokens, Output tokens, Cache read), then context used as a progress bar (context tokens of context window) when both are known; only stats with a value. **Logs during this run**: the session's logs between start and finish, as the Logs table, errors first, with an `Empty` that says so when there are none. |
| Actions     | Open the session in chat · Copy run id                                                                                                                                                                                                                                                                                                                                                                                           |

### Session

| Part        | Content                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Path        | "Sessions › <title>"                                                                                                                                                                                                                                                                                                                                                                     |
| Status line | running dot and "Running", or "Last run 5 min ago" · harness · model                                                                                                                                                                                                                                                                                                                     |
| Title       | the session's title, or "Untitled session"                                                                                                                                                                                                                                                                                                                                               |
| Facts       | Created · Last active · Session id (mono, copy)                                                                                                                                                                                                                                                                                                                                          |
| Sections    | **Totals**, only when it has run: stats in a row (Runs, Failed, Cost, Tokens). **Runs**: the session's runs as the Runs table, newest first, Load more. When there are none, an `Empty` with title "No runs yet", description "This session has not run the agent.", and "Open in chat" as the action. **Errors**: the session's error and fatal logs, the latest 10, as the Logs table. |
| Actions     | **Open in chat** (a visible button at the top right of the title, not in the menu: it is the main thing a session leads to) · Copy session id                                                                                                                                                                                                                                            |

## The lists, in the same pass

- **Sessions** shows a session that has run, or the one the user is in. A titled session with no run and no cost is noise and is left out. Columns: Title (with the running dot), Last run, Runs, Cost. Harness moves into the details. An empty cell shows an en dash in `text-chat-text-3`, never blank.
- **Runs**: unchanged columns. The summary line above the table stays.
- **Every empty list** is the kit `Empty` (spec: `empty-state.md`): centred in the section under the filters, with an icon for the place. With no filters it says what fills the place; with filters set it names them and offers Clear filters.

## The Overview, in the same pass

- An empty chart keeps its height and frame and shows an `Empty` inside, as `empty-state.md` says.
- Every tile drills down: Cost and Runs go to Runs; Failed runs goes to Runs filtered to Failed; Errors goes to Logs filtered to Error and Fatal. Each uses the Overview's range.
- A bar in "Errors by service" goes to Logs filtered to that service and to Error and Fatal.
- A tile with nothing in the range draws a flat muted baseline, so the four tiles keep one shape.

## Parts it is built from

From the kit and `ctx.ui`, as they are:

- `Button` and `IconButton` (Back, Previous, Next, Open in chat), `Menu` (⋯), `Tooltip`
- `StatusDot`, `RelativeTime`, `Chip` (status in a crumb when needed), `Callout` tone danger (the error block)
- `Code` (stack and URL), `Json` (data), `CopyButton` (ids), `Progress` (context used)
- `Loader`, `ScrollArea` (the body under the pinned header)

New, and why. Checked against Ark UI's own list (its MCP, 64 Solid components): Ark has no empty state, label/value list or stat, so these are kit parts styled on our tokens, as Chakra builds its DataList and Stat on top of Ark. The Ark parts the kit does not wrap yet (Accordion, Toggle Group, Pagination, Steps, Tree View, Format) are not needed here: Load more covers paging and `Intl` formats the numbers.

| Part       | Where                                   | Why                                                                                                                                                                                                                                              |
| ---------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `Empty`    | kit + `ctx.ui.Empty` (`empty-state.md`) | requested; every empty place                                                                                                                                                                                                                     |
| `DataList` | kit, and the internal `ui` for Insights | the label/value facts. Today it is `Fields` in the plugin, the mono dump in the screenshot. Compound: `Root` (orientation horizontal or vertical), `Item`, `Label`, `Value`. Used here, and by every settings or details panel that lists facts. |
| `Stat`     | kit, and the internal `ui` for Insights | a number with its label and an optional trend. The Overview tiles, a session's totals and a run's usage are the same thing drawn three ways today. Compound: `Root`, `Label`, `Value`, `Help`, optional trend slot.                              |

`DataList` and `Stat` follow Chakra's anatomy, which is built on Ark (shadcn has neither), in Solid, on Ark's `ark` factory with `asChild`:

- `DataList.Root` is a `<dl>`, with `orientation` set to `horizontal` (label beside value, the default) or `vertical`. `DataList.Item` is a `<div>` holding `DataList.ItemLabel` (`<dt>`) and `DataList.ItemValue` (`<dd>`).
- `Stat.Root` is a `<dl>`. `Stat.Label` is a `<dt>`, and `Stat.ValueText` is a `<dd>` with tabular numbers. `Stat.ValueUnit` is a `<span>` inside the value, `Stat.HelpText` a `<span>`, and `Stat.UpIndicator`/`Stat.DownIndicator` are trend marks with their own text for screen readers. `Stat.Group` lays several out in a row.

The details view itself (header, status line, title, sections) stays in the Insights plugin: one component, `Details`, used by all three kinds. If a second plugin needs the same view, it moves to the kit then, not before.

## Keyboard and focus

- Opening details moves focus into the drawer, on its title. Escape, Close or a click outside returns focus to the row that opened it. The back step moves focus to the previous details' title.
- Previous and Next keep focus on themselves, so you can step through rows by pressing one repeatedly.
- The drawer's body is one scroll area. Its header never scrolls away. The drawer traps focus while open (`trapFocus`).
- Every link fact and every related row is a real focusable element with a name.

## How it is proven

- **The e2e journey** (already one per plugin) walks one path through all three kinds:
  1. open an error log;
  2. follow its session;
  3. open a run from the session;
  4. step back twice to the log, then click the list outside the drawer, which closes it with focus on the log row;
  5. reopen it and step with Next.
- **The it test** is unchanged.
- No new test cases.
- **Before the PR**, every state is screenshotted at 480px in light and dark, and I review each one myself: each list empty, filtered empty, loading and full; each kind of details, with and without every optional section.
