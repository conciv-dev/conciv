# Title bar status: grouped status icons in the address bar, and a centred address

Status: approved design (mockup), not yet implemented. Agreed with Omri on 2026-12-09.
Mockup: `~/Public/web/aidx-mockups/titlebar-stack/index.html` (served locally, GSAP, built on a real panel screenshot).
Related: FIR-128 (the address bar shrinks to a strip on scroll). The two specs share the address bar and must agree.

## Problem

A standing notice sits in the page flow above the panel header and pushes the whole panel down when it appears.
"The agent can inspect conciv" is the visible case: while Settings › Advanced › "Let the agent inspect conciv" is
on, it never goes away, and the toolbar, the address bar and the content all move down by its height.

- `packages/frontend-defaults/src/shell/panel-notices.tsx:7-20`: `PanelNotices` renders the engine notices and,
  when `preferences.stored().inspectable`, a `StandingNotice` with `widgetErrors.CONCIV_INSPECTABLE.message`.
- `packages/frontend-defaults/src/routes/panel.tsx:101`: `<PanelNotices />` is rendered in flow inside
  `PanelClip`, above the `<Outlet />`.
- `packages/frontend-defaults/src/shell/notices.tsx:113`: `StandingNotice`, an in-flow `p-2.5` box.
- `packages/frontend-defaults/src/shell/engine-notice.tsx:60-68` (`EngineOutdatedNotice`) and `:120-165`
  (`EngineLockedNotice`, with a "Log in" link) use the same in-flow box.

The two other engine notices are already overlays and do not shift the layout: `EngineStaleNotice`
(`engine-notice.tsx:29-58`, a persistent toast) and `EngineUnreachableNotice` (`:90-118`, a persistent toast with
Retry).

There is also no place where a plugin can show a state like this. The only status surface,
`Slot` at `session.status` (`packages/frontend-plugin-api/src/registries.ts:374`), takes a render function, so
every plugin draws its own look (`packages/plugins/tanstack/src/plugin-experimental.tsx:42`).

## Solution

1. A new data-only registry, `TitlebarItem`, in `@conciv/frontend-plugin-api`, in opencode's shape.
2. The host draws every registered item as one **status group** in the address bar, right after the connection dot.
   Nothing is ever inserted into the page flow.
3. Core shows its own states (inspect, engine locked, engine outdated) as `TitlebarItem` values built in the host,
   merged with the plugins' items. `PanelNotices` and its in-flow slot are deleted.
4. The address text is **centred** in the bar, Safari style, so items at either side never move it.

## The API: `TitlebarItem`

Modelled on opencode's `TitlebarItem` (`_ref/opencode/packages/plugin/src/gui/registries.ts:600-616`, registered at
`:1018`) and its host (`_ref/opencode/packages/app/src/runtime/plugin/titlebar-items.tsx`). Our plugin API is a fork of
theirs (same `SlotMap`, same docs), so the same name and core fields let a plugin port as is.

```ts
export type TitlebarItem = {
  readonly id: string
  readonly label: string
  readonly icon: IconName
  readonly tone?: ComposerPillTone
  readonly title?: string
  readonly busy?: boolean
} & (
  | {readonly run?: () => void}
  | {readonly action: {readonly label: string; readonly run: () => void}}
)

export const TitlebarItem = Registry.define<TitlebarItem>('titlebar-item')
```

- A plugin registers one reactive function per item: `ctx.add(TitlebarItem, () => item | undefined)`. The getter
  form already exists (`packages/frontend-plugin-api/src/core.ts:173`). Every field is computed from the same
  reactive read; `undefined` hides the item.
- `tone` reuses `ComposerPillTone` (`registries.ts:272`, `'success' | 'warning' | 'danger'`); the host's tone
  colors already exist for pills (`packages/frontend-defaults/src/pane/plugin-composer-pills.tsx:18`).
- `icon` is an `IconName` (`registries.ts:19`); `eye`, `lock` and `triangle-alert` exist
  (`packages/frontend-plugin-api/src/icon-name.ts:33,52,91`).
- `label` is the one text: the circle's accessible name and the card's text. There is no separate description.
- `run`: clicking the icon runs it. `action`: the icon opens its card, and the card's button (with `action.label`)
  runs it. The union makes the two exclusive, so no field is ever silently ignored. Opencode has `run` only; `action`
  is our addition for items whose click must not act directly.
- `title` is the accessible name when it differs from `label`, as in opencode. `busy` shows the item as working.
- No render function. The host owns every pixel, so a plugin cannot make it look different from core's items.
- Document the registry in the plugin API docs with an example, like its neighbours.

## The status group (host)

The address bar (`packages/frontend-defaults/src/shell/address-bar.tsx`, mounted at
`packages/frontend-defaults/src/shell/session-header.tsx:325`) gets the group between the connection dot
(`SiteInfo`) and the address text.

**Look.** Every item is a bare icon in its tone color, the same size and hover background as the address bar's
other icon buttons (`SITE`, `RENAME_BUTTON` in `address-bar.tsx`). No discs, no avatar look.

**Order.** `danger`, then `warning`, then `success` / no tone; ties keep registration order.

**At rest (grouped).** All items share one slot. The first item is on top; the next two peek out behind it,
offset a few px and dimmed; a small count badge shows the number of items when there is more than one. The group's
width is fixed whatever the count.

**Hover or focus (dealt out).** The icons deal out into a row of normal icon buttons with a short spring and a small
stagger. The row floats over the start of the address text on a backdrop of the bar's color that fades out at its
right edge, so the text is covered, never pushed. The count badge folds away.

**One item's card.** Resting on an icon for about 200ms opens its card under it: the icon in its tone and the
`label`, plus the `action` button for an `action` item. Moving to the next icon glides the same card across instead
of closing and reopening it (see "The gliding hover card" below). Clicking a `run` item runs it.

**Leave.** After a short pause the icons fold back into the slot in reverse order and the badge returns.

**Touch.** A tap deals the group out; a tap on an icon opens its card (an `action` item) or runs it (a `run` item).

**Keyboard.** Tab into the group deals it out and opens the focused item's card; Left and Right move between icons;
Enter or Space activate; Escape folds the group back.

**Reduced motion.** No dealing or sliding; the row and the card appear and disappear without movement.

**No items.** No group; the address bar looks as today.

**State.** The group's state (rest or dealt out) is a pure transition `(state, event) => state`; the leave pause
lives in its runner (`createTimer` from `@solid-primitives/timer`, as `tooltip-group.tsx` uses it), not in the
transition. Which item's card is shown is the hover card's own `triggerValue`; the group does not keep a copy.

**Animation, mapped from the mockup's GSAP to our code.** No GSAP or other new dependency in the product.

| Mockup (GSAP) | Product |
|---|---|
| deal out / fold, `back.out` overshoot | `element.animate` with the kit's `springEasing({duration, bounce})` (`packages/ui-kit-system/src/tooltip-motion.ts:195`), exported from the kit's barrel by this change instead of copying its formula into `lib/morph.ts` |
| `stagger` | the `delay` option of each icon's `element.animate` |
| reversing mid-way (`killTweensOf`, tween from the current spot) | read the current `translate`, cancel, animate from there, as `TooltipGroup` does (`liveGeometry` + `cancelAnimations`, `tooltip-group.tsx:145-166`) |
| hover dwell, leave pause | the hover card's own `openDelay` / `closeDelay`; the group's leave pause in its runner |
| reduced motion | `prefersReducedMotion()` (`ui-kit-system.tsx:98`) |
| card sliding between icons | "The gliding hover card", below |

## The gliding hover card (`ui-kit-system`, requested by Omri on 2026-12-09)

The kit's `HoverCard` (`packages/ui-kit-system/src/hover-card.tsx`) gains several triggers sharing one card, and the
card glides between them. The idea is copied from zag's navigation menu, the one Ark component built for a panel that
moves between triggers; the component itself is not used, because it is a navigation landmark of links and these are
states with actions.

What zag's navigation menu does (`@zag-js/navigation-menu` 1.47.0):

- It keeps the active trigger's `value` and the `previousValue` (`navigation-menu.machine.mjs:38`, `:175-190`).
- It computes the viewport's position from the active trigger's rect and the content's size, aligned and clamped
  to the screen (`setViewportPosition`, `navigation-menu.machine.mjs:321-374`), and the content's size with a
  `ResizeObserver` on the active content (`:215-221`).
- It writes both as CSS variables on the viewport, `--viewport-x`, `--viewport-y`, `--viewport-width`,
  `--viewport-height` (`navigation-menu.connect.mjs:338-346`). The glide itself is a plain CSS transition on
  `translate`, `width` and `height` that reads those variables, so it is interruptible for free.
- It turns the transition off for the first open, `transition: none` while `value && !previousValue`
  (`navigation-menu.connect.mjs:24`, `:339`), so a card that opens from closed appears in place instead of sliding
  from its last spot.
- It marks the entering and leaving content with `data-motion` = `from-start` / `from-end` / `to-start` /
  `to-end`, from the two triggers' order (`setMotionAttr`, `navigation-menu.dom.mjs:57-86`), so the content swap
  slides in the direction of travel; the old content stays until its exit finishes (`exitcomplete`,
  `navigation-menu.machine.mjs:196-209`).

How the hover card gets the same:

- **Triggers with a value.** zag's hover card already supports several triggers: each `Trigger` takes `value`
  (Ark's `HoverCard.Trigger` takes zag's `TriggerProps`, `@ark-ui/solid/dist/components/hover-card/index.d.ts:70`;
  `@zag-js/hover-card` `hover-card.types.d.ts:107-112`). The machine keeps `triggerValue`, anchors to the active
  trigger (`getActiveTriggerEl`, `hover-card.machine.mjs:243`, `:287`) and, while open, moving to another trigger
  sets the value and repositions without closing (`hover-card.machine.mjs:60`, `:213-216`). The kit wrapper today
  takes one `trigger` prop; it exposes `HoverCard.Trigger` with `value` instead, and the content reads
  `triggerValue` to render the active item.
- **Position as variables, glide as a transition.** zag's popper already writes the position as variables:
  `--x` / `--y` on the positioner, with `transform: translate3d(var(--x, 0), var(--y, -100vh), 0)`
  (`@zag-js/popper` `get-placement.mjs:280`, `get-styles.mjs:41`). The hover card adds a transition on the
  positioner's `transform` with the spring easing, so a reposition glides.
- **Size as variables.** Like the navigation menu, a `ResizeObserver` on the active content sets
  `--card-width` / `--card-height` on the content box, and the box transitions `width` / `height`, so a short label
  and a label with a button resize smoothly while gliding.
- **No glide on first open.** The transition is off while the card opens from closed (the navigation menu's
  `preventTransition`), so only moves between triggers glide.
- **Swap direction.** The entering and leaving item content get `data-motion` from the triggers' order, the same
  four values as the navigation menu, and slide with the kit's existing `swapIn` / `swapOut`
  (`tooltip-motion.ts:81-98`); the leaving content stays until its animation ends.
- **Reduced motion.** No transition and no swap slide.
- **Parts.** The single-trigger `HoverCard` stays as it is for its two users (`pane/context-tracker.tsx`,
  `composer/connected-agents.tsx`). The new parts are `HoverCardGroup.Root`, `HoverCardGroup.Trigger` (`value`),
  `HoverCardGroup.Content` (renders `(value) => JSX.Element` for the active trigger) and `useHoverCardGroup()`
  (`{value, open(value), close()}`, for a touch tap, which zag's hover card ignores: `hover-card.connect.mjs:58`).
- Keep the wrapper's agent `OPEN` guard (`hover-card.tsx:15-37`).
- A story for several triggers sharing one card, next to the existing `hover-card.stories.tsx`.

## The centred address (host)

**At rest** the address bar shows only the current page (the address's last part, `HERE` in `address-bar.tsx`),
centred on the whole bar, not on the space between the side items. Its maximum width is the bar's width minus twice
the wider side, so it stays truly centred; it truncates at the end. The parent path (`PATH`) is not shown at rest.

**On focus** (click or Tab) the text slides left to the input's start, the bar shows its focus ring, and the input
holds the full address with everything selected from the start, caret scrolled to the beginning. The combobox's
first-click select already exists (`selectOnFirstClick` in `address-bar.tsx`); this adds the movement and the
centred rest position. On blur, Escape or Enter, it slides back to the centre.

**Rename** (the pencil) shows the parent and the editable name as today (`NameField`), left aligned.

FIR-128's strip keeps the dot and the address's last part; with this change that last part is centred in the strip
too.

## Core's items (host)

Core's items are `TitlebarItem` values built by a hook in the host, `useCoreTitlebarItems()`, and the group shows
them with the plugins' items, sorted together by tone. They are not a shell builtin: a plugin setup runs under
`PluginRoot` (`routes/__root.tsx:234`), above the panel, so it cannot reach the panel's composer focus
(`PanelComposerFocusContext`, provided by `shell/panel-focus-trap.tsx`), which the locked item needs.

| id | shown when | icon | tone | label | click |
|---|---|---|---|---|---|
| `inspect` | `ctx.app.inspectable()` (`core.ts:30`; host `host-apis.tsx:344`) | `eye` | `warning` | `widgetErrors.CONCIV_INSPECTABLE.message` | `run`: open Settings › Advanced (`/panel/$sessionId/settings/advanced`) |
| `engine-locked` | `reachability.locked()` and a login exists (`engine-notice.tsx:120-127`) | `lock` | `warning` | `lockedMessage(…)` | `action` "Log in": the login route (`engine-notice.tsx:136-149`) |
| `engine-outdated` | the engine is older than the widget (`engine-notice.tsx:85-88`) | `triangle-alert` | `danger` | `ENGINE_OUTDATED_MESSAGE` | none |

**Locked keeps its focus behaviour.** Today, when the engine locks while the composer has focus, focus moves to
"Log in", and after logging in it returns to the composer (`engine-notice.tsx:128-165`; asserted in
`test/e2e/shell.e2e.test.tsx:770`). With the item: focus moves to the lock icon (which deals the group out and opens
its card with the "Log in" button), and after logging in it returns to the composer.

`EngineStaleNotice` and `EngineUnreachableNotice` stay persistent toasts: they are overlays already, so they shift
nothing, and the quick view and the pop-out mount them too (`routes/quick.lazy.tsx:234`,
`routes/pip.$sessionId.lazy.tsx:88`), where there is no address bar.

Delete `PanelNotices` (the panel route mounts the two toast notices directly, which render nothing in flow),
`EngineOutdatedNotice` and `EngineLockedNotice`. `StandingNotice` stays (`pane/chat-pane.tsx:225`).

## Testing

Follow `docs/agents/testing.md` for the budget. Seen failing on main first.

No test reads geometry or CSS (`docs/agents/testing.md`); the movement is checked by hand.

- **Kit** (`packages/ui-kit-system/test/e2e/hover-card-group.e2e.test.tsx`): several triggers share one card;
  moving between them changes the card's content without closing it; a touch tap through `useHoverCardGroup`
  opens it; Escape closes it.
- **One new frontend-defaults journey** (`test/e2e/titlebar-status.e2e.test.tsx`), against the fake engine with a
  sample plugin (`test/utils/sample-plugins.ts`) that registers a `run` item and an `action` item: both are in the
  "Status" toolbar in tone order; resting on one shows its label; the `action` item's icon opens its card and the
  card's button runs it, while the `run` item runs on click; Tab, the arrows and Escape; the address input holds the
  full address, all selected, on focus.
- **Folded into existing journeys:** the inspect switch (`settings.e2e.test.tsx:221-248`: the eye appears in the
  group, its card says "The agent can inspect conciv", clicking it opens Settings › Advanced, and the text is never
  shown outside the card); the locked flow (`shell.e2e.test.tsx:770-853`: focus on the lock icon, "Log in" in its
  card); the page plugin's switch check (`packages/plugins/page/test/e2e/inspect-conciv.e2e.test.tsx:37`).
- Verify in Firefox and Chrome by hand: rest, dealing out, the card sliding, the focus slide, reduced motion.

## Packages and changesets

- `@conciv/frontend-plugin-api`: the `TitlebarItem` registry and type, docs. Changeset.
- `@internal/frontend-defaults` (ships in `@conciv/app`): the group, the centred address, the builtin, the
  deletions. Changeset naming `@conciv/app`.
- `@conciv/ui-kit-system`: the hover card's several triggers and glide, and `springEasing` exported (requested by
  Omri on 2026-12-09), with a story. Changeset naming `@conciv/ui-kit-system`.

## Out of scope

- Moving the TanStack "inspector active" chip from the `session.status` slot to a `TitlebarItem`. Possible later; it
  would be the first plugin user.
- A `session.location.menu` slot (opencode has one) for rows in the Connection popover.
- The in-flow retry notice in the chat pane (`pane/chat-pane.tsx:225`).
- FIR-128's strip behaviour itself.

## Decisions log

- 2026-12-09: the banner shifts the layout and must go; status goes to the address bar (mockup frames on
  claude.ai/artifact/J47xUUPA1Vx1mtpiEd9oFa).
- The API follows opencode's `TitlebarItem` with the reactive `() => item | undefined` contribution; items use
  `run` or `action`; `label` is the only text.
- Items are grouped at rest and dealt out on hover; they look like the address bar's icon buttons, not avatars.
- The address is centred, Safari style; at rest it shows the current page only (the mockup's default, approved).
- The card glides between icons by extending the kit's `HoverCard` with triggers that carry a `value` (Ark's own
  name) and zag navigation menu's technique: position and size as CSS variables, a CSS transition for the glide, none
  on first open, `data-motion` for the swap direction. Ark collections do not apply (no item is picked).
- Core's items are built in the host, not a shell builtin (the locked item needs the panel's composer focus); the
  stale and unreachable notices stay toasts (already overlays, also used where there is no address bar).
