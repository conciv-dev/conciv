# Title bar status Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The in-flow notices become status icons in the address bar, fed by a `TitlebarItem` plugin registry, with one gliding hover card and a centred address, as decided in the spec and the mockup.

**Architecture:** The kit's `HoverCard` becomes Ark-style compound parts with several triggers and a glide; its composed single-trigger form moves to `ui-kit-chat/src/styled`. `@conciv/frontend-plugin-api` gains the flat `TitlebarItem` registry. frontend-defaults draws core's and plugins' items as one group after the connection dot, deletes `PanelNotices`, and centres the address.

**Tech Stack:** Solid, Ark UI / zag 1.47.0, UnoCSS, Web Animations API, CSS transitions, vitest browser mode.

**Spec:** `docs/specs/titlebar-status.md`: 16 numbered decisions, Omri's only. **Mockup** (decision 6, the reference for look, keyboard and motion): `~/Public/web/aidx-mockups/titlebar-stack/index.html`.

**Where the branch is:** commits up to `6d4025ebc1` hold a first pass that broke decisions 2, 13 and 14 (`HoverCardGroup`, an `action` variant, a `springEasing` export). This plan corrects it with new commits on top; nothing is rewritten.

## Global Constraints

- Only the spec's decisions and the mockup. Anything a task needs that neither says: stop and ask Fable, who asks Omri. Do not choose.
- Design system layers (`AGENTS.md`, `docs/agents/packages.md` "The design system"): the kit is compound parts around Ark under Ark's names; composed components go in `styled/` or `ctx.ui`; grow a part in place.
- No GSAP or other new dependency. GSAP's eases (power1 = quad, power2 = cubic, power3 = quart) as CSS: `power1.out` (GSAP's default) = `cubic-bezier(0.25, 0.46, 0.45, 0.94)`, `power2.out` = `cubic-bezier(0.215, 0.61, 0.355, 1)`, `power2.in` = `cubic-bezier(0.55, 0.055, 0.675, 0.19)`, `power3.out` = `cubic-bezier(0.165, 0.84, 0.44, 1)`, `power3.inOut` = `cubic-bezier(0.77, 0, 0.175, 1)`; `back.out(c)` = a `linear()` sampled from `f(t) = 1 + (c + 1)(t − 1)³ + c(t − 1)²`.
- Reduced motion (`prefersReducedMotion()`): every duration 0, as the mockup's `duration()` does.
- UnoCSS classes from the preset's tokens; computed values in inline `style` or `element.animate`. No new `.css` files.
- No raw `createSignal`/`createEffect`. Functions, no classes, no IIFEs, no `any` / `as` / `@ts-ignore` / `!`, no comments. At most two parameters per function. No identifier contains "of".
- Lanes never run tests. They write tests and code, run typecheck / lint / build / fallow, commit the test changes alone first and the code second, and put the exact test commands in their report. Fable runs every test and gate and checks the UI in Chrome and Firefox.
- Commit locally. No push, no PR. `FALLOW_AUDIT_BASE=origin/main fallow audit --format json --quiet --explain --gate-marker agent` must not fail before each commit.
- Changesets: `@conciv/ui-kit-system`, `@conciv/ui-kit-chat`, `@conciv/frontend-plugin-api`, `@conciv/app`.

## Review Focus

1. **An item goes away while its card is open** (its function returns `undefined`). The card closes; no card stays on a missing trigger. Test: Task 3 journey.
2. **One item.** No count badge; hover and focus still deal out and show the card. Test: Task 4 settings journey (only the eye).
3. **A plugin's `run` throws.** Logged through `useLog()` as composer pills do (`plugin-composer-pills.tsx:57-60`); the next click works. Test: Task 3 journey.
4. **Engine older than the widget.** The danger item shows first. Test: Task 4, in the Task 3 journey (`engine.version('0.0.1')`).
5. **The two single-trigger hover cards keep working after the move to styled** (context usage, connected agents). Test: Task 1 runs their existing journeys.

---

### Task 1: The kit's `HoverCard` becomes compound, with the glide (decisions 4, 13, 14)

**Files:**

- Modify: `packages/ui-kit-system/src/hover-card.tsx`: `HoverCard` = `{Root, Trigger, Content, Context}`; delete `HoverCardGroup`, `useHoverCardGroup`, the layers and swap code, and the props form.
- Modify: `packages/ui-kit-system/src/ui-kit-system.tsx`: export `HoverCard`; remove the `springEasing` export.
- Create: `packages/ui-kit-chat/src/styled/hover-card.tsx`: the old composed `HoverCard` (`trigger`, `triggerClass`, `label`, `class`, `children`, machine props), built from the kit's parts; exported from ui-kit-chat the way its other styled parts are.
- Modify: `packages/frontend-defaults/src/pane/context-tracker.tsx`, `src/composer/connected-agents.tsx`: import it from `@conciv/ui-kit-chat`.
- Modify: `packages/ui-kit-system/src/hover-card.stories.tsx` (story `Triggers`: three triggers, one card), `packages/ui-kit-system/test/e2e/agent.e2e.test.tsx:690` (compound parts), the READMEs of both packages.
- Rename: `test/e2e/hover-card-group.e2e.test.tsx` to `test/e2e/hover-card.e2e.test.tsx`, rewritten for the compound API.
- Changesets: replace `.changeset/hover-card-group.md` with one for `@conciv/ui-kit-system` (compound `HoverCard`, several triggers, glide) and add one for `@conciv/ui-kit-chat` (the composed `HoverCard`).

**Interfaces (produces):**

```ts
export const HoverCard: {
  Root(props: UseHoverCardProps & {children: JSX.Element}): JSX.Element
  Trigger(props: {value?: string} & JSX.ButtonHTMLAttributes<HTMLButtonElement>): JSX.Element
  Content(props: JSX.HTMLAttributes<HTMLDivElement> & {children: JSX.Element}): JSX.Element
  Context: typeof Ark.Context
}
```

`Root` keeps today's machine (`agentHoverCard`, `withDefaults`, the agent `setOpen` action). `Content` includes the positioner and passes `aria-label` / `role` through. The active trigger's value and `setTriggerValue` / `setOpen` come from Ark's own `Context` part / `useHoverCardContext` (re-exported as Ark exports them); no new hook.

**Motion (the mockup's `show()` / `hide()`, translated):**

- Moving to another trigger while open: the positioner transitions `transform` (zag's `--x` / `--y`) over 300 ms `power3.out`; the content box transitions `width` / `height` from `--card-width` / `--card-height` (a `ResizeObserver` on the content, the navigation menu's idea) over the same; the content's children fade from 0.2 to 1 over 180 ms `power1.out` (`element.animate`). No transition while the card opens from closed.
- First open and close (decision 17): the tooltip's `popIn` / `popOut` from `packages/ui-kit-system/src/tooltip-motion.ts`, as `TooltipGroup` uses them; close plays `popOut` before the content hides. Reduced motion: none.

- [ ] **Step 1: Write the failing test** `hover-card.e2e.test.tsx`: the test from commit `1f28f39ec8` (`hover-card-group.e2e.test.tsx`) on the compound parts (`HoverCard.Root` with two `HoverCard.Trigger value`s and a `HoverCard.Content aria-label="Status" role="group"` whose child reads the context's `triggerValue`; the "Tap Beta" button calls the context's `setTriggerValue('b')` then `setOpen(true)`); same assertions. The budget stays 17: the file replaces `hover-card-group.e2e.test.tsx`.
- [ ] **Step 2 (Fable): run it before the code; expect FAIL.**
- [ ] **Step 3: Implement** as above.
- [ ] **Step 4: Lane runs typecheck and build for `@conciv/ui-kit-system`, `@conciv/ui-kit-chat`, `@internal/frontend-defaults`, and lint. Fable runs the new test, the kit suite, and the frontend-defaults journeys that open the context usage and connected agents cards: PASS.**
- [ ] **Step 5 (Fable): look at the `Triggers` story** in Chrome and Firefox next to the mockup's card glide; reduced motion.
- [ ] **Step 6: Commit** `refactor(ui-kit-system): HoverCard is compound parts with several triggers and a glide; the composed one moves to ui-kit-chat`.

### Task 2: `TitlebarItem` is flat (decision 2)

**Files:** `packages/frontend-plugin-api/src/registries.ts`, `apps/site/content/docs/plugins/reference.mdx` (`### TitlebarItem`), `.changeset/titlebar-item.md`.

**Interfaces (produces):**

```ts
export type TitlebarItem = {
  readonly id: string
  readonly label: string
  readonly icon: IconName
  readonly tone?: ComposerPillTone
  readonly title?: string
  readonly description?: string
  readonly busy?: boolean
  readonly pressed?: boolean
  readonly run?: () => void
}
```

No union, no `action`. The TSDoc and docs example is Omri's snippet verbatim:
`ctx.add(TitlebarItem, () => locked() ? {id: 'locked', label: 'Engine locked', icon: 'lock', tone: 'warning', description: 'Log in', run: openLogin} : undefined)`. Say that `ctx.add` takes the item or a function returning it.

- [ ] **Step 1: Change the type, TSDoc, docs, changeset; lane runs typecheck for `@conciv/frontend-plugin-api` and `site`, and `check:refs`.**
- [ ] **Step 2: Commit** `fix(frontend-plugin-api): TitlebarItem is one flat item, as decided`.

### Task 3: The status group (decisions 3, 6, 9, 10, 11, 16)

**Files:**

- Create: `packages/frontend-defaults/src/shell/status-group.tsx`, `packages/frontend-defaults/src/lib/easing.ts`
- Modify: `shell/address-bar.tsx` (the group right after `<SiteInfo />`; `AddressBar` takes `status: readonly TitlebarItem[]`), `shell/session-header.tsx:325` (pass core items, `[]` until Task 4, then the plugins' `usePluginHost().items(TitlebarItem)` values)
- Modify: `test/utils/sample-plugins.ts` (`statusItemsPlugin`) and the journey `test/e2e/titlebar-status.e2e.test.tsx` from commit `89e40e5446`, rewritten for the flat item
- Modify: `pane/plugin-composer-pills.tsx` (its `TONE` record moves to `lib/tone.ts`, imported by both), `shell/README.md`, `package.json` (`testBudget` 140 to 141, account in the code commit), `.changeset/titlebar-status.md` (`@conciv/app`)

**Interfaces:**

- Consumes: `HoverCard` compound + its `Context` (Task 1); `TitlebarItem` (Task 2).
- Produces: `orderTitlebarItems(items: readonly TitlebarItem[]): readonly TitlebarItem[]` (stable; danger, warning, then the rest); `StatusGroup(props: {items: readonly TitlebarItem[]}): JSX.Element`; `backOut(overshoot: number): string` in `lib/easing.ts` (the `linear()` above, 40 samples).

**Behaviour, from the mockup:**

- Each item is a `HoverCard.Trigger value={item.id}` button, 28 px, `aria-label={item.title ?? item.label}`, `aria-pressed` when `pressed` is set, `aria-busy` when `busy`; the bare `Icon` (`@conciv/ui-kit-chat`) in its tone color (`lib/tone.ts`), hover background `bg-chat-fill-strong` as the address bar's icon buttons (`SITE` in `address-bar.tsx`).
- At rest (`rest(index)`): depth `d = min(index, 3)`; `translate: ${d * 6}px 0`, scale `[1, 0.88, 0.76, 0.76][d]`, opacity `[1, 0.55, 0.3, 0][d]`; the first on top (z-index `n − index`); a count badge (the number of items) when there are 2+ items.
- Deal out (`expand()`, on pointer enter or focus of any icon): backdrop width `n * 28 + 22` and opacity 1 over 420 ms `power3.out`, its right edge fading out (the mockup's mask, as an inline `mask-image`); icon `i` to `translate: ${i * 28}px 0`, scale 1, opacity 1 over 500 ms `backOut(1.5)`, delay `i * 35` ms; the badge to scale 0.4, opacity 0 over 180 ms `power2.out`. The group floats over the address (absolute); its own box stays one slot wide.
- Fold (`collapse()`, on Escape, or 160 ms after pointer or focus leaves the group and the card): icons back to rest over 340 ms `power3.inOut`, delay `(n − 1 − i) * 25` ms; badge back over 240 ms `backOut(2)` after 220 ms; backdrop to width 0, opacity 0 over 340 ms `power3.inOut` after 40 ms; the card closes.
- Each move starts from the live value: read the current `translate` / `scale` / `opacity`, cancel, animate from there to the target, then commit the end style.
- Card (`HoverCard.Content`, placement `bottom`): the icon in its tone, the `label`, the `description` below in `text-chat-text-3`. Hover dwell 220 ms (`openDelay`).
- Click (and Enter / Space): `run` through `Promise.try(...).catch(log.error)` as composer pills do; an item without `run` opens its card (`setTriggerValue(item.id)`, `setOpen(true)`).
- No items: no group.

- [ ] **Step 1: Rewrite the journey** (one describe, one test). `statusItemsPlugin` adds `{id: 'tests', label: 'Tests pass', icon: <an existing check or flask IconName>, tone: 'success', run}` as an object (`run` throws on its first call, then appends `<p>Tests opened</p>` to `document.body`), and `() => shown() ? {id: 'rec', label: 'Recording the page', icon: <an existing circle IconName>, tone: 'danger', description: 'Stop recording', run: () => setShown(false)} : undefined` as a function. The test: both buttons in tone order (danger first, by accessible name); hovering one shows a `group` whose text has its label and description; Tab moves between the two buttons; Escape closes the card; clicking `Tests pass` twice shows "Tests opened"; clicking `Recording the page` removes it and the card. (The address selection check belongs to Task 5: clicking the address never selected it, before this branch too.)
- [ ] **Step 2 (Fable): run it before the code; expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Lane runs typecheck and lint; Fable runs the journey and the package gates: PASS.**
- [ ] **Step 5 (Fable): side by side with the mockup** in the dev widget, Chrome and Firefox, 1 / 2 / 3 items, slowed animations, reduced motion.
- [ ] **Step 6: Commit** `feat(frontend-defaults): plugin status items in the address bar`.

### Task 4: Core's items replace the in-flow notices (decisions 1, 8, 15)

**Files:**

- Create: `packages/frontend-defaults/src/shell/core-titlebar-items.ts`
- Modify: `shell/session-header.tsx` (core items first in the list), `shell/engine-notice.tsx` (delete `EngineOutdatedNotice`, `EngineLockedNotice`, `LockedNotice`; export `ENGINE_OUTDATED_MESSAGE`), `routes/panel.tsx:101` (`<EngineStaleNotice /><EngineUnreachableNotice />` in place of `<PanelNotices />`), `shell/README.md`
- Delete: `shell/panel-notices.tsx`
- Tests: `test/e2e/settings.e2e.test.tsx:221-248`, `test/e2e/shell.e2e.test.tsx:770-853` (the file stays at most 1000 lines), `test/e2e/titlebar-status.e2e.test.tsx`, `packages/plugins/page/test/e2e/inspect-conciv.e2e.test.tsx:37`

**Interfaces (produces):** `useCoreTitlebarItems(): Accessor<readonly TitlebarItem[]>`:

- `inspect`: while `usePreferences().stored().inspectable`; `eye`, `warning`, label `widgetErrors.CONCIV_INSPECTABLE.message`, `run` navigates to `/panel/$sessionId/settings/advanced`.
- `engine-locked`: while `login() !== undefined && reachability.locked() !== null`; `lock`, `warning`, label `lockedMessage(reachability.locked())`, description `Log in`, `run` navigates to the login link `LockedNotice` builds today (`engine-notice.tsx:133-149`). Focus does not move when it appears (decision 15).
- `engine-outdated`: `engineVersionQueryOptions` + `engineOlderThanWidget`; `triangle-alert`, `danger`, label `ENGINE_OUTDATED_MESSAGE`, no `run`.

- [ ] **Step 1: Change the tests first.**
  - settings: switch on, the eye button (`The agent can inspect conciv`) is the only button in the group; hovering shows its card; `getAllByText('The agent can inspect conciv')` has length 1; off removes it; on again, clicking it opens Settings › Advanced; Reset all removes it.
  - shell locked flow: drop the "focus on Log in" step; after the revoke, the `This browser is no longer authorized to use conciv.` button is in the group, its card says `Log in`, clicking it opens the login dialog. If the composer no longer gets focus back after logging in, stop and report: that is not decided.
  - titlebar journey: `engine.version('0.0.1')` before mounting; `ENGINE_OUTDATED_MESSAGE` is the first button.
  - page plugin: assert the eye button instead of the banner text.
- [ ] **Step 2 (Fable): run them on the old code; expect FAIL.**
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Lane runs typecheck and lint; Fable runs the changed tests and the gates for `@internal/frontend-defaults` and the page plugin: PASS.**
- [ ] **Step 5 (Fable): look at it**: the inspect switch on and off; the panel never moves.
- [ ] **Step 6: Commit** `feat(frontend-defaults): core status as address bar items, no in-flow notices`.

### Task 5: The centred address (decisions 5, 12)

**Files:** `packages/frontend-defaults/src/shell/address-bar.tsx`

- [ ] **Step 1: Implement** the mockup's `centredX()`, `startEditing`, `stopEditing`: at rest only the last part (`HERE`) centred on the whole bar, max width the bar minus twice the wider side (measured with `@solid-primitives/resize-observer`), truncating at the end; on focus it slides to the input's start over 340 ms `power3.out` while the focus ring fades in over 200 ms, then the input shows the full address, all selected, scrolled to the start (`setSelectionRange(0, length, 'backward')`, `scrollLeft = 0`); on blur, Escape or Enter it slides back from the input's start to the centre over 380 ms `power3.inOut` and the ring fades out over 200 ms. Rename keeps `NameField`.
- [ ] **Step 2: Add to the titlebar journey, before the code:** the address combobox `Widget URL`, clicked, has its whole value selected (`toHaveSelection('workspace/chat/new-session')`). Fable runs it before the code: FAIL.
- [ ] **Step 3: Lane runs typecheck and lint; Fable runs the titlebar journey and the gates: PASS.**
- [ ] **Step 4 (Fable): compare with the mockup** in Chrome and Firefox, narrow panel, group dealt out over the address.
- [ ] **Step 5: Commit** `feat(frontend-defaults): the address is centred, Safari style`.

### Task 6: Whole branch (Fable)

- [ ] `pnpm test:affected`, `typecheck:affected`, `build:affected` (`TURBO_CONCURRENCY=70%`); `check-changesets --require-coverage --base origin/main`; `check-test-budget`.
- [ ] By hand in Chrome and Firefox against the mockup: rest, deal-out, card glide, fold, keyboard, reduced motion, the address slide.
