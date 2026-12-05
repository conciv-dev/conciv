# Empty state: one compound component for every "nothing here"

## Why

Every surface draws its own empty state. Insights draws a grey line of text at the top of the table ("No runs in the last 24 hours."). The whiteboard inbox draws a bold line over a muted one. The recorder has its own `RecorderNotice`, the test runner a bare status paragraph, and the chat pane a hand-styled headline. Nothing matches, and none of them tells the user what the place is for or what to do next.

The model is shadcn's Empty (https://ui.shadcn.com/docs/components/base/empty): one compound component with an icon tile, a title, a description and actions, centred in the space it is given.

## The kit component: `Empty` in `@conciv/ui-kit-system`

File: `packages/ui-kit-system/src/empty.tsx`, exported from the package index next to `Callout`. It is shadcn's Empty (https://ui.shadcn.com/docs/components/base/empty) in Solid, with the same parts, the same elements, the same `data-slot` names and the same Media `variant` (`default` | `icon`), styled with our tokens. Each part is built on Ark's `ark` factory (`@ark-ui/solid/factory`, `ark.div`), so it takes `asChild` like every Ark part. Its props are spread, and `class` is merged last. The parts sit in one object, as `Callout` does.

```tsx
export const Empty = {Root, Header, Media, Title, Description, Content}
```

| Part          | Element | Role in the layout                                                                                                                                                                                                                                                                                                                  |
| ------------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Root`        | `div`   | Fills the space it is given and centres its content on both axes: a column that grows (`flex-1`, `min-h-0`), centred, `text-center`, with generous padding. It is not a card: no border and no fill by default. It enters with the preset's `anim-rise`.                                                                            |
| `Header`      | `div`   | A centred column holding Media, Title and Description, with a narrow max width so the description wraps into a readable block (about 20rem).                                                                                                                                                                                        |
| `Media`       | `div`   | `variant?: 'icon' \| 'default'`. `'icon'` (the default) is a square tile: about 2.5rem, `rounded-chat-surface-md`, `bg-chat-fill` with a `border-chat-line` border, the icon inside at 20px in `text-chat-text-2`. `'default'` is bare, for an illustration or an avatar. The tile is `aria-hidden`: the title carries the meaning. |
| `Title`       | `p`     | `text-chat-md`, `font-medium`, `text-chat-text-hi`.                                                                                                                                                                                                                                                                                 |
| `Description` | `div`   | `text-chat-sm`, `text-chat-text-3`, relaxed leading; a link inside it is underlined in `text-chat-text-2`.                                                                                                                                                                                                                          |
| `Content`     | `div`   | The actions: a centred row that wraps, small gap. Buttons are the kit `Button`, `size="small"`.                                                                                                                                                                                                                                     |

Spacing: Media sits a little above the title (gap ≈ 0.75rem). Title and description are tight (≈ 0.25rem). Header to Content is ≈ 1rem. Use the preset's tokens only: no arbitrary values where a token exists, no new CSS files.

No `size` prop: a drawer or a section uses the same component, and it centres in whatever height it gets. Accessibility is exactly shadcn's: plain elements with `data-slot` (`empty`, `empty-header`, `empty-icon`, `empty-title`, `empty-description`, `empty-content`) and no ARIA role. The Title is text, Media is decoration, and the actions are real buttons that name themselves.

A story (`empty.stories.tsx`) shows the icon tile with a title, description and one action, then the bare media variant. Its play function checks what a user reads: the title, the description and the action button by role.

## Agent coverage (every new kit part)

Every component added to the kit is covered by the agent layer (`useMachine` from `@conciv/ui-kit-system/agent`), as the existing ones are. That holds for `Empty` here.

- **Every part a person can act on is a machine-backed kit part that registers itself:**
  - `Button` or `Anchor` for Empty's actions;
  - `CopyButton` for an id;
  - `Collapsible` for a long value.
- No new kit part renders a raw `<button>`, `<a href>` or `onClick` element, so nothing on screen is something a person can press and the agent cannot.
- **The agent reaches every action.** Empty is static content the agent reads as text, like a Callout. Their actions, links and copy buttons are the registered parts above, so an agent finds "Clear filters" by its name and presses it.
- **Proof:** the kit's agent journey (`packages/ui-kit-system/test/e2e/agent.e2e.test.tsx`) gains the steps where an agent finds an empty state's action by its name and presses it. The app hears the press once, as from a person, with the agent as the source. These steps fold into an existing describe if one fits; otherwise the PR accounts for the new case under the test budget rules.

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
<ctx.ui.Empty
  icon={<ctx.ui.Icon name="search" />}
  title="No logs match these filters"
  description="Try a wider time range or fewer levels."
>
  <ctx.ui.Button size="small" variant="neutral" onClick={clear}>
    Clear filters
  </ctx.ui.Button>
</ctx.ui.Empty>
```

Icons come from the existing app icon catalog (`packages/frontend-plugin-api/src/icon-name.ts`). Nothing is added to the catalog.

## Every empty state moves onto it

| Where                                                                                            | Today                                                      | After                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------ | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Whiteboard inbox, no comments (`packages/plugins/whiteboard/src/inbox.tsx`)                      | bold line over a muted line                                | `ctx.ui.Empty`, icon `message-square-plus`, title "No comments yet", description "Comment on a page element from the composer to leave one."                                                                                                                        |
| Whiteboard inbox, search matches nothing                                                         | muted line                                                 | `ctx.ui.Empty`, icon `search`, title "No comments match “{query}”".                                                                                                                                                                                                 |
| Recorder, no recording (`packages/plugins/recorder/src/panel-view.tsx`)                          | `RecorderNotice`                                           | `ctx.ui.Empty`, icon `clapperboard`, title "No recording yet", description "Interact with the page first."                                                                                                                                                          |
| Recorder, nothing to replay (`recording-card.tsx`)                                               | `RecorderNotice`                                           | `ctx.ui.Empty`, icon `clapperboard`, title "Nothing to replay in this recording". Drop `RecorderNotice` if nothing else uses it.                                                                                                                                    |
| Test runner idle (`packages/plugins/test-runner/src/plugin-experimental.tsx`, `tests-panel.tsx`) | status paragraph "No test run yet"                         | `ctx.ui.Empty`, icon `flask-conical`, title "No test run yet", description saying how a run starts (from the agent or the run control the panel already has). Keep the `role="status"` live region the panel uses for run progress if it is on the same element.    |
| Chat pane, new session (`packages/frontend-defaults/src/pane/chat-pane.tsx` `EmptyState`)        | hand-styled headline with arbitrary values, starters below | kit `Empty.Root` / `Empty.Header` / `Empty.Title` (the headline) / `Empty.Content` (the starters, kept as they are, one per row, with their stagger, `ownComposer` ref and `data-agent-confirm`). No media. The arbitrary `text-[1.125rem] tracking-[-0.015em]` go. |

Left alone, because they are list feedback inside a popover rather than an empty place: `ComboboxSelect`'s `emptyText`, the session selector's "No sessions match", and the harness model selector's "No models match".

Insights (#1399) adopts it in its own branch once this lands:

- **Tables** (`NoRows` and `Empty` in `loaded.tsx`): an empty Logs, Runs or Sessions table is an `Empty` that fills the section under the filters, not a grey line at the top. The icon names the place (`file-text` logs, `list-checks` runs, `message-square` sessions). With no filters set, the title says nothing happened in the range, and the description says what fills it ("Runs appear here when the agent works in this project."). When filters are set, the icon is `search`, the title is "No runs match these filters", and the action is Clear filters.
- **Overview charts**: an empty chart keeps its chart's height and frame and shows an `Empty` inside, so the page keeps its dashboard shape instead of collapsing to sentences. The frame is a dashed `border-chat-line` rectangle at `CHART_HEIGHT`, through `class` on the Root. It holds the chart's icon (`sparkles` cost, `list-checks` runs, `circle-alert` errors), a short title ("No cost yet") and the range sentence as the description.
- **Overview tiles**: a tile with nothing in the range draws a flat, muted baseline where the trend line goes, not blank space, so all four tiles share one height and rhythm.
- **Overview quiet state** ("Nothing happened in …" with "Show last 7 days"): an `Empty` with icon `inbox` and the button as its action.
- **Session details**: "No runs yet." becomes an `Empty` in the drawer, icon `list-checks`, title "No runs yet", description "This session has not run the agent.".

### Insights details

The details drawer is redesigned in `insights-details.md`: a smaller drawer over the list that closes on a click outside, the same for logs, runs and sessions, with the content each kind needs.

## Loading without a flash

Status: proposed, waiting for the maintainer's yes.

An empty state is often preceded by a loading state, and a loader that appears for 80ms and then vanishes is a flash of its own. The router sets the rule for route changes (`defaultPendingMs: 300`, `defaultPendingMinMs: 500` in `packages/frontend-defaults/src/router.tsx`): show nothing for the first 300ms, and once a loader is shown, keep it for at least 500ms.

The router cannot cover a load inside a component. It waits only on what a route match waits on (a loader, `beforeLoad`, the lazy chunk). A plugin's own query starts after its view's route has resolved, and a plugin cannot add a loader to its route without plugin routing, which is out of scope. So the rule moves to the one place every in-component load already passes through: the Suspense boundary.

- **A kit `Suspense`**, a drop-in for Solid's with the same `fallback` and `children`.
  - **Delay:** the fallback does not show unless loading lasts longer than 300ms.
  - **Minimum:** once shown, the fallback stays at least 500ms. Content that resolves sooner mounts underneath, the fallback stays on top until 500ms, then goes.
  - **Timing:** TanStack Pacer (already shipped), with no timers or signals in components.
- **One constant:** `PENDING = {ms: 300, minMs: 500}` is exported from the kit. The router config and the kit `Suspense` both read it, so they never drift apart.
- **Default fallback:** an `Empty` whose media holds the kit `Loader`, titled "Loading". Loading, empty and error then sit in the same centred spot. A boundary passes its own fallback when it has better words ("Loading recording…").
- **Everywhere, enforced:**
  - Every `<Suspense>` in the repo moves to the kit's. Today there are 19, including the plugin host's boundary around every plugin render (`host.tsx`, `render.tsx`), so every plugin gets the behaviour with no code.
  - A lint rule (`conciv/no-solid-suspense`) refuses `Suspense` from `solid-js` outside the kit.
  - Plugins that want their own boundary use `ctx.ui.Suspense`.
- **One way to wait:** a component waits on data by reading it inside a boundary, which solid-query and resources already do. A hand-rolled `isPending ? <Loading/> : …` branch is replaced by that read. The recorder's panel and card are the first: their `isPending` switches go. Insights' `Loaded` already works this way.
- **Proof:**
  - The kit's tests extend with fake timers: a load under 300ms never shows the fallback, and a fallback shown at 300ms stays until 800ms.
  - The plugin host's existing journey proves a plugin panel loads through the boundary.
  - Steps fold into existing describes; anything new is accounted for under the budget rules.

## Tests

No new test case and no budget raised. Every moved empty state keeps its words, so the existing journeys that read them (whiteboard inbox, recorder, test runner, chat pane) keep proving them, now through the shared component. Where a journey matched a text that changes (the recorder's sentence splits into a title and a description), the assertion is updated to the new text.

## Screenshots

The PR carries before and after screenshots of each moved surface, and of the story.
