# Title bar status Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the layout-shifting standing notices with a grouped status icon row in the address bar, fed by a new `TitlebarItem` plugin registry, with a gliding hover card and a centred address.

**Architecture:** The kit's hover card gains several triggers sharing one card that glides between them (zag navigation menu's technique). `@conciv/frontend-plugin-api` gains a data-only `TitlebarItem` registry. frontend-defaults draws core's items and the plugins' items as one status group in the address bar, deletes the in-flow `PanelNotices`, and centres the address.

**Tech Stack:** Solid, Ark UI / zag 1.47.0 (`@zag-js/hover-card`), UnoCSS, Web Animations API, vitest browser mode.

**Spec:** `docs/specs/titlebar-status.md` (read it in full first; this plan argues from it). Mockup: `~/Public/web/aidx-mockups/titlebar-stack/index.html` (`python3 -m http.server 5179` in that folder) is the reference for the feel.

## Global Constraints

- No GSAP or other new dependency. Motion is `element.animate` / CSS transitions with the kit's `springEasing` and `prefersReducedMotion()`.
- Style with UnoCSS classes from the preset's tokens; no new `.css` files. A computed value (a `linear()` easing, a CSS variable) goes in an inline `style`.
- No raw `createSignal`/`createEffect` in new code (`createMemo`, `@solid-primitives/*`, stores); if none fits, say why in the commit body.
- Functions, not classes. No IIFEs. No `any`, `as`, `@ts-ignore`. No code comments.
- Tests: user-level queries only (roles, labels, text, `user-event`); no geometry or CSS reads; no mocks; no sleeps (`docs/agents/testing.md`).
- Every new test case over a package's `testBudget` gets the account the testing doc asks for in its commit body.
- Changesets: `@conciv/ui-kit-system`, `@conciv/frontend-plugin-api`, `@conciv/app` (for frontend-defaults).
- Commit locally on the branch. Do NOT push. Do NOT open a PR. Run `fallow audit --format json --quiet --explain --gate-marker agent` before each commit.
- Lanes never run tests (no vitest, turbo test, e2e, Playwright, timing probes). A lane writes the tests and the code, runs only typecheck, lint, build and fallow, commits, and writes the exact test commands into its report; the orchestrator runs every test (red first, then green) and every gate. To make red checkable, a lane commits a task's test changes alone first, then the code.
- No function takes more than two parameters; past that, one options object. No identifier contains the word "of".

## Review Focus

1. **Item count changes while the group is dealt out or a card is open** (a plugin's getter goes `undefined`, or the engine unlocks). Expected: the row re-lays out and the card closes if its item went away, with no card stuck on a missing trigger. Test: Task 3, step 1 (the `action` item's plugin flag hides it while its card is open).
2. **Exactly one item.** Expected: no count badge, the icon alone at rest, still hover/keyboard reachable. Test: Task 4, step 1 (only the eye is shown in the settings journey).
3. **A plugin's `run` or `action.run` throws.** Expected: logged through `useLog()` like composer pills (`plugin-composer-pills.tsx:57-60`), the group keeps working. Test: Task 3, step 1 (the sample `run` item throws once; the next click still works).
4. **Locked while the composer has focus.** Expected: focus moves to the lock icon, its card shows "Log in"; after logging in focus returns to the composer. Test: Task 4, step 1 (the existing locked flow in `shell.e2e.test.tsx`).
5. **Engine older than the widget.** Expected: the danger item shows and sorts first. Test: Task 4, step 1 (`engine.version('0.0.1')` in the titlebar journey).

---

### Task 1: Kit `HoverCardGroup`: several triggers, one gliding card

**Files:**
- Modify: `packages/ui-kit-system/src/hover-card.tsx` (add the group parts; leave `HoverCard` as is)
- Modify: `packages/ui-kit-system/src/ui-kit-system.tsx` (export `HoverCardGroup`, `useHoverCardGroup`, `springEasing`)
- Modify: `packages/ui-kit-system/src/hover-card.stories.tsx` (story `Group`)
- Modify: `packages/ui-kit-system/README.md` / `src/README.md` (one Interface line, one behaviour line)
- Modify: `packages/ui-kit-system/package.json` (`testBudget` 16 → 17)
- Create: `packages/ui-kit-system/test/e2e/hover-card-group.e2e.test.tsx`
- Create: `.changeset/hover-card-group.md` (`@conciv/ui-kit-system: minor`)

**Interfaces:**
- Produces:
  ```ts
  export const HoverCardGroup: {
    Root(props: {
      label: string
      openDelay?: number
      closeDelay?: number
      positioning?: hoverCard.PositioningOptions
      onValueChange?: (value: string | null) => void
      children: JSX.Element
    }): JSX.Element
    Trigger(props: {value: string} & JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element
    Content(props: {class?: string; children: (value: string) => JSX.Element}): JSX.Element
  }
  export function useHoverCardGroup(): {
    value: Accessor<string | null>
    open(value: string): void
    close(): void
  }
  export function springEasing(options: {duration: number; bounce: number}): string
  ```
  `value()` is `null` while the card is closed. `open(value)` = `setTriggerValue(value)` then `setOpen(true)`.

- [ ] **Step 1: Write the failing test** `hover-card-group.e2e.test.tsx`, one describe, one test:

```tsx
describe('one card for several triggers', () => {
  test('the person hovers one trigger, moves to the next and the same card shows its content, a tap opens it, Escape closes it', async () => {
    // mount: Root label="Status" with Trigger value="a" (aria-label "Alpha"), Trigger value="b" (aria-label "Beta"),
    // Content children={(value) => <p>{value === 'a' ? 'Alpha card' : 'Beta card'}</p>}, plus a button "Tap Beta"
    // that calls useHoverCardGroup().open('b') from inside Root.
    await userEvent.hover(page.getByRole('button', {name: 'Alpha'}))
    await expect.element(page.getByRole('group', {name: 'Status'})).toHaveTextContent('Alpha card')
    await userEvent.hover(page.getByRole('button', {name: 'Beta'}))
    await expect.element(page.getByRole('group', {name: 'Status'})).toHaveTextContent('Beta card')
    expect(page.getByRole('group', {name: 'Status'}).elements()).toHaveLength(1)
    await userEvent.keyboard('{Escape}')
    await expect.element(page.getByRole('group', {name: 'Status'})).not.toBeInTheDocument()
    await userEvent.click(page.getByRole('button', {name: 'Tap Beta'}))
    await expect.element(page.getByRole('group', {name: 'Status'})).toHaveTextContent('Beta card')
  })
})
```

- [ ] **Step 2 (orchestrator): run the new test before the code exists, expect FAIL.**

- [ ] **Step 3: Implement.** Same machine setup as `HoverCard` (`useMachine` with `agentHoverCard`, `withDefaults`, `agent: {actions: ['setOpen']}`), a context carrying the api; `Trigger` is the existing `nativeFocusPart(Ark.Trigger, 'button')` with `value`. The glide, copied from zag's navigation menu (spec, "The gliding hover card"):
  - Positioner `style.transition = transform ${GLIDE_MS}ms ${springEasing({duration: GLIDE_MS, bounce: 0.15})}` with `GLIDE_MS = 260`; `'none'` while the card opens from closed (previous value `null`) and under `prefersReducedMotion()`.
  - A `ResizeObserver` (`@solid-primitives/resize-observer`) on the active content writes `--card-width` / `--card-height` on the content box; the box sets `width: var(--card-width); height: var(--card-height)` and transitions them with the same easing.
  - On a value change while open, the leaving content gets `swapOut` and the entering `swapIn` (`tooltip-motion.ts:81-98`), `direction` = sign of (new trigger index − old trigger index) in DOM order, `across: false`; the leaving content stays mounted until its `Animation.finished`. No swap under reduced motion.
  - `onValueChange` fires with zag's `onTriggerValueChange` / `onOpenChange` (null on close).
  - Export `springEasing` from the barrel (from `tooltip-motion.ts`).
  - Story `Group`: three triggers with different-length content, so the size glide is visible.

- [ ] **Step 4: Lane runs `turbo run typecheck --filter=@conciv/ui-kit-system` and lint; orchestrator runs the test file, then `TURBO_CONCURRENCY=70% turbo run test --filter=@conciv/ui-kit-system`: PASS.**

- [ ] **Step 5 (orchestrator): look at it.** Storybook story `Group` in Chrome and Firefox: the card glides between triggers, resizes smoothly, does not glide on first open, content slides in the direction of travel; with reduced motion it jumps.

- [ ] **Step 6: Commit** `feat(ui-kit-system): one hover card glides between several triggers` with the budget account (new case; `agent.e2e.test.tsx:690` checks only the agent opening a single-trigger card).

### Task 2: `TitlebarItem` registry

**Files:**
- Modify: `packages/frontend-plugin-api/src/registries.ts` (type + `Registry.define`, next to `ComposerPill` at `:475`)
- Modify: `packages/skills/skills/conciv-develop/SKILL.md:266-271` (list `TitlebarItem` among the registries)
- Create: `.changeset/titlebar-item.md` (`@conciv/frontend-plugin-api: minor`)

**Interfaces:**
- Produces (exact, from the spec):
  ```ts
  export type TitlebarItem = {
    readonly id: string
    readonly label: string
    readonly icon: IconName
    readonly tone?: ComposerPillTone
    readonly title?: string
    readonly busy?: boolean
  } & ({readonly run?: () => void} | {readonly action: {readonly label: string; readonly run: () => void}})
  export const TitlebarItem = Registry.define<TitlebarItem>('titlebar-item')
  ```
  TSDoc on the registry with the spec's example: `ctx.add(TitlebarItem, () => locked() ? {id: 'locked', label: '…', icon: 'lock', tone: 'warning', action: {label: 'Log in', run: openLogin}} : undefined)`.

- [ ] **Step 1: Add the type and registry; run `turbo run typecheck --filter=@conciv/frontend-plugin-api`**: PASS. No test here: the registry has no behaviour of its own; Task 3's journey registers both shapes through a real plugin.
- [ ] **Step 2: Commit** `feat(frontend-plugin-api): TitlebarItem registry`.

### Task 3: The status group in the address bar

**Files:**
- Create: `packages/frontend-defaults/src/shell/status-group.tsx`
- Modify: `packages/frontend-defaults/src/shell/address-bar.tsx` (mount `<StatusGroup items={…} />` right after `<SiteInfo />`; `AddressBar` takes `status: readonly TitlebarItem[]` and `focusStatus?: string`)
- Modify: `packages/frontend-defaults/src/shell/session-header.tsx:325` (pass `status` = core items (Task 4 fills them; `[]` until then) + `usePluginHost().items(TitlebarItem)` values)
- Modify: `packages/frontend-defaults/test/utils/sample-plugins.ts` (add `statusItemsPlugin`)
- Create: `packages/frontend-defaults/test/e2e/titlebar-status.e2e.test.tsx`
- Modify: `packages/frontend-defaults/package.json` (`testBudget` 140 → 141)
- Modify: `packages/frontend-defaults/src/shell/README.md` (the group's lines)
- Create: `.changeset/titlebar-status.md` (`@conciv/app: minor`)

**Interfaces:**
- Consumes: `HoverCardGroup`, `useHoverCardGroup`, `springEasing`, `prefersReducedMotion` (Task 1); `TitlebarItem` (Task 2).
- Produces:
  ```ts
  export function orderTitlebarItems(items: readonly TitlebarItem[]): readonly TitlebarItem[]
  export function StatusGroup(props: {items: readonly TitlebarItem[]; focus?: string}): JSX.Element
  ```
  `orderTitlebarItems`: stable sort, `danger` < `warning` < `success` / none. `focus`: when it becomes an id that is shown, that item's trigger gets focus (Task 4's locked item uses it).

- [ ] **Step 1: Write the failing journey** `titlebar-status.e2e.test.tsx`:

`statusItemsPlugin` (sample plugin) registers:
- `{id: 'tests', label: 'Tests pass', icon: <a flask or check icon from icon-name.ts>, tone: 'success', run}`: `run` throws the first time, then appends a `<p>Tests opened</p>` to `document.body`.
- `() => shown() ? {id: 'rec', label: 'Recording the page', icon: <a record/circle icon from icon-name.ts>, tone: 'danger', action: {label: 'Stop', run: () => setShown(false)}} : undefined`, `shown` a plugin-local store initialised true.

```tsx
describe('status items in the address bar', () => {
  test('plugin items sit in the status toolbar by tone, show their label on hover, move with the keyboard, run or open their card, an item that goes away closes its card, and the address is selected whole on focus', async () => {
    const user = userEvent.setup()
    const engine = shellEngine(createFakeEngine())
    await mountShell({engine, plugins: [statusItemsPlugin]})
    const status = await screen.findByRole('toolbar', {name: 'Status'})
    const [first, second] = within(status).getAllByRole('button')
    expect(first).toHaveAccessibleName('Recording the page')
    expect(second).toHaveAccessibleName('Tests pass')
    await user.hover(second)
    expect(await screen.findByRole('group', {name: 'Status'})).toHaveTextContent('Tests pass')
    second.focus()
    await user.keyboard('{ArrowLeft}')
    await expect.element(first).toHaveFocus()
    await user.keyboard('{Escape}')
    await expect.element(page.getByRole('group', {name: 'Status'})).not.toBeInTheDocument()
    await user.click(second)
    await user.click(second)
    expect(await screen.findByText('Tests opened')).toBeVisible()
    await user.click(first)
    const card = await screen.findByRole('group', {name: 'Status'})
    expect(within(card).getByText('Recording the page')).toBeVisible()
    await user.click(within(card).getByRole('button', {name: 'Stop'}))
    await expect.element(page.getByRole('button', {name: 'Recording the page'})).not.toBeInTheDocument()
    await expect.element(page.getByRole('group', {name: 'Status'})).not.toBeInTheDocument()
    const address = screen.getByRole('combobox', {name: 'Widget URL'})
    await user.click(address)
    expect(address).toHaveSelection(FULL_ADDRESS)
  })
})
```

`FULL_ADDRESS` is the address the fake engine's project and the chat view give (read it from the fake's `meta.project` and `readAddress` in `address-bar.tsx`; write the literal string).

The full-address assertion passes today (`selectOnFirstClick`); it is here so Task 5 cannot break it. Task 4 adds the core outdated item to this journey.

- [ ] **Step 2 (orchestrator): run the new test before the code exists, expect FAIL.**

- [ ] **Step 3: Implement `status-group.tsx`.**
  - DOM: `role="toolbar"` `aria-label="Status"`, roving tabindex (one tab stop; Left/Right move, Home/End); inside `HoverCardGroup.Root label="Status" openDelay={200}`; one `HoverCardGroup.Trigger value={item.id}` per item, `aria-label={item.title ?? item.label}`, the `Icon` (`@conciv/ui-kit-chat`) in its tone color (the `TONE` record of `pane/plugin-composer-pills.tsx:18`; move it to `lib/tone.ts` and import it in both), `busy` as `aria-busy` plus the icon's existing spin class if one exists.
  - Classes: each trigger uses the address bar's `SITE` look (`size-7 rounded-chat-sm hover:bg-chat-fill-strong`); export `SITE` from `address-bar.tsx` or move it with the group, do not copy it.
  - Click: a `run` item runs `item.run` through `Promise.try(...).catch(log.error)` (`useLog()`, same shape as `plugin-composer-pills.tsx:57-60`); an `action` item calls `useHoverCardGroup().open(item.id)` (this is also the touch tap); Enter on a focused `action` item moves focus into its card's button.
  - Card (`HoverCardGroup.Content`): the icon in its tone, the `label` (`dir="auto"`), and for an `action` item a `Button` with `action.label` that runs `action.run` (same catch), then closes the card.
  - State: `type GroupState = 'rest' | 'dealt'`, `function nextGroupState(state: GroupState, event: 'enter' | 'leave-done' | 'escape'): GroupState` (pure), driven by `pointerenter` / `focusin` (enter), Escape (escape) and a `createTimer` of `LEAVE_MS = 160` started on `pointerleave` / `focusout` outside the toolbar (leave-done). `leave-done` while the card is open is ignored.
  - Motion (mockup values, `index.html` `rest()` / `expand()` / `collapse()`): at rest item `i` sits at `translate: ${Math.min(i, 2) * 6}px 0`, `scale: [1, 0.88, 0.76][Math.min(i, 2)]`, `opacity: [1, 0.55, 0.3][Math.min(i, 2)]` (items past the third hidden behind the third), with a count badge when there are 2+ items; dealt out item `i` sits at `translate: ${i * 28}px 0`, scale 1, opacity 1, on a backdrop `n * 28 + 22` px wide of the bar's fill color that fades out at its right edge, floating over the address (absolute; the group's own box is one slot wide at all counts). Each move is `element.animate` from the live `translate` (read it with `getComputedStyle`, cancel, animate from there) to the target, `duration: 320`, `easing: springEasing({duration: 320, bounce: 0.25})`, `delay: i * 35` dealing out, `(n - 1 - i) * 35` folding back; `fill: 'forwards'` then commit the end style. Reduced motion: set the end style, no animation.
  - `focus` prop: when `props.focus` names a shown item, focus its trigger.
  - No items: render nothing.

- [ ] **Step 4: Lane runs typecheck and lint; orchestrator runs the journey and the package gates: PASS.**

- [ ] **Step 5 (orchestrator): look at it** in the dev widget (`pnpm dev` in `apps/examples/tanstack-start`, or the `run` skill) next to the mockup at `http://127.0.0.1:5179`, in Chrome and Firefox, with 1, 2 and 3 items, slow motion via DevTools' animation panel at 10 %, and reduced motion. It must match the mockup's rest, deal-out, card glide and fold.

- [ ] **Step 6: Commit** `feat(frontend-defaults): plugin status items in the address bar` with the budget account (new flow; no existing test covers the address bar's status group).

### Task 4: Core's items replace the in-flow notices

**Files:**
- Create: `packages/frontend-defaults/src/shell/core-titlebar-items.ts`
- Modify: `packages/frontend-defaults/src/shell/session-header.tsx` (prepend the core items; pass `focus`)
- Modify: `packages/frontend-defaults/src/shell/engine-notice.tsx` (delete `EngineOutdatedNotice`, `EngineLockedNotice`, `LockedNotice`; export `ENGINE_OUTDATED_MESSAGE`)
- Delete: `packages/frontend-defaults/src/shell/panel-notices.tsx`
- Modify: `packages/frontend-defaults/src/routes/panel.tsx:101` (mount `<EngineStaleNotice /><EngineUnreachableNotice />` in place of `<PanelNotices />`)
- Modify: `packages/frontend-defaults/src/shell/README.md:30-45`
- Test: `packages/frontend-defaults/test/e2e/settings.e2e.test.tsx:221-248`, `shell.e2e.test.tsx:770-853` (keep the file ≤ 1000 lines), `titlebar-status.e2e.test.tsx` (the outdated row), `packages/plugins/page/test/e2e/inspect-conciv.e2e.test.tsx:37`

**Interfaces:**
- Consumes: `StatusGroup` `focus` prop, `orderTitlebarItems` (Task 3).
- Produces:
  ```ts
  export function useCoreTitlebarItems(): {items: Accessor<readonly TitlebarItem[]>; focus: Accessor<string | undefined>}
  ```
  Items (spec table): `inspect` (`usePreferences().stored().inspectable`; `eye`, `warning`, label `widgetErrors.CONCIV_INSPECTABLE.message`, `run` navigates to `/panel/$sessionId/settings/advanced`); `engine-locked` (`login() !== undefined && reachability.locked() !== null`; `lock`, `warning`, label `lockedMessage(reachability.locked())`, `action: {label: 'Log in', run}` navigating to the same login link `LockedNotice` builds today, `engine-notice.tsx:133-149`); `engine-outdated` (`engineVersionQueryOptions` + `engineOlderThanWidget`; `triangle-alert`, `danger`, label `ENGINE_OUTDATED_MESSAGE`, no click). `focus()` is `'engine-locked'` from the moment the lock appears while `usePanelComposerFocus()?.handle()?.focused()` was true, until it clears; after a "Log in" run, when the lock clears, `composerFocus.handle()?.focus()` (the current `LockedNotice` behaviour, `:150-164`).

- [ ] **Step 1: Change the tests first.**
  - `settings.e2e.test.tsx` "letting the agent inspect conciv": after the switch turns on, `within(await screen.findByRole('toolbar', {name: 'Status'})).getByRole('button', {name: 'The agent can inspect conciv'})` is visible and is the only button there; hovering it shows the card with that text; `screen.getAllByText('The agent can inspect conciv')` has length 1 (only inside the card, no banner); off removes the button; on again, clicking it opens Settings › Advanced (the switch is visible); Reset all removes it.
  - `shell.e2e.test.tsx` locked flow: replace the `Log in` link steps with: focus is on `button` "This browser is no longer authorized to use conciv." inside the "Status" toolbar; the card shows a `button` "Log in"; clicking it opens the login dialog; after logging in the composer has focus and the lock button is gone.
  - `titlebar-status.e2e.test.tsx`: call `engine.version('0.0.1')` before mounting; the toolbar's first button is now `ENGINE_OUTDATED_MESSAGE` (danger), then the two plugin items; shift the indexes.
  - `inspect-conciv.e2e.test.tsx:37`: assert the eye button in the "Status" toolbar instead of the banner text.

- [ ] **Step 2 (orchestrator): run the changed tests on the old code, expect FAIL.**

- [ ] **Step 3: Implement** `useCoreTitlebarItems` and wire it; delete the notices and `PanelNotices`.

- [ ] **Step 4: Lane runs typecheck and lint; orchestrator runs the changed tests and the gates for `@internal/frontend-defaults` and the page plugin package: PASS.**

- [ ] **Step 5 (orchestrator): look at it**: turn the inspect switch on and off in the dev widget; the panel never moves.

- [ ] **Step 6: Commit** `feat(frontend-defaults): core status as address bar items, no in-flow notices`.

### Task 5: The centred address

**Files:**
- Modify: `packages/frontend-defaults/src/shell/address-bar.tsx` (`AddressText`, `INPUT`, `SHOWN*` classes, the focus handlers)

**Interfaces:**
- Consumes: Task 3's journey (its last assertion must stay green).

- [ ] **Step 1: Implement** per the spec's "The centred address" and the mockup (`centredX()`, `startEditing`, `stopEditing`):
  - At rest `AddressText` shows only `HERE` (the last part), centred on the whole bar: its centre is the bar's centre; its max width is the bar width minus twice the wider side (the side widths measured with `@solid-primitives/resize-observer`, written as `--address-side`); truncates at the end. `PATH` is not shown at rest.
  - On focus (`selectOnFirstClick`'s `onFocus`): the text slides from the centre to the input's start (`element.animate` on `translate`, 260 ms, `springEasing({duration: 260, bounce: 0})`), then the input shows the full address, all selected, caret scrolled to the start (`setSelectionRange(0, length, 'backward')`, `scrollLeft = 0`). On blur, Escape or Enter it slides back. Reduced motion: no slide.
  - Rename keeps today's left-aligned `NameField`.
- [ ] **Step 2: Lane runs typecheck and lint; orchestrator runs the titlebar journey and the package gates: PASS.**
- [ ] **Step 3 (orchestrator): look at it** next to the mockup ("Current page" mode) in Chrome and Firefox, at a narrow panel and with the status group dealt out over the address.
- [ ] **Step 4: Commit** `feat(frontend-defaults): the address is centred, Safari style`.

### Task 6: Whole-branch check (orchestrator)

- [ ] `pnpm test:affected`, `typecheck:affected`, `build:affected` with `TURBO_CONCURRENCY=70%`.
- [ ] `pnpm conciv-publish check-changesets --require-coverage --base origin/main` and `pnpm conciv-publish check-test-budget`.
- [ ] Hand check, Chrome and Firefox: rest, deal-out, card glide and resize, fold, keyboard, touch (DevTools device mode), reduced motion, the focus slide, the locked flow.
