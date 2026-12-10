# Thin UnoCSS preset Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** `@internal/uno-preset` holds only what two or more packages share; every single-use item moves into the code that uses it, with no visual change.

**Architecture:** The blocklist starts allowing arbitrary values (brackets) but keeps colors on tokens. The theme then renames its `chat-*` scales to Wind4's own keys. After that, each consumer package takes back its single-use shortcuts, rules and variants: as plain or bracket classes in the file, or as a `<thing>-classes.ts` module when several files of one package share them. The preset ends as about ten files.

**Tech Stack:** UnoCSS 66.13 (`presetWind4`, `@unocss/preset-typography`), Solid, Storybook 10 (four theme projects, axe), oxlint plugin `@internal/oxlint-plugin`.

**Spec:** `docs/specs/uno-preset-thin.md`. Every item, its users and its verdict: `docs/specs/uno-preset-thin-inventory.md`, regenerated 2026-12-10 from `feat/design-tokens` 339ac243b1 (118 keep, 24 theme, 31 delete or cut, 207 port).

**Base:** `main` after [#1503](https://github.com/conciv-dev/conciv/pull/1503) (FIR-122 design tokens) merges. Worktree `../aidx-thin`, branch `feat/uno-preset-thin`.

## Global Constraints

- No visual change is the bar. Any story that changes in the screenshot diff is either fixed or shown to the maintainer.
- A name stays in the preset only if two or more packages use it, or it is preset machinery (spec, "What the preset keeps").
- Brackets are allowed. Colors stay on tokens through the existing lint rule `conciv/no-color-literal` (FIR-122), the only color check; the blocklist gets none. Blocked by the blocklist: margin except `m*-auto`, `z-<n>` and `z-[…]`, `!` on any utility.
- A shortcut used in one file is written out in that file. If the file repeats it, it becomes a `const` at the top of the file. It is never exported across packages.
- A shortcut used by several files of one package becomes one `<thing>-classes.ts` beside its users. The pattern is `packages/ui-kit-chat/src/styled/turn-classes.ts`.
- A component's `@keyframes` stay in the preset's theme `animation.keyframes`, named after the component.
- The FIR-122 color class names (`colors.ts`) are outside this plan: they stay as they are.
- No new `.css` files. No comments in code. No `as`, `any` or `@ts-ignore`.
- `@internal/uno-preset` has a test budget of 1. Every preset assertion goes into the one journey test, `packages/uno-preset/test/unit/antfu-class-names.unit.test.ts`. Other packages add no tests for this work.
- Lanes run no tests and no Storybook. Fable runs them.
- Every lane commits locally, does NOT push and does NOT open a PR.

## Theme scales: devframe's way (maintainer, 2026-12-10)

devframe's shared config (`_ref/devframe/design/uno.config.ts`) puts `@antfu/design` over plain Wind4. It overrides almost nothing:

- a border-color preflight, one theme color and a few shortcuts;
- the eight named z layers.

Its code writes plain Wind4: `rounded`, `rounded-lg`, `rounded-full`, `duration-300`, `font-mono`. There are no parallel `chat-` scales. We do the same. Where a skin really varies a value, we point that Wind4 key at the skin variable, and everything else is Wind4's own number.

- **Radius.** Four Wind4 keys and `pill`, on five skin variables `--chat-radius-<key>`; the skin contract's 8 radius tokens become these 5. A pill is not `full`: the skins disagree (999px / 2px), and Wind4 hard-codes `rounded-full` to round, ignoring the theme. `rounded-full` stays Wind4's own, always round (maintainer, 2026-12-10).

  | Today (uses)                                          | conciv / terminal   | Becomes        | conciv / terminal after |
  | ----------------------------------------------------- | ------------------- | -------------- | ----------------------- |
  | `rounded-chat-chip` (10)                              | 3px / 0             | `rounded-xs`   | 3px / 0                 |
  | `rounded-chat-sm` (48), `-md` (8), `-surface-sm` (53) | 4 / 2, 4 / 2, 4 / 0 | `rounded-sm`   | 4px / 2px               |
  | `rounded-chat-surface-md` (63)                        | 8px / 2px           | `rounded-lg`   | 8px / 2px               |
  | `rounded-chat-lg` (8), `-surface-lg` (7)              | 11 / 3, 12 / 3      | `rounded-xl`   | 12px / 3px              |
  | `rounded-chat-pill` (65)                              | 999px / 2px         | `rounded-pill` | 999px / 2px             |

  Visible change: in terminal, surface-sm goes from 0 to 2px; in conciv, `lg` goes from 11px to 12px. The screenshot diff shows both.

- **Motion.** Both skins use the same durations, so durations become Wind4 numbers, and the `--chat-duration-*` variables are deleted:
  - `duration-chat-fast` becomes `duration-120`;
  - `duration-chat-normal` becomes `duration-200`;
  - `duration-chat-slow` becomes `duration-300`;
  - `duration-chat-show` (0 uses) is deleted.

  The two skins set different curves, so Wind4's `ease-out` points at `--chat-ease` (`ease-chat`, 45 uses) and `ease-in-out` at `--chat-ease-in-out` (5). `ease-chat-expo` (10 uses) becomes a third Wind4-style key, `ease-expo`, on `--chat-ease-expo`. `ease-chat-drawer` is ported to `drawer.tsx`.

- **Fonts.** `font-sans`, `font-mono`, `font-display` (spec).
- **z layers.** devframe's eight names, as `shortcuts` in antfu's form (`'z-dropdown': 'z-[…]'`). The blocklist blocks `z-<n>` and `z-[…]`, as antfu's `RE_PLAIN_Z_INDEX` does. The widget overlays any host page, so the values stay at the top of the int range, and today's two groups keep their order: no visual change.

  | Layer                                                                     | Value      | Today's sites                                                                                                                                                                  |
  | ------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
  | `z-modal-backdrop`, `z-drawer-backdrop`, `z-toast`                        | 2147483646 | dialog and drawer backdrops, drawer swipe area, notice context, launcher drag preview; iOS error banner (z-50 today)                                                           |
  | `z-modal-content`, `z-drawer-content`, `z-dropdown`, `z-tooltip`, `z-nav` | 2147483647 | dialog and drawer top layer; select, combobox, color picker, popover, list panel, hover card (`z-dropdown`); tooltip, tooltip group (`z-tooltip`); launcher edge tab (`z-nav`) |
  | `z-floating-panel`                                                        | 999999     | floating panel, topmost                                                                                                                                                        |
  | `z-playground-host`                                                       | 2147483000 | `apps/site` playground shell                                                                                                                                                   |

  devframe adds its own names beyond antfu's eight the same way (`z-floating-anchor`, `z-command-palette`).

  **Stacking inside one component** (`z-0`, `z-1`, `z-2`, `z-3`, `z-10`, `-z-1`, `-z-10`; 14 sites in thread overlay, status group, panel place, quick pane, code block, session selector, session preview, permission strip, settings tab, floating panel handles, drawer, whiteboard overlay, combobox story): each site first drops the z-index by DOM order or `isolate`. A site that cannot do that is listed in the task report with what it must sit over, for the maintainer to name, before it moves.

## Review Focus

1. **A ported class string reorders a cascade.** A shortcut expanded in place can land after a utility that used to beat it. Task 0's screenshot diff catches it, and each port task reruns the diff for its package's stories.
2. **A name built at runtime** (`` `anim-dot${i}` ``, `` `rounded-chat-${size}` ``) counts as unused in the scan but is used. Every delete and rename step greps the stem and template strings first.
3. **Plugin sheets.** Plugins build with `pluginSheetConfig`, so a shortcut that moves out of the preset must still reach a plugin that used it. Task 7 builds every plugin and runs the plugin stories.
4. **Keyframes lose their theme `animation` entry.** A component that keeps `animate-<name>` needs its keyframes in the theme. Task 3 adds an assertion to the journey test that every `animate-*` class used in source resolves to CSS.
5. **The dark and terminal skins.** The radius and font renames point at skin variables, so a wrong key only shows in one skin. The screenshot diff covers all four themes.

---

### Task 0 (Fable): Baseline

- [ ] **Step 1:** After #1503 merges: `git worktree add ../aidx-thin -b feat/uno-preset-thin origin/main`, then `pnpm install`.
- [ ] **Step 2:** Build Storybook. Shoot every story in all four themes into `scratchpad/thin/before/`, using the FIR-122 shot tooling (`node_modules/.fir122/shoot-themes.mjs`, reused from the aidx-tokens scratch).
- [ ] **Step 3:** Rerun the audit (`scratchpad/preset-audit-2/per-file.mjs` and `verdict.py`) on the worktree. If any verdict differs from the inventory, regenerate `docs/specs/uno-preset-thin-inventory.md` and commit it with the plan.

### Task 1: The blocklist allows brackets

**Files:**

- Modify: `packages/uno-preset/src/blocklist.ts`
- Test: `packages/uno-preset/test/unit/antfu-class-names.unit.test.ts`

**Interfaces:** `blocklist: BlocklistRule[]` loses the bracket entry. Nothing is added: colors are the lint rule's job.

- [ ] **Step 1: Extend the journey test.** Rename it to `'each class resolves to its skin variable, prose to the skin tokens, and brackets generate while margins do not'`. Add:

```ts
const blocked = async (token: string) => (await generator.generate(new Set([token]), {preflights: false})).css === ''
for (const allowed of ['w-[3.25rem]', 'grid-cols-[1fr_auto]', '[background:var(--chat-surface)]', 'mx-auto'])
  expect(await blocked(allowed), allowed).toBe(false)
expect(await blocked('mt-2')).toBe(true)
```

- [ ] **Step 2:** Run the test. Expected: FAIL on `w-[3.25rem]`.
- [ ] **Step 3:** In `blocklist.ts`, delete `BRACKET` and its entry.
- [ ] **Step 4:** Rerun. Expected: PASS. Then `pnpm conciv-publish check-uno-blocklist` and `pnpm lint`.
- [ ] **Step 5:** Commit `feat(uno-preset): arbitrary values are allowed`.

### Task 2: The theme uses Wind4's names

**Files:**

- Modify: `packages/uno-preset/src/{theme,type-scale,radius,fonts,easing,duration,motion}.ts`. After this task, type scale, radius and fonts live in `theme.ts`, easing in `motion.ts`; `type-scale.ts`, `radius.ts`, `fonts.ts`, `easing.ts`, `duration.ts` are gone.
- Modify: the skin contract and its sources in `packages/ui-kit-system/src` (`skin-contract.ts`, `skin-conciv.ts`, `skin-terminal.ts`, `derived-tokens.ts`, `tokens.css`) and their docs (`packages/ui-kit-system/docs/*.md`).
- Modify: every call site in `packages/` and `apps/` (`rg -l 'text-chat-|rounded-chat-|font-chat|ease-chat|duration-chat|chat-radius-|chat-duration-|chat-show-delay'`), CSS files included (`packages/ui-kit-chat/src/theme/tokens.css`, `packages/plugins/recorder/src/assets/player-theme.css`).
- Test: the journey test.

**Interfaces:** These theme keys, and no others for these scales:

- `text`: `2xs` (micro), `xs`, `sm`, `md`, `base` (body), `lg`, all on `var(--chat-text-*)` with today's line heights.
- `font`: `sans`, `mono`, `display`.
- `radius`: `xs`, `sm`, `lg`, `xl`, `pill`, each on `var(--chat-radius-<key>)`; `rounded-full` stays Wind4's own (always round). The skin contract's 8 radius tokens become these 5:

  | Old token (and class)                  | New token and class                | conciv / terminal |
  | -------------------------------------- | ---------------------------------- | ----------------- |
  | `chat-radius-chip`                     | `chat-radius-xs`, `rounded-xs`     | 3px / 0           |
  | `chat-radius-sm`, `-md`, `-surface-sm` | `chat-radius-sm`, `rounded-sm`     | 4px / 2px         |
  | `chat-radius-surface-md`               | `chat-radius-lg`, `rounded-lg`     | 8px / 2px         |
  | `chat-radius-lg`, `-surface-lg`        | `chat-radius-xl`, `rounded-xl`     | 12px / 3px        |
  | `chat-radius-pill`                     | `chat-radius-pill`, `rounded-pill` | 999px / 2px       |

- `ease`: `out` on `var(--chat-ease)`, `in-out` on `var(--chat-ease-in-out)`, `expo` on `var(--chat-ease-expo)`.
- `duration`: no theme key. Call sites write Wind4 numbers: `duration-chat-fast` becomes `duration-120`, `-normal` becomes `duration-200`, `-slow` becomes `duration-300`. The tokens `chat-duration-fast`, `chat-duration-normal` and `chat-duration-slow` are deleted. `chat-show-delay` stays: it is `MIN_DELAY.ms` from `@conciv/types`, the one source the router's pending delay also reads, not a duration step, and every `var(--chat-duration-*)` inside a bracket or CSS becomes its number in ms.

Kept as they are: `leading-chat`, `leading-chat-gutter`, `tracking-chat-caps`, `tracking-chat-tight`, `shadow-chat-lg`.

- [ ] **Step 1: Assert the new names in the journey test.** Add pairs to `classVariables`:
  - `['text-md', '--chat-text-md']`, `['text-2xs', '--chat-text-micro']`, `['text-base', '--chat-text-body']`
  - `['font-sans', '--chat-font']`, `['font-mono', '--chat-mono']`
  - `['rounded-pill', '--chat-radius-pill']`, `['rounded-lg', '--chat-radius-lg']`
  - `['ease-out', '--chat-ease']`, `['ease-expo', '--chat-ease-expo']`

  Then: `for (const gone of ['text-chat-md', 'rounded-chat-sm', 'font-chat', 'ease-chat', 'duration-chat-fast']) expect(await blocked(gone), gone).toBe(true)`.

- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3:** Rename the theme keys and the skin tokens. Rewrite every call site with a word-boundary `sed` per old to new pair; variant prefixes stay, and template strings are rewritten by hand (`rg` each stem in template strings before its key goes).
  - `text-chat-2xs` (10.5px) and `text-chat-base` (12.5px) become the nearest step above (spec): `text-xs` (11px) and `text-md` (13px).
  - `text-chat-xl` (22px) becomes `text-[1.375rem]` at its 2 sites.
  - `leading-chat-tight` becomes `leading-[1.2]`.
  - `ease-chat-drawer` becomes `ease-[cubic-bezier(0.32,0.72,0,1)]` in `drawer.tsx`.
  - `tokens.css` follows the skin sources the way FIR-122 made it: if a script generates it, run the script, never hand-edit.
  - Add the blocklist rule for retired names: `/^(?:[\w-]+:)*-?(?:bg|text|color|border|ring|outline|fill|stroke|divide|rounded|font|ease|duration)-chat(?:-|$)/`. Message: `'retired chat- name: use the Wind4 key or the antfu color name (docs/specs/uno-preset-thin.md)'`.
- [ ] **Step 4:** Run the test (PASS), then `pnpm lint`, `pnpm conciv-publish check-uno-blocklist`, `TURBO_CONCURRENCY=70% pnpm typecheck:affected` and `TURBO_CONCURRENCY=70% pnpm build:affected`.
- [ ] **Step 5:** Commit `refactor(uno-preset): the theme points Wind4's own keys at the skin`.
- [ ] **Step 6 (Fable):** Run the screenshot diff. Expected changes only: the 2xs and base sites, terminal surface-sm 0 to 2px, conciv lg 11 to 12px. I show them to the maintainer.

### Task 3: prose-chat on the built-in `sm` size, without `!`

**Files:**

- Modify: `packages/uno-preset/src/shortcuts.ts` (`prose-chat`)
- Modify: `packages/uno-preset/src/typography.ts`, which then moves into `uno-preset.ts`
- Test: the journey test

Typography's layer (`-20`) sorts before utilities, so `max-w-none` and `leading-[1.45]` win without `!`. Switching the base from `prose-default` (16px) to `prose-sm` (14px) removes `text-[0.875rem]`. `cssExtend` keeps every override below, because each differs from the `sm` value it replaces:

| Selector         | Ours                                                                                                             | Built-in `sm`                                                                                |
| ---------------- | ---------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `p`              | margin `0 0 0.5rem`                                                                                              | `1.1428571em 0`                                                                              |
| `ul,ol`          | margin `0 0 0.5rem`, padding-left `1.25rem`                                                                      | margin `1.1428571em 0`, padding-inline-start `1.5714286em`                                   |
| `li`             | margin `0.125rem 0`, padding-left `0`                                                                            | margin `0.2857143em 0`                                                                       |
| `h1…h6`          | margin `0.75rem 0 0.375rem`, weight 600, tracking `-0.01em`, line-height 1.3                                     | per heading: h1 `0 0 0.8em` at 2.1428571em, h2 `1.6em 0 0.8em`, …                            |
| `h1`, `h2`, `h3` | `1.15em`, `1.07em`, `1em`                                                                                        | `2.1428571em`, `1.4285714em`, `1.2857143em`                                                  |
| `blockquote`     | margin `0 0 0.5rem`, padding-left `0.625rem`, 2px strong border, secondary text, upright, weight 400             | margin `1.3333333em 0`, padding-inline-start `1.1111111em`, italic                           |
| `pre`            | margin `0.5rem 0`, padding `0.625rem 0.75rem`, radius `0.5625rem`, `0.75rem/1.5`                                 | margin `1.6666667em 0`, padding `0.6666667em 1em`, radius `0.25rem`, `0.8571429em/1.6666667` |
| `code`           | fill-strong background, `1px 5px` padding, radius 5px, weight 400, wrap anywhere; no `::before`/`::after` quotes | no background, backtick pseudo-elements, `0.8571429em`                                       |
| `kbd`            | no box shadow                                                                                                    | ring box shadow                                                                              |
| `pre code`       | transparent background, no padding, inherit size                                                                 | (inherits `pre`)                                                                             |

- [ ] **Step 1:** Add to the journey test: `prose-chat`'s CSS contains no `!important`, and its rule uses the `sm` font size `0.875rem`. Add `expect(cssOf('prose-chat')).not.toContain('!important')`.
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3:** Set `prose-chat` to `prose-sm max-w-none leading-[1.45] [overflow-wrap:anywhere] [&>:first-child]:mt-0 [&>:last-child]:mb-0`. Move the `presetTypography({...})` call into `uno-preset.ts` and delete `typography.ts`.
- [ ] **Step 4:** Run the test (PASS). Commit `refactor(uno-preset): prose-chat sits on the built-in sm size with no ! overrides`.
- [ ] **Step 5 (Fable):** Run the screenshot diff on the markdown and streamdown stories. Properties that `cssExtend` leaves to the size preset (h4 margins, image and video margins, nested list `p` margins) now take the `sm` values; I show any visible change to the maintainer.

### Task 4: No `!` overrides

About 50 sites in 12 files (Fable's scan, 2026-12-10):

- `setting-fields.tsx` (13), `place.tsx` (11), `session-header.tsx` (7), `zoomable-image.tsx` (5)
- `fab.tsx` (3), `harness-model-selector.tsx` (3), `whiteboard/inbox.tsx` (3), `attachment-ui.tsx` (2)
- `plugin-composer-pills.tsx`, `launcher/drag.tsx`, `tags-input.tsx`, `drawer.stories.tsx` (1 each)

**Files:** those 12, plus the component each one overrides. Test: the journey test.

`session-header.tsx` also passes `RAIL_MENU_CONTENT_STYLE`, an inline style object for `--chat-canvas`, `--chat-border` and `--chat-radius-sm`: it becomes the classes `bg-secondary border-base rounded-sm` on `RAIL_MENU_CONTENT` with the same base fix, and the const and `style=` go.

- [ ] **Step 1:** Add to the blocklist assertions: `'!p-0'`, `'hover:!bg-active'` and `'!size-5'` are blocked.
- [ ] **Step 2:** Run the test. Expected: FAIL.
- [ ] **Step 3:** For each site, find the base class it fights: the kit component's own class string, or a shortcut. Then fix the base, by either:
  - a component variant (a prop the base reads), or
  - moving the value out of the base so the caller sets it.

  A `!` may not be replaced with a more specific selector or a bracket that wins the cascade some other way. List each site in the commit body: file, the old `!` class, and the base change that replaced it.

- [ ] **Step 4:** Add the blocklist rule `/^(?:[\w-]+:)*!/`, message `'no ! override: fix the base class it fights (a variant, or a base that does not set the value)'`. Run the test (PASS), `pnpm lint`, typecheck and build.
- [ ] **Step 5:** Commit `refactor: no ! overrides; each base takes a variant instead`.

### Task 5: Port ui-kit-system's single-use items

**Port** (inventory rows whose packages are `ui-kit-system` alone; 78 items):

- `controls.ts`: 30 items, into `packages/ui-kit-system/src/control-classes.ts` for the classes the inventory says several files share, and inline for the others.
- `loader.ts` with its preflight: into `loader.tsx`. Its keyframes go to theme `animation.keyframes` as `loader-*`. Its `@property` registrations stay a preflight only if no component-side form works; the commit says which.
- `motion.ts` (17), `variants.ts` (20, into bracket variants such as `data-[state=on]:` and `[@media(hover:hover)]:`).

**Delete:** the inventory's DELETE rows in these files, after a stem grep.

- [ ] **Step 1:** For each item, replace each use with the item's expansion: read it from the preset source, not by guess. Keep the class order the expansion had. Remove the item from the preset. A value an expansion repeats is written once in the destination file as a `const` (the drawer curve `cubic-bezier(0.32,0.72,0,1)`, today in 7 places, becomes one `const` in `drawer.tsx`).
- [ ] **Step 2:** Run `pnpm lint`, `pnpm conciv-publish check-uno-blocklist`, `TURBO_CONCURRENCY=70% pnpm typecheck:affected` and `build:affected`.
- [ ] **Step 3:** Commit `refactor(ui-kit-system): single-use preset items live in the kit`. Its body is the list of ported items with their destination files.
- [ ] **Step 4 (Fable):** Run the screenshot diff for ui-kit-system's stories. Expected: no change.

### Task 6: Port ui-kit-chat and ui-kit-chat-tools' single-use items, and name the z layers

**Port** (64 items):

- `trace.ts` (26), into `packages/ui-kit-chat/src/styled/trace-classes.ts` (the rail parts shared by several files) and inline.
- `chat.ts` (7+1), `code-surface.ts` (5+2), `column.ts` (2), `gutter.ts` (8), `motion.ts` (4), `variants.ts` (9).
- The `json-tree` rule: into `packages/ui-kit-chat/src/styled/json-tree-classes.ts`, as arbitrary variants on the root (`[&_[data-part=branch]]:h-full`).

**z layers:** add the layers from "Theme scales: devframe's way" to `shortcuts.ts`. Move every site in that table. For stacking inside one component, drop the z-index (DOM order or `isolate`), or list the site for the maintainer. Add antfu's rule `/^(?:[\w-]+:)*-?z-(?:\d+|\[[^\]]+\])$/`, message `'no plain z-index: use a named layer (z-dropdown, z-modal-content …)'`. Extend the journey test: `z-10` and `z-[5]` are blocked, and `z-dropdown` resolves to `2147483647`.

- [ ] **Step 1:** Port as in Task 5, Step 1.
- [ ] **Step 2:** Run the journey test for the z layers (FAIL, then PASS after the move). Each in-component site drops its z-index or is listed for the maintainer; none moves to a guessed name.
- [ ] **Step 3:** Run lint, the blocklist check, typecheck and build.
- [ ] **Step 4:** Commit:
  - `refactor(ui-kit-chat): single-use preset items live in the chat kit`
  - `refactor: stacking uses named z layers`
- [ ] **Step 5 (Fable):** Run the screenshot diff for the chat kit and every overlay story. Expected: no change.

### Task 7: Port frontend-defaults' and the plugins' single-use items

**Port:**

- frontend-defaults (53 items):
  - `fab.ts` (14), into `packages/frontend-defaults/src/shell/fab-classes.ts` if more than one file uses them, else inline in `fab.tsx`.
  - `shortcuts.ts` (11), `motion.ts` (13), `variants.ts` (6), `shadow.ts` (4).
  - `effects.ts` (2), `density.ts` (2, with `DENSITY_CLASS`), `gutter.ts` (1), `inset.ts` (1).
- The plugins: insights (3), try-it (3), recorder (1), page (1), test-runner (1).

- [ ] **Step 1:** Port as in Task 5, Step 1. A plugin's ported classes go into its own package, and its sheet is rebuilt by `pluginSheetConfig`.
- [ ] **Step 2:** `TURBO_CONCURRENCY=70% pnpm turbo run build --filter=@conciv/plugin-*`. Every plugin builds.
- [ ] **Step 3:** Run lint, the blocklist check, typecheck and build.
- [ ] **Step 4:** Commit `refactor(frontend-defaults): single-use preset items live beside the shell and the plugins`.
- [ ] **Step 5 (Fable):** Run the screenshot diff for frontend-defaults and plugin stories, and open the widget in the playground once.

### Task 8: Delete, consolidate, document

**Files:**

- `packages/uno-preset/src/*`: the final layout is `uno-preset.ts`, `theme.ts`, `colors.ts`, `motion.ts`, `shortcuts.ts`, `rules.ts`, `variants.ts`, `blocklist.ts`, `build-shadow-css.ts`, `media.ts`, `panel.ts`.
- `packages/uno-preset/README.md`, `packages/uno-preset/src/README.md`, `AGENTS.md`, `docs/agents/code-style.md`

- [ ] **Step 1:** Delete the remaining DELETE rows, after a stem grep: `effects.ts` (4), `shadow.ts` (2), `shortcuts.ts` (2), `gutter.ts` (2), `trace.ts` (1), and the `variants.ts` and `motion.ts` rows not already gone.
  - The shared rules (density if still shared, `optical.ts`, `inset.ts`, the kept `gutter` rule) merge into `rules.ts`.
  - The kept variants stay in `variants.ts`, and the kept motion in `motion.ts`.
- [ ] **Step 2:** Run `fallow dead-code` on `packages/uno-preset`. Expected: no unused export.
- [ ] **Step 3:** Rewrite the AGENTS.md line to the spec's text: "Style with UnoCSS classes. Colors come from tokens; arbitrary values are fine for one-off geometry. Add to the preset only what two packages share. No new `.css` files." Apply the same change in `code-style.md`. Cut both READMEs to what the preset holds and the two-package rule.
- [ ] **Step 4:** Run lint, format, the blocklist check, typecheck, build and the fallow gate.
- [ ] **Step 5:** Commit `refactor(uno-preset): ten files of shared design, and the docs say so`.
- [ ] **Step 6:** Add a changeset for `@conciv/app`, since the widget's styles move.

### Task 9 (Fable): Acceptance

- [ ] **Step 1:** Rerun the audit. Expected: every remaining name is used by two packages or more, and the line count is reported.
- [ ] **Step 2:** Run the leftover checks from the spec's "No leftovers" list:
  - `rg` finds no `*-chat-*` color class, no `!` override and no plain `z-<n>`.
  - `fallow` finds no unused export.
- [ ] **Step 2b: Leaner, measured against `2ba1593209` (main before FIR-126).** The branch fails acceptance unless every line holds:
  - the whole diff outside `docs/` removes more lines than it adds;
  - `packages/uno-preset/src` goes from 32 files and 1430 lines to about 11 files and well under half the lines;
  - preset names (shortcuts, rules, theme keys) drop from the inventory's 380 to the kept set (118 plus the theme);
  - no list exists twice: no rule duplicates a lint rule, a blocklist entry or a checker (Task 1's lesson), and fallow reports no new duplicate block;
  - no alias, compatibility name or shim was added, and every `chat-` token deleted is gone from code and living docs (READMEs, AGENTS.md, `docs/agents/`); feature specs are records and stay.
- [ ] **Step 3:** Rerun the full screenshot diff against `before/` in all four themes. Every change is fixed or shown to the maintainer.
- [ ] **Step 4:** `TURBO_CONCURRENCY=70% pnpm test:affected --continue`. All four Storybook projects pass, axe included.
- [ ] **Step 5:** Build the widget and open it in the playground.
- [ ] **Step 6:** Report the kept items with their packages, the keyframes that stayed and why, and the `@property` outcome.
