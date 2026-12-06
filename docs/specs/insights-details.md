# Insights details: what a click shows, the same way for every row

Status: agreed and built in #1399.

## The rule

Every row Insights shows opens the same way: a click, Enter or Space on a log, run or session row, whether in a list or inside another details view. The row's details open in **a drawer over the list**, the kit Drawer that `ctx.ui.Drawer` already renders, contained in the section.

- **It opens small.** About half the section's height, so the list stays readable above it and the row you opened stays in view. Drag the handle up to read long details at full height (the kit Drawer's snap points: half and full).
- **It closes on a click outside.** A click on the filters, the table header or the empty list area closes it, and so do Escape and the close button. Focus returns to the row that opened it. A click on another row in the visible list does not close it: the drawer stays open and shows that row's details, in one click (Insights keeps it open through the kit Drawer's `onInteractOutside`).
- **Half is half the section, not the window.** zag measures a fractional snap point against the window. The kit's contained Drawer reads a fraction as a fraction of its container instead, and follows the container when it resizes, open or closed.
- **No scrim.** The drawer is non-modal: the list under it stays live and clickable. So nothing dims the list or changes its background when the drawer opens. The kit draws no backdrop colour for a contained, non-modal Drawer. The sheet uses the panel's surface with `chat-fill-soft` laid over it, so in dark mode it reads one step lighter than the list under it, as a popover reads above the page. Its rounded top edge and border also set it apart. The overlay is drawn under the sheet's content, so text and controls keep their own colours, and only a contained, non-modal Drawer gets it.
- **Opening, following a link or focusing inside it never moves the list.** The list section does not scroll when focus moves into the drawer, and the drawer stays at its snap point until the user drags it.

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
   - Above it, the drawer's drag handle, kept small as shadcn's: a 12px strip at the sheet's top with the bar at its bottom edge, then 8px to the header row, and 8px from the header row to the body's first line. The chrome above the first detail line is about 60px (it was about 95px: a 44px handle strip and 16px body padding), so at half height the details, not the header, fill the sheet. The handle is a cue, not the drag target: the whole sheet drags. While the sheet is dragged, its content follows the sheet's edge on every frame: dragging up from half shows more details as the sheet rises, never an empty area that fills in on release.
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

New:

- **`Empty`**, in the kit and as `ctx.ui.Empty` (`empty-state.md`): every empty place.
- **`DataList` and `Stat`, in the Insights plugin** (`src/data-list.tsx`, `src/stat.tsx`), not the kit. Ark has no label/value list or stat to build them on, and Insights is their only user. They move to the kit when a second plugin needs them. Both follow Chakra's anatomy in Solid:
  - `DataList.Root` is a `<dl>`, `Item` holds `ItemLabel` (`<dt>`) and `ItemValue` (`<dd>`).
  - `Stat.Root` is a `<dl>`, `Label` a `<dt>`, `ValueText` a `<dd>` with tabular numbers, plus `ValueUnit`, `HelpText`, and a trend mark with its own screen-reader text.
- **Every row of a DataList is the same height, whatever it holds.** A row with a copy button or a link is no taller than a row of plain text, so the space between rows is identical down the list.
  - The kit version failed this: with rows stacked in a flex column, the row with a copy button was 24px tall against 18px for text rows. The pitch between rows was then 32px, then 26px.
  - The fix is a grid: `Root` is `grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2`, each `Item` spans both columns as a subgrid with `items-center` and a minimum height equal to an inline control (`min-h-7`), and the label column sizes to the widest label.
  - It is proven by measurement before the PR: every row top and height in a list that mixes text, a link and a copy button, with one pitch for all rows.
- **The same rule holds for Stat:** stats in a row share one top, and a stat with help text does not push its value off the others' line.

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
