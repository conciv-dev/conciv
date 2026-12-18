# One Tooltip for the Widget Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every tooltip in the widget is one live tooltip that looks and behaves like today's `Tooltip.Group`, behind Ark's unchanged tooltip API.

**Architecture:** A `Tooltip.Provider`, rendered by the kit's `EnvironmentProvider` (so once per widget root), owns one zag tooltip machine (`@zag-js/tooltip` 1.47.0, several triggers through `triggerValue`) and renders the one label. Each call site's `Tooltip.Root` owns no machine: it joins the provider as one trigger value, and hands Ark's own context a view of the one machine scoped to that value, so Ark's `Trigger` and `Context` work unchanged. Our code adds only what zag lacks: the glide/swap/pop motion (`tooltip-motion.ts`), the warm window, the touch hold, press-keeps-closed, lean and fuse.

**Tech Stack:** Solid, Ark UI Solid 5.40 tooltip parts, zag tooltip 1.47.0, UnoCSS preset, Storybook play functions, Vitest browser e2e.

**Spec:** `docs/specs/one-tooltip.md`

## Global Constraints

- Call sites keep Ark's tooltip API: parts `Root`, `Trigger`, `Positioner`, `Content`, `Arrow`, `ArrowTip`, `Context`; props `positioning`, `openDelay`, `closeDelay`, `open`, `defaultOpen`, `onOpenChange`, `disabled`, `interactive`, `closeOnClick`, `closeOnPointerDown`, `asChild`; `Trigger value` for several triggers in one `Root`.
- Behaviour values (today's group): cold open 400ms with `popIn`; glide 320ms, `springEasing({duration: 320, bounce: 0.1})`; warm window 300ms; close delay 80ms; touch hold 500ms, 10px slop; gutter 6; reduced motion = no delay, no glide, no pop.
- Look (today's group): `rounded-lg bg-base color-base text-chat-base font-medium leading-tight tracking-chat-tight shadow-tooltip`, padding 10px x 6px, arrow, text `max-w-56`.
- No UnoCSS hacks: preset tokens and named shortcuts only; a missing value becomes a named shortcut in the uno preset. No bracket classes, `!` overrides or static inline `style` in component code. Only motion writes styles from code (`element.animate`, or a CSS variable the preset declares). No new `.css`.
- Plugin API unchanged: `ctx.ui.Tooltip`, `ctx.ui.TruncatedText`, `ctx.ui.Chip` `tooltip` keep their props.
- Repo rules: no raw `createSignal`/`createEffect` in new code (`createStore`, `createMemo`, `@solid-primitives/*`); no `as`/`any`; functions, no classes; no code comments; imports in three sorted groups.
- Lanes commit locally, never push, never run tests (typecheck, lint, build only). The orchestrator runs every test.
- CONCIV-126 (`feat/uno-preset-thin`) also edits kit styles (button base, kit CSS layer). Rebase on main before Task 4 if it has landed.

## Review Focus

1. A trigger that unmounts while its tooltip shows (a list row removed, a member that leaves): the tooltip closes and no stale content stays. Task 1 journey step.
2. Content that changes while open (`Copy` turns to `Copied` on click): the label shows the new text and resizes without closing. Task 2 journey step.
3. A disabled `Root` or trigger: pointing at it never opens the one tooltip, and does not end a warm window either. Task 1 journey step.
4. The popped-out window (`pip.$sessionId`): its tooltip renders in that window, not the main page. Task 4 e2e step.
5. A controlled `open` on one call site: it opens the one tooltip for that trigger only, and `onOpenChange` fires for it alone. Task 1 journey step.

---

### Task 1: The one tooltip (provider, call-site root, states, look)

**Files:**

- Modify: `packages/ui-kit-system/src/tooltip.tsx` (rewrite)
- Create: `packages/ui-kit-system/src/tooltip-provider.tsx` (the one machine and the one label)
- Modify: `packages/ui-kit-system/src/environment.tsx` (the kit's `EnvironmentProvider` = Ark's `EnvironmentProvider` around a `Tooltip.Provider`, instead of a re-export)
- Delete: `packages/ui-kit-system/src/tooltip-group.tsx`
- Modify: `packages/ui-kit-system/src/tooltip-icon-button.tsx` (drop `useTooltipGroup`/`useSharedTooltip`; it is a `Tooltip.Root` around its button until Task 4 deletes it)
- Modify: `packages/ui-kit-system/src/ui-kit-system.tsx` (exports), `packages/ui-kit-system/src/README.md`
- Test: `packages/ui-kit-system/src/tooltip.stories.tsx` (journey)

**Interfaces:**

- Produces: `Tooltip = {...Ark, Provider, Root, Trigger, Positioner, Content, Arrow, ArrowTip, Context, Group}`.
  - `Provider(props: {openDelay?: number; warmWindow?: number; travel?: number; lean?: number; fuse?: boolean; children: JSX.Element})` with defaults `{openDelay: 400, warmWindow: 300, travel: 320, lean: 0, fuse: false}`.
  - `Root(props: Ark.RootProps)`: joins the nearest `Provider`; with none, it wraps itself in one.
  - `Group` is `Provider` (kept only until Task 4).
  - `useTooltipProvider(): TooltipProviderApi | undefined`.
  - `EnvironmentProvider(props: Ark's EnvironmentProviderProps)`: renders the one `Tooltip.Provider` inside Ark's; a nested `Tooltip.Provider` replaces it for its subtree.

- [ ] **Step 1: Write the failing journey `OneTooltip` in `tooltip.stories.tsx`**: three `Tooltip.Root` call sites under one `EnvironmentProvider` ("Copy", "Paste", "Cut", top), one disabled root ("Locked"), one controlled root (`open` from a story store, "Pinned"), one root whose trigger unmounts on a button. Steps, each with `waitFor` on `getByRole('tooltip')`:
  - hover Copy: no tooltip at once, then `toHaveTextContent('Copy')` (cold);
  - unhover, re-hover Paste within the warm window: shows Paste with no delay;
  - unhover, wait out 300ms, hover Cut: delayed again;
  - Tab to Copy: shows Copy at once;
  - press and hold Copy with the mouse (pointer down): no tooltip while held;
  - touch-hold Cut (`user.pointer` with a touch pointer, held 500ms): shows Cut; a touch that moves 11px before 500ms shows nothing;
  - hover Locked: no tooltip;
  - set Pinned open: tooltip shows Pinned, and only Pinned's `onOpenChange` got `true`;
  - show the unmounting trigger's tooltip, remove the trigger: `queryByRole('tooltip')` is null;
  - only one `role="tooltip"` exists at every step (`getAllByRole('tooltip').length === 1` when open).
- [ ] **Step 2: Run it and see it fail**: `cd apps/storybook && pnpm exec vitest run tooltip` (after `TURBO_CONCURRENCY=70% pnpm turbo run build --filter=@conciv/ui-kit-system`). Expected: FAIL (`Tooltip.Provider` undefined).
- [ ] **Step 3: Implement `tooltip-provider.tsx`**: one `useTooltip` machine (Ark) with `ids`, `positioning: {strategy: 'fixed', gutter: 6, ...active}`, `openDelay` from the active member (`0` while warm or reduced motion), `closeDelay` 80; a `createStore` registry of members keyed by trigger value (`{positioning, openDelay, closeDelay, disabled, onOpenChange, content}`); the warm window as a `@solid-primitives/timer` after close; touch hold (500ms, 10px) and press-keeps-closed as today's `GroupRoot` does them; one `LayerPortal` + `Ark.Positioner` + `Ark.Content` rendering the active member's content in the group look with its arrow, `role="tooltip"`, and `popIn` on cold open.
- [ ] **Step 4: Implement `tooltip.tsx`**: `Root` registers a member (value from `ids.trigger` or `createUniqueId`), and provides Ark's tooltip context (`Ark.RootProvider`) with the one machine's api scoped to its value: `open` = `api.open && api.triggerValue === value`, `getTriggerProps(p)` = `api.getTriggerProps({...p, value})`, `setOpen(open)` sets the trigger value first. Several `Trigger value` inside one `Root` map to their own values. `Positioner` renders its children only; `Content` hands its children to the member; `Arrow`/`ArrowTip` render nothing (the one label owns its arrow). `Trigger` stays `nativeFocusPart(Ark.Trigger, 'button')`.
- [ ] **Step 5: Run the journey and the kit e2e**: `pnpm exec vitest run tooltip` in `apps/storybook`, then `TURBO_CONCURRENCY=70% pnpm turbo run test --filter=@conciv/ui-kit-system`. Expected: PASS, including `agent.e2e.test.tsx` "a tooltip group whose buttons leave while one shows its tooltip".
- [ ] **Step 6: Commit** `feat(ui-kit-system): one tooltip per widget on one zag machine, behind Ark's tooltip API (CONCIV-130)`.

### Task 2: Move: glide, swap, lean, fuse

**Files:**

- Modify: `packages/ui-kit-system/src/tooltip-provider.tsx`
- Modify (only if a value is missing): `packages/uno-preset/src/*` for a named shortcut
- Test: `packages/ui-kit-system/src/tooltip.stories.tsx`

**Interfaces:**

- Consumes: Task 1's `Provider` and its member registry.
- Produces: no new exports.

- [ ] **Step 1: Add journey steps to `OneTooltip`**:
  - with Copy showing, hover Paste: Paste shows at once with `getAllByRole('tooltip').length === 1`, and the Copy text is gone after the swap;
  - with Paste showing, click "Rename to Copied" (changes Paste's content): the tooltip shows `Copied` and stays open;
  - a second story `LeanAndFuse` (`lean={6} fuse`): while hovering Copy, before it opens, an element with `data-part="fuse"` exists; it shows Copy after the delay.
- [ ] **Step 2: Run and see the new steps fail.**
- [ ] **Step 3: Implement the move in `tooltip-provider.tsx`** from today's `tooltip-group.tsx` (git history): on a trigger value change while open (`onTriggerValueChange` with `open` true, not reduced motion), keep the leaving layer and `swapOut` it in the direction of travel (`across` when stacked), `swapIn` the new layer, and glide the box and arrow from the old geometry to the new with `element.animate` (`springEasing({duration: travel, bounce: 0.1})`). Lean runs on `createFrameLoop` with `leanStep`/`leanRotation` when `lean > 0`; fuse is today's `Fuse` keyed to the arming member. Keyboard focus (instant) and reduced motion skip all of it.
- [ ] **Step 4: Run the journey and the kit tests.** Expected: PASS. Then the orchestrator checks reduced motion by hand in Chromium and Firefox (Playwright `reducedMotion: 'reduce'` on the Storybook story): no delay, no glide, no pop.
- [ ] **Step 5: Commit** `feat(ui-kit-system): the one tooltip glides and swaps between triggers, with lean and fuse (CONCIV-130)`.

### Task 3: Clipped text on the one tooltip

**Files:**

- Modify: `packages/ui-kit-system/src/truncated-text.tsx` (rewrite on `Tooltip.Root`)
- Modify: `packages/ui-kit-chat/src/tools/styled/chip.tsx`, `packages/frontend-defaults/src/composer/session-selector.tsx`, `packages/ui-kit-chat/src/styled/thread.tsx`
- Modify: `packages/ui-kit-system/src/ui-kit-system.tsx` (drop `TruncatedTextGroup`, `useSharedTooltip`, `createClipReveal`, `revealTriggerProps`, `CLIP_REVEAL`, their types)
- Test: `packages/ui-kit-system/src/truncated-text.stories.tsx`

**Interfaces:**

- Consumes: Task 1's `Tooltip.Root` (`disabled` while not clipped).
- Produces: `TruncatedText(props: {text: string; class?: string; side?: 'top' | 'bottom' | 'left' | 'right'; children?: JSX.Element})` unchanged.

- [ ] **Step 1: Update the `truncated-text` story journey**: a clipped and an unclipped `TruncatedText` side by side: hovering the clipped one shows its full text in the one tooltip; hovering the unclipped one shows none; moving from a button tooltip to the clipped text glides (one tooltip).
- [ ] **Step 2: Run and see it fail.**
- [ ] **Step 3: Implement**: `TruncatedText` is a `Tooltip.Root` whose `disabled` is "not clipped" measured on pointer enter and focus; the chip's clip reveal becomes the same `TruncatedText`-style root; `TruncatedTextGroup` callers drop the wrapper.
- [ ] **Step 4: Run the story and `turbo run test --filter=@conciv/ui-kit-system --filter=@conciv/ui-kit-chat`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(ui-kit-system): clipped text reveals through the one tooltip (CONCIV-130)`.

### Task 4: TooltipIconButton and Tooltip.Group go

**Files:**

- Delete: `packages/ui-kit-system/src/tooltip-icon-button.tsx`; drop `Group` from `Tooltip`
- Modify (callers become `Tooltip.Root` + kit `Button`, `Tooltip.Group` becomes nothing inside the widget): `ui-kit-system` `clipboard-copy-button.tsx`, `tags-input.tsx`, `password-input.tsx`, `hotkey-recorder.tsx`, `test/utils/agent.tsx`, `test/e2e/agent.e2e.test.tsx`, `tooltip.stories.tsx`; `ui-kit-chat` `action-bar.tsx`, `branch-picker.tsx`, `composer.tsx`, `primitives/composer/composer-actions.tsx` (+ story), `tools/styled/code-block.tsx`, `styled/trace/output-block.tsx`; `frontend-defaults` `shell/session-header.tsx`, `routes/quick.lazy.tsx`, `shell/address-bar.tsx`, `composer/session-selector.tsx`, `shell/refresh-button.tsx`, `shell/notices.tsx`, `pane/pane-composer.tsx`, `composer/connected-agents.tsx`, `composer/actions.tsx`, `shell/title-bar/title-bar.stories.tsx`; `frontend-app-api/src/plugin/ui.tsx`
- Modify: `apps/storybook/src/storybook/preview.tsx` (an `EnvironmentProvider` decorator; `__root.tsx` and the pop-out route already render the kit's `EnvironmentProvider`, so they get the one tooltip with no change)
- Test: `frontend-defaults/test/e2e/shell.e2e.test.tsx`, `sessions.e2e.test.tsx`

**Interfaces:**

- Consumes: Tasks 1 to 3.
- Produces: no `TooltipIconButton`, `TooltipIconButtonProps`, `Tooltip.Group` exports. `ClipboardCopyButton` props unchanged.

- [ ] **Step 1: Update tests first**: the shell e2e test at line 267 ("a composer toolbar button shows its TooltipGroup label…") keeps its steps and is renamed to "a composer toolbar button shows the tooltip on hover and on Tab focus…"; add one step to it: hover the composer's send button, then the header's New session button within 300ms: the tooltip shows "New session" at once. Add a step to the sessions e2e pop-out journey: in the popped-out window, hovering a header button shows `role="tooltip"` in that window's document.
- [ ] **Step 2: Run them and see the new steps fail.**
- [ ] **Step 3: Migrate every caller listed**: `<TooltipIconButton tooltip="X" shortcut="K" side="bottom" …>` becomes `Tooltip.Root positioning={{placement: 'bottom'}}` + `Tooltip.Trigger asChild` on the kit `Button` (`variant`, `size` as before) + `Tooltip.Positioner`/`Tooltip.Content` with `X` and `<Kbd>K</Kbd>`; `keepOpenOnClick` becomes `closeOnClick={false}`; `ClipboardCopyButton`'s "Copied" text is its content. Add the Storybook decorator.
- [ ] **Step 4: Run** `TURBO_CONCURRENCY=70% pnpm turbo run test --filter=@conciv/ui-kit-system --filter=@conciv/ui-kit-chat --filter=@internal/frontend-defaults`, then the full Storybook suite (`cd apps/storybook && pnpm exec vitest run`). Expected: PASS.
- [ ] **Step 5: Commit** `refactor: TooltipIconButton and Tooltip.Group go (CONCIV-130)`.

### Task 5: Native title tooltips, plugin API, docs, changeset

**Files:**

- Modify: `frontend-defaults/src/pane/status-bar.tsx:127`, `settings/settings-ui.tsx:28`, `settings/shortcuts-list.tsx:206`, `shell/address-bar.tsx:144` (`title=` on a span becomes a `Tooltip.Root` or `TruncatedText`, whichever the text is: a reason/note is a tooltip, the clipped root path is `TruncatedText`)
- Verify unchanged: `frontend-plugin-api/src/host-apis.ts` `UiTooltipProps`, `ctx.ui.TruncatedText`, `ctx.ui.Chip`
- Modify: READMEs that name the deleted parts (`ui-kit-system/src/README.md`, `ui-kit-chat` READMEs, `frontend-defaults/src/composer/README.md`, `plugins/try-it/README.md`)
- Create: `.changeset/one-tooltip.md` (`'@conciv/app': patch`)

- [ ] **Step 1: Add e2e steps** where each span lives today (status bar chip reason in `sessions.e2e`, settings note in `settings.e2e`): hovering shows the text in `role="tooltip"`.
- [ ] **Step 2: Run and see them fail.**
- [ ] **Step 3: Implement**, update READMEs, add the changeset, `pnpm conciv-publish check-changesets --require-coverage --base origin/main`.
- [ ] **Step 4: Run** `pnpm test:affected` and `pnpm typecheck:affected` with `TURBO_CONCURRENCY=70%`, `pnpm lint`, `fallow audit`. Expected: green.
- [ ] **Step 5: Commit** `feat(frontend-defaults): the last native title tooltips use the one tooltip (CONCIV-130)`.
