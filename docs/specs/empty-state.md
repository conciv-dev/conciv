# Empty state: one compound component for every "nothing here"

## Why

Every surface draws its own empty state. Insights draws a grey line of text at the top of the table ("No runs in the last 24 hours."). The whiteboard inbox draws a bold line over a muted one. The recorder has its own `RecorderNotice`, the test runner a bare status paragraph, and the chat pane a hand-styled headline. Nothing matches, and none of them tells the user what the place is for or what to do next.

The model is shadcn's Empty (https://ui.shadcn.com/docs/components/base/empty): one compound component with an icon tile, a title, a description and actions, centred in the space it is given.

## The kit component: `Empty` in `@conciv/ui-kit-system`

File: `packages/ui-kit-system/src/empty.tsx`, exported from the package index next to `Callout`. It follows `callout.tsx` in shape: plain Solid parts in one object, each a semantic element with its props spread, `data-scope="empty"` and `data-part="<part>"`, and `class` merged last.

```tsx
export const Empty = {Root, Header, Media, Title, Description, Content}
```

| Part          | Element | Role in the layout                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Root`        | `div`   | Fills the space it is given and centres its content on both axes: a column that grows (`flex-1`, `min-h-0`), centred, `text-center`, with generous padding. It is not a card: no border and no fill by default. It enters with the preset's `anim-rise`.                                                                                                                                                                                                                                                                                 |
| `Header`      | `div`   | A centred column holding Media, Title and Description, with a narrow max width so the description wraps into a readable block (about 20rem).                                                                                                                                                                                                                                                                                                                                                                                              |
| `Media`       | `div`   | `variant?: 'icon' \| 'default'`. `'icon'` (the default) is a square tile: about 2.5rem, `rounded-chat-surface-md`, `bg-chat-fill` with a `border-chat-line` border, the icon inside at 20px in `text-chat-text-2`. `'default'` is bare, for an illustration or an avatar. The tile is `aria-hidden`: the title carries the meaning.                                                                                                                                                                                                       |
| `Title`       | `p`     | `text-chat-md`, `font-medium`, `text-chat-text-hi`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `Description` | `div`   | `text-chat-sm`, `text-chat-text-3`, relaxed leading; a link inside it is underlined in `text-chat-text-2`.                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `Content`     | `div`   | The actions: a centred row that wraps, small gap. Buttons are the kit `Button`, `size="small"`.                                                                                                                                                                                                                                                                                                                                                                                                                                          |

Spacing: Media sits a little above the title (gap ≈ 0.75rem). Title and description are tight (≈ 0.25rem). Header to Content is ≈ 1rem. Use the preset's tokens only: no arbitrary values where a token exists, no new CSS files.

No `size` prop: a drawer or a section uses the same component, and it centres in whatever height it gets. Root is a `region` labelled by its Title (see Agent coverage), not a live region: the surface that loads it already announces loading.

A story (`empty.stories.tsx`) shows the icon tile with a title, description and one action, then the bare media variant. Its play function checks what a user reads: the title, the description and the action button by role.

## Agent coverage (every new kit part)

Every component added to the kit is covered by the agent layer (`useMachine` from `@conciv/ui-kit-system/agent`), as the existing ones are. That holds for `Empty` here and for `DataList` and `Stat` (`insights-details.md`).

- **Every part a person can act on is a machine-backed kit part that registers itself:**
  - `Button` or `Anchor` for Empty's actions, a Stat that drills down, and a DataList value that links to another row;
  - `CopyButton` for an id;
  - `Collapsible` for a long value.
- No new kit part renders a raw `<button>`, `<a href>` or `onClick` element, so nothing on screen is something a person can press and the agent cannot.
- **The agent can tell where an action sits.** Empty's Root is a labelled place: `role="region"`, with `aria-labelledby` pointing at its Title. So "Clear filters" is found within "No logs match these filters", and an agent reading the panel can tell an empty place from a broken one. DataList and Stat are static content the agent reads as text, like a Callout. Their links and copy buttons are registered through the parts above.
- **Proof:** the kit's agent journey (`packages/ui-kit-system/test/e2e/agent.e2e.test.tsx`) gains the steps where an agent finds an empty place by its title and presses its action. The app hears the press once, as from a person, with the agent as the source. These steps fold into an existing describe if one fits; otherwise the PR accounts for the new case under the test budget rules.

## The plugin API: `ctx.ui.Empty`

Plugins draw with `ctx.ui`, so the public `Ui` (`packages/frontend-plugin-api/src/host-apis.ts`) gains `Empty`, built in `packages/frontend-app-api/src/plugin/ui.tsx` from the kit parts the way `Callout` is:

```ts
export interface UiEmptyProps {
  readonly title: string
  readonly icon?: JSX.Element
  readonly description?: JSX.Element
  readonly children?: JSX.Element
  readonly class?: string
}
```

- `icon` goes into `Media` (icon variant). A plugin passes `<ctx.ui.Icon name="…" />`.
- `description` goes into `Description`, shown only when given.
- `children` are the actions, in `Content`, shown only when given.

It carries the same TSDoc as its neighbours, with an example:

```tsx
<ctx.ui.Empty icon={<ctx.ui.Icon name="search" />} title="No logs match these filters" description="Try a wider time range or fewer levels.">
  <ctx.ui.Button size="small" variant="neutral" onClick={clear}>Clear filters</ctx.ui.Button>
</ctx.ui.Empty>
```

Icons come from the existing app icon catalog (`packages/frontend-plugin-api/src/icon-name.ts`). Nothing is added to the catalog.

## Every empty state moves onto it

| Where                                                                             | Today                                                                         | After                                                                                                                                                                                                                                              |
| --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Whiteboard inbox, no comments (`packages/plugins/whiteboard/src/inbox.tsx`)       | bold line over a muted line                                                   | `ctx.ui.Empty`, icon `message-square-plus`, title "No comments yet", description "Comment on a page element from the composer to leave one."                                                                                                      |
| Whiteboard inbox, search matches nothing                                          | muted line                                                                    | `ctx.ui.Empty`, icon `search`, title "No comments match “{query}”".                                                                                                                                                                                 |
| Recorder, no recording (`packages/plugins/recorder/src/panel-view.tsx`)           | `RecorderNotice`                                                              | `ctx.ui.Empty`, icon `clapperboard`, title "No recording yet", description "Interact with the page first."                                                                                                                                          |
| Recorder, nothing to replay (`recording-card.tsx`)                                | `RecorderNotice`                                                              | `ctx.ui.Empty`, icon `clapperboard`, title "Nothing to replay in this recording". Drop `RecorderNotice` if nothing else uses it.                                                                                                                   |
| Test runner idle (`packages/plugins/test-runner/src/plugin-experimental.tsx`, `tests-panel.tsx`) | status paragraph "No test run yet"                              | `ctx.ui.Empty`, icon `flask-conical`, title "No test run yet", description saying how a run starts (from the agent or the run control the panel already has). Keep the `role="status"` live region the panel uses for run progress if it is on the same element. |
| Chat pane, new session (`packages/frontend-defaults/src/pane/chat-pane.tsx` `EmptyState`) | hand-styled headline with arbitrary values, starters below              | kit `Empty.Root` / `Empty.Header` / `Empty.Title` (the headline) / `Empty.Content` (the starters, kept as they are, one per row, with their stagger, `ownComposer` ref and `data-agent-confirm`). No media. The arbitrary `text-[1.125rem] tracking-[-0.015em]` go. |

Left alone, because they are list feedback inside a popover rather than an empty place: `ComboboxSelect`'s `emptyText`, the session selector's "No sessions match", and the harness model selector's "No models match".

Insights (#1399) adopts it in its own branch once this lands:

- **Tables** (`NoRows` and `Empty` in `loaded.tsx`): an empty Logs, Runs or Sessions table is an `Empty` that fills the section under the filters, not a grey line at the top. The icon names the place (`file-text` logs, `list-checks` runs, `message-square` sessions). With no filters set, the title says nothing happened in the range, and the description says what fills it ("Runs appear here when the agent works in this project."). When filters are set, the icon is `search`, the title is "No runs match these filters", and the action is Clear filters.
- **Overview charts**: an empty chart keeps its chart's height and frame and shows an `Empty` inside, so the page keeps its dashboard shape instead of collapsing to sentences. The frame is a dashed `border-chat-line` rectangle at `CHART_HEIGHT`, through `class` on the Root. It holds the chart's icon (`sparkles` cost, `list-checks` runs, `circle-alert` errors), a short title ("No cost yet") and the range sentence as the description.
- **Overview tiles**: a tile with nothing in the range draws a flat, muted baseline where the trend line goes, not blank space, so all four tiles share one height and rhythm.
- **Overview quiet state** ("Nothing happened in …" with "Show last 7 days"): an `Empty` with icon `inbox` and the button as its action.
- **Session details**: "No runs yet." becomes an `Empty` in the drawer, icon `list-checks`, title "No runs yet", description "This session has not run the agent.".

### Insights details: views, not drawers (session and log)

The session details drawer reads as unfinished. It covers the list, the scrim turns the sticky table header into a grey band, the facts repeat the row in mono, and the empty runs float as one sentence. The fix is structural, done in the Insights branch in a separate design pass after this PR:

- **A session or a log opens as a view inside its tab, not a drawer.** The view replaces the list in the section and has a back control ("← Sessions") at the top. Escape and back return to the list with the opened row focused and the scroll position kept. The view state already holds `opened`; the section renders the list or the details from it. Nothing is routed.
- **The title is the thing, not the kind of thing.** The session view's heading is the session's title (or "Untitled session"), and the log view's is the log's message. The facts under it do not repeat the title.
- **A details view leads somewhere.** The session view has "Open in chat", which switches the widget to that session. The log view of a log that carries a session id links to that session's view.
- **The Sessions list shows sessions worth seeing.** A row with no run carries no cost, harness or last run, so it is left out unless it is the session the user is in.
- **Facts read as facts.** The label and value grid uses the sans text face. Mono is only for ids and raw values (session id, request id, URLs). Numbers are `tabular-nums`. Empty facts are left out, as now. The session's state (running or last run, with relative time) sits right under the heading as a status line with the kit `StatusDot`.
- **No zero noise.** A session that never ran shows no cost and no tokens row: `$0.00` and `0 in · 0 out` say nothing. A table cell with no value shows an en dash in `text-chat-text-3`, not blank space.
- **One surface.** The sheet uses the panel's surface (`bg-chat-panel`), not a grey that clashes with it.
- **Sections are named.** Under the facts, a "Runs" heading (`text-chat-sm`, `font-medium`) over the runs table, or the `Empty` above when there are none. The log drawer's parsed data sits under a "Data" heading.

## Tests

No new test case and no budget raised. Every moved empty state keeps its words, so the existing journeys that read them (whiteboard inbox, recorder, test runner, chat pane) keep proving them, now through the shared component. Where a journey matched a text that changes (the recorder's sentence splits into a title and a description), the assertion is updated to the new text.

## Screenshots

The PR carries before and after screenshots of each moved surface, and of the story.
