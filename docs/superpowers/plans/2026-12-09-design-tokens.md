# Design Tokens Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cut the 64 named color tokens (plus the one-off `/NN` transparencies and Tailwind colors) down to one closed set of 26 role-named colors (tinted brand crimson), derived per skin, shown on a Storybook token page, checked by axe, and locked by lint.

**Architecture:** The skin contract keeps the anchors a skin sets. Borders, fills and soft tints are derived from those anchors with `color-mix()`, and are declared in every skin block, so each skin resolves its own. The skin contract and derived tokens are the only list of names: they generate `tokens.css`, the oxlint rule reads the names `tokens.css` declares, and the UnoCSS preset replaces Tailwind's colors with exactly these tokens. Old names live as temporary aliases until every call site has moved, then they are deleted.

**Tech Stack:** TypeScript, Solid, UnoCSS (presetWind4 under `@internal/uno-preset`), Storybook 10 with `@storybook/addon-vitest` and `@storybook/addon-a11y` (axe), oxlint JS plugins with `RuleTester`.

**Spec:** `docs/specs/design-tokens.md` and Linear [CONCIV-122](https://linear.app/firstweek/issue/CONCIV-122). The issue's Agent notes hold the full old-to-new table.

## Global Constraints

- Commit locally only. Do not push. Do not open a PR. One branch, one commit per step listed in each task.
- Pre-release: no aliases or shims survive the last task. Every old name is gone and every call site has moved.
- The color set is closed. Do not add, rename or split a token beyond this plan without the maintainer's OK.
- Contrast and accessibility are checked by axe through `@storybook/addon-a11y`. Never write contrast-computing code.
- Functions, not classes. No IIFEs. No `any`, `as` or `@ts-ignore`. No code comments. Solid: no raw `createSignal` / `createEffect`.
- Style with UnoCSS classes from the preset's tokens. No new `.css` files.
- No code exists for tests: no test-only option, export or branch.
- Run gates with `TURBO_CONCURRENCY=70%`: `turbo run test --filter=<pkg>` and `turbo run typecheck --filter=<pkg>`. Run `pnpm lint` before each commit. Run `fallow audit --format json --quiet --explain --gate-marker agent` before each commit.
- A test budget raise follows `docs/agents/testing.md` (list each new case, name the existing test checked and why it does not cover it).
- Changesets: one changeset covering the published packages touched (`@conciv/ui-kit-system`, `@conciv/ui-kit-chat`, `@conciv/app` for frontend-defaults, plugins), added in the last task.
- After Task 4, stop and send the maintainer screenshots of the token page in all four themes. Do not start Task 5 until they approve.

## Review Focus

1. **A skin applied on a descendant, not on `:host`.** `themeClasses()` puts the skin class on inner divs and on the plugin overlay. Derived tokens must still resolve against that skin's anchors there. Pinned in Task 1 (derived declarations in every skin block) and Task 3 (story play test).
2. **A plugin sheet** (`presetConciv({sheet: 'plugin'})`, theme preflight off) must get the same replaced colors and blocklist as the widget sheet. Pinned in Task 12, verify step.
3. **The keyword colors `transparent`, `current` and `inherit`** are used about 30 times (`bg-transparent`, `bg-current`, `after:bg-inherit`). Replacing the theme colors must keep them. Pinned in Task 12.
4. **An unknown `--chat-*` name in a template literal or inline style** (`style={{'--chat-x': …}}`) must be caught the same as in a class string. Pinned in Task 11 tests.
5. **Code blocks and diffs under terminal** must take terminal colors, both from the `--shiki-*` defaults and from the overrides. Pinned in Task 2 verify step and Task 4's axe run on the code-block stories.

---

### Task 1: The 26-token set (30 after Task 4b), the manifest, and temporary aliases (manifest deleted in Task 4e)

**Files:**

- Create: `packages/ui-kit-system/src/token-manifest.json`
- Modify: `packages/ui-kit-system/src/skin-contract.ts`, `skin-conciv.ts`, `skin-terminal.ts`, `derived-tokens.ts`
- Modify: `packages/ui-kit-system/src/scripts/generated-outputs.ts`, `check-tokens.ts`, `contract-docs.ts`
- Modify: `packages/ui-kit-chat/src/theme/tokens.css` (its thread color declarations move into `LEGACY_TOKENS`)
- Modify: `packages/uno-preset/src/colors.ts` (add the new keys, keep the old ones until Task 12)
- Regenerate: `packages/ui-kit-system/src/tokens.css`, `docs/skin-anchors.md`, `docs/plugin-tokens.md`

**Interfaces:**

- Produces: `token-manifest.json` shaped `{"color": string[], "other": string[]}`, names without the leading `--`.
  - `color` holds exactly the 26 names below.
  - `other` holds every non-color `--chat-*` name declared today in the generated `tokens.css` and in `packages/ui-kit-chat/src/theme/tokens.css` (fonts, radii, easing, durations, space, type scale, trace and inset sizes).
  - Task 11's lint rule and Task 12's cleanup read this file.
- Produces: `SKIN_SCHEME_ANCHORS` = `chat-canvas`, `chat-surface`, `chat-raised`, `chat-sunken`, `chat-backdrop`, `chat-text`, `chat-text-secondary`, `chat-text-muted`, `chat-accent`, `chat-danger`, `chat-success`, `chat-warn`, `chat-on-color`, `chat-shadow-sm`, `chat-shadow-lg`, `chat-syntax-function`, `chat-syntax-constant`.
- Produces: derived color tokens `chat-fill`, `chat-fill-strong`, `chat-border`, `chat-border-strong`, `chat-border-control`, `chat-accent-soft`, `chat-danger-soft`, `chat-success-soft`, `chat-warn-soft`.
- Produces: `LEGACY_TOKENS: Record<string, string>` in `derived-tokens.ts`. It maps each old name to `var(--<new>)` per the issue's old-to-new table. It is deleted in Task 12.

- [ ] **Step 1: Write the manifest and extend the check.** Write `token-manifest.json`. Extend `check-tokens.ts` to fail when either condition holds:
  - a `--chat-*` name declared in the generated ui-kit-system `tokens.css`, minus `LEGACY_TOKENS` keys, is not in `color ∪ other` (the check reads nothing from ui-kit-chat: that would be a package cycle);
  - the manifest's `color` list differs from the 17 anchors plus the 9 derived color tokens.

  The error lists each missing name and each extra name.

- [ ] **Step 2: Run the check and see it fail.** Run `pnpm --filter @conciv/ui-kit-system gen:check`. Expected: FAIL, listing the new names as missing and the old names as extra.
- [ ] **Step 3: Rewrite the contract.**
  - `SKIN_SCHEME_ANCHORS` and `SKIN_ANCHOR_DOCS` become the 17 anchors, with the one-line purposes from the spec's token table.
  - `SKIN_ANCHOR_GROUPS` becomes `backgrounds`, `text`, `status`, `shadows`, `syntax`, `type`, `radii`, `motion`, `density`.
  - Scalar anchors are unchanged.
- [ ] **Step 4: Write the conciv skin values.**

  | Anchor          | light                            | dark                             |
  | --------------- | -------------------------------- | -------------------------------- |
  | canvas          | `#fffdfd`                        | `#1c1515`                        |
  | surface         | `#fcf6f6`                        | `#1c1515`                        |
  | raised          | `oklch(0.978 0.006 21.1 / 0.97)` | `oklch(0.205 0.012 21.1 / 0.97)` |
  | sunken          | `oklch(0.25 0.03 21.1 / 0.05)`   | `oklch(0 0 0 / 0.35)`            |
  | backdrop        | unchanged                        | unchanged                        |
  | text            | `#2f1c1b`                        | `#e9dede`                        |
  | text-secondary  | `#624847`                        | `#beacab`                        |
  | text-muted      | `#745d5c`                        | `#9e8e8d`                        |
  | accent          | `#d7263d`                        | `#f66c6f`                        |
  | danger          | `#c03a00`                        | `#f38042`                        |
  | success         | `#15803d`                        | `#6fbf8b`                        |
  | warn            | `#906700`                        | `#e4b750`                        |
  | on-color        | `#ffffff`                        | `#1c1515`                        |
  | syntax-function | `#7a4a1f`                        | `#d8b48a`                        |
  | syntax-constant | `#1f5a85`                        | `#9fb8d0`                        |
  | shadows         | unchanged                        | unchanged                        |

  The skin description becomes: "The default look: warm panels tinted toward the brand crimson, with a crimson accent."

- [ ] **Step 5: Write the terminal skin values.** Map the terminal skin's current values onto the new anchors:

  | New anchor     | Takes today's value of |
  | -------------- | ---------------------- |
  | canvas         | `ground`               |
  | surface        | `panel`                |
  | raised         | `glass`                |
  | text           | `text`                 |
  | text-secondary | `text-2`               |
  | text-muted     | `text-3`               |
  | on-color       | `on-accent`            |
  - Keep its own accent, danger, success, warn, sunken, backdrop and shadows.
  - syntax-function is `#7a5a00` / `#d4c27a`; syntax-constant is `#1f5f6b` / `#8fc6c0`.
  - If axe flags a terminal text color in Task 4, darken (light) or lighten (dark) that one value. Do not change the anchor list.

- [ ] **Step 6: Write the derived tokens in `DERIVED_TOKENS`.** Keep the non-color derived entries (`chat-duration-fast`, `chat-show-delay`, `chat-shadow`, `chat-shadow-hover`). Delete `chat-agent`, `chat-accent-hi`, `chat-accent-link`, `chat-accent-08`, `chat-accent-20`, `chat-accent-line`, `chat-panel-sunk` and `chat-danger-line`; their old names come back only through `LEGACY_TOKENS`.

  | Token                 | Value                                                                                                                            |
  | --------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
  | `chat-fill`           | `color-mix(in oklch, var(--chat-text) 6%, transparent)`                                                                          |
  | `chat-fill-strong`    | `color-mix(in oklch, var(--chat-text) 11%, transparent)`                                                                         |
  | `chat-border`         | `light-dark(color-mix(in oklch, var(--chat-text) 23.5%, transparent), color-mix(in oklch, var(--chat-text) 19.5%, transparent))` |
  | `chat-border-strong`  | same pattern at 38.5% / 31.5%                                                                                                    |
  | `chat-border-control` | same pattern at 48.5% / 41%                                                                                                      |
  | `chat-<color>-soft`   | `color-mix(in oklch, var(--chat-<color>) 12%, transparent)`                                                                      |

- [ ] **Step 7: Write `LEGACY_TOKENS`** per the issue's old-to-new table. It covers every old name a call site still uses, the system ones and the ui-kit-chat thread ones (`bg`, `prompt`, `body-settled`, `action`, `mono-lift`, `frame-*`, `perm-*`, `glyph`, `separator`, `microlabel`, `faint`, `hint`, `target` …). Point each one at the new token's `var()`. Delete those thread color declarations, with their hex values, from ui-kit-chat `tokens.css`; its non-color tokens and the `--shiki-*` / `--diffs-*` block stay for Task 2.
- [ ] **Step 8: Declare derived and legacy tokens for every skin, once.** One rule whose selector list is `:host`, `:root` and every skin selector (`.chat-skin-conciv` included, so a descendant can switch back) declares derived then legacy entries; `var()` resolves at each matching element. The conciv anchors are declared on `:host, :root, .chat-skin-conciv`; each overlay skin keeps its own anchor rule.
- [ ] **Step 9: Update the contract docs.** In `contract-docs.ts`, the plugin doc lists the closed set and its rule text (spec "The set is closed" quote). Delete the "derive a bespoke color locally" example.
- [ ] **Step 10: Add the new keys to the preset.** Add the 26 names to `colors.ts` as `'chat-x': 'var(--chat-x)'`. Keep the old keys for now.
- [ ] **Step 11: Regenerate and check.** Run `pnpm --filter @conciv/ui-kit-system gen:tokens`, then `gen:check`. Expected: "Generated token outputs are up to date" and no manifest error.
- [ ] **Step 12: Run the gates.** Run `turbo run typecheck --filter=@conciv/ui-kit-system` and `turbo run test --filter=@conciv/ui-kit-system`. Expected: PASS.
- [ ] **Step 13: Commit.** Message: `feat(ui-kit-system): one closed color token set with a manifest, old names as temporary aliases`.

### Task 2: Syntax colors come from the skin

**Files:**

- Modify: `packages/ui-kit-chat/src/theme/tokens.css`
- Modify: `packages/ui-kit-chat/src/theme/code-theme-tokens.ts`

**Interfaces:**

- Consumes: Task 1's anchors and derived tokens.

- [ ] **Step 1: Define each `--shiki-*` and `--diffs-*` variable from tokens:**

  | Variables                                         | Token                    |
  | ------------------------------------------------- | ------------------------ |
  | foreground, parameter                             | `--chat-text`            |
  | keyword, ANSI magenta                             | `--chat-accent`          |
  | string, string-expression, inserted, ANSI green   | `--chat-success`         |
  | deleted, ANSI red                                 | `--chat-danger`          |
  | changed, ANSI yellow                              | `--chat-warn`            |
  | comment, punctuation, ANSI black and bright black | `--chat-text-muted`      |
  | function                                          | `--chat-syntax-function` |
  | constant, link, ANSI blue and cyan                | `--chat-syntax-constant` |
  | ANSI white and bright white                       | `--chat-text`            |
  | background                                        | `--chat-sunken`          |

  Bright ANSI variants use the same token as their base. The diffs addition and deletion backgrounds use `--chat-success-soft` / `--chat-danger-soft`. Emphasis uses `color-mix(in oklch, var(--chat-success) 24%, transparent)`, which already exists.

- [ ] **Step 2: Remove the hex defaults.** In `code-theme-tokens.ts`, `VARIABLE_DEFAULTS` maps each key to the matching `var(--chat-…)` string from the same table.
- [ ] **Step 3: Verify that code follows the skin.** Run `pnpm --filter conciv-storybook storybook`. Open a code-block story and a diff story in `dark terminal`: keywords are terminal green, comments are terminal muted text, and no clay or brass colors remain. Run `rg -n '#[0-9a-fA-F]{3,8}' packages/ui-kit-chat/src/theme`. Expected: no matches.
- [ ] **Step 4: Run the gates** for `@conciv/ui-kit-chat` (test and typecheck). Expected: PASS.
- [ ] **Step 5: Commit.** Message: `feat(ui-kit-chat): syntax colors come from the active skin`.

### Task 3: Storybook "Foundations / Tokens" (deleted in Task 4e; replaced by Task 4f)

**Files:**

- Create: `packages/ui-kit-system/src/tokens.stories.tsx`

**Interfaces:**

- Consumes: `token-manifest.json` (`color`), `SKIN_ANCHOR_DOCS`, `DERIVED_TOKENS` descriptions, `skinClassName()`.

- [ ] **Step 1: Write the story and its play test.**
  - Meta title: `Foundations/Tokens`. One story, `Palette`.
  - Sections in this order: Backgrounds, Text, Borders, Status, Syntax, Elevation. Each card shows the token name, its description, and four swatches.
  - Each swatch sits in a wrapper with classes `light chat-skin-conciv`, `dark chat-skin-conciv`, `light chat-skin-terminal` and `dark chat-skin-terminal`, labelled "conciv light" and so on.
  - Each swatch is `role="img"` with the accessible name `<token> <scheme> <skin>` (for example `chat-border dark terminal`). Its resolved value shows in its `title`, read with `getComputedStyle`.
  - Text tokens: a sample line on canvas, surface and sunken. Borders: a 1px box on surface and sunken. Status: a soft badge (soft background, `chat-border`, color text) and a solid button with `chat-on-color` text. Syntax: a short highlighted code block. Elevation: a raised box with each shadow.
  - Sliders: three native `<input type="range">` controls labelled "Accent hue", "Tint strength" and "Error hue". On input, each writes `--chat-accent`, `--chat-danger` and the neutral anchors with `style.setProperty` on the conciv wrappers. Build the values with `oklch(L C H)` using the lightness and chroma from the spec's OKLCH table. This needs no reactive state.

  The play test reads no CSS (`docs/agents/testing.md`; the maintainer dropped the border check on 2026-12-09). It asserts:

  ```ts
  await expect(
    within(canvasElement)
      .getAllByRole('heading', {level: 2})
      .map((h) => h.textContent),
  ).toEqual(['Backgrounds', 'Text', 'Borders', 'Status', 'Syntax', 'Elevation'])
  ```

- [ ] **Step 2: Run the story test.** Run `pnpm --filter conciv-storybook vitest run --project storybook -t Tokens`. Expected: PASS. If the conciv and terminal border colors match, Task 1 Step 8 is wrong; fix it there.
- [ ] **Step 3: Commit.** Message: `feat(ui-kit-system): Foundations / Tokens story with live swatches in four themes`.

### Task 4: axe gates every story in four themes (checkpoint)

**Files:**

- Modify: `apps/storybook/src/storybook/preview.tsx`, `apps/storybook/vite.config.ts`
- Modify: whatever stories or components axe flags

- [ ] **Step 1: Switch the a11y addon to error.**
  - In `preview.tsx`, change `a11y: {test: 'todo'}` to `a11y: {test: 'error'}`.
  - In the decorator, `var(--chat-panel)` becomes `var(--chat-surface)`.
- [ ] **Step 2: Run each story test once per theme.** In `vite.config.ts`, replace the single `storybook` project with four. Each uses `storybookTest({configDir, initialGlobals: {theme: '<theme>'}})`:

  | Project name               | theme            |
  | -------------------------- | ---------------- |
  | `storybook-light`          | `light`          |
  | `storybook-dark`           | `dark`           |
  | `storybook-light-terminal` | `light terminal` |
  | `storybook-dark-terminal`  | `dark terminal`  |

  Everything else stays as it is.

- [ ] **Step 3: Run all four and list the failures.** Run `TURBO_CONCURRENCY=70% turbo run test --filter=conciv-storybook`. Expected: FAIL. List every axe violation by story, theme and rule.
- [ ] **Step 4: Fix each violation.**
  - Contrast failures caused by an old token: move that call site to the new token now.
  - A wrong skin value: fix that one value in the skin.
  - Other axe rules (names, roles): fix the component.
  - Never disable an axe rule.
- [ ] **Step 5: Re-run all four projects.** Expected: PASS in all four.
- [ ] **Step 6: Commit.** Message: `test(storybook): axe fails any story in conciv and terminal, light and dark`.
- [ ] **Step 7: CHECKPOINT. Stop and send the maintainer screenshots.** Send the Task 1–4 commit list; the maintainer reviews live in Storybook. Wait for approval before Task 5. Apply any value changes they ask for in a new commit on Task 1's files.

### Task 4b: Brand colors back, text steps generated with colorjs.io

The maintainer kept the brand crimson (2026-12-09). Status anchors go back to their brand values, and text in a status color moves to a generated text step. See the spec's Status section.

**Files:**

- Modify: `packages/ui-kit-system/package.json` (devDependency `colorjs.io`, current major, through the catalog if the repo keeps one)
- Create: `packages/ui-kit-system/src/scripts/text-step.ts`
- Modify: `packages/ui-kit-system/src/scripts/generated-outputs.ts`, `src/skin-conciv.ts`, `src/skin-terminal.ts`, `src/token-manifest.json`, `src/scripts/check-tokens.ts`, `src/derived-tokens.ts` (legacy aliases), `src/tokens.stories.tsx`
- Modify: `packages/ui-kit-chat/src/theme/tokens.css` (the `--shiki-token-*` and `--diffs-*` text colors)
- Modify: every call site that colors **text** with `chat-accent`, `chat-success`, `chat-warn` or `chat-danger`

**Interfaces:**

- Produces: `textStep(hex: string): string` in `text-step.ts`: colorjs.io `new Color(hex).to('oklch')`, lightness `Math.min(l, 0.48)`, hue and chroma kept, `.toGamut({space: 'srgb'})`, returned as lowercase `#rrggbb`. Build-time only: nothing in `src/` outside `scripts/` imports it, so colorjs.io never ships.
- Produces: four color tokens `chat-accent-text`, `chat-success-text`, `chat-warn-text`, `chat-danger-text`, emitted in each skin's anchor block as `light-dark(<textStep(pair.light)>, <pair.dark>)`.

- [ ] **Step 1: Restore the brand anchors.** Conciv light: accent `#d7263d`, success `#15803d`, warn `#906700`, danger `#c03a00`. Terminal light: accent and success `#0f7a4a`, warn `#8a6300`. Every other value from `0444392983` stays (the muted-text changes are neutrals, not brand).
- [ ] **Step 2: Add `textStep` and emit the four tokens.** Add them to `token-manifest.json`'s color list (26 becomes 30) and teach `check-tokens.ts` that the color list is anchors + derived + text steps. Run `pnpm gen:tokens` and `pnpm gen:check` in the package. Expected: conciv light `chat-accent-text` is `#b60022` (±1 per channel from gamut mapping).
- [ ] **Step 3: Move text to the text step.**
  - Classes: `text-chat-<color>` becomes `text-chat-<color>-text` wherever it colors text. Icons, fills, borders, rings and `bg-` stay on the anchor.
  - CSS: `--shiki-token-keyword`, `--shiki-token-string`, `--shiki-token-string-expression`, `--shiki-token-inserted`, `--shiki-token-deleted`, `--shiki-token-changed`, and the ANSI red, green, yellow and magenta entries point at the text steps.
  - Legacy aliases that are text (`chat-accent-link`, `chat-accent-hi`, `chat-code-path`, `chat-frame-text-error`, `chat-perm-label`, `chat-status-*`) point at the text steps.
- [ ] **Step 4: Show them.** Foundations/Tokens lists the four text steps in the Status section, each beside its anchor.
- [ ] **Step 5: Gates.** `pnpm typecheck:affected`, lint, fallow. Commit: `feat(ui-kit-system): brand colors stay, text in a status color uses a generated text step`.
- [ ] **Step 6: Fable reruns all four storybook projects.** Expected: no color-contrast failure left on status-colored text.

### Task 4c: Solid hover step, and the slop review

The maintainer picked option E from live buttons (2026-12-09): see the spec's Status section, `chat-<color>-hover`.

**Files:** `packages/ui-kit-system/src/derived-tokens.ts`, `token-manifest.json`, `tokens.css` (generated), `packages/uno-preset/src/colors.ts`, every solid-fill hover call site, `packages/ui-kit-system/src/tokens.stories.tsx`, `packages/ui-kit-system/src/skin-contract.ts`, `packages/solid-diffs/src/scrollable-code.ts`, the stories named below.

- [ ] **Step 1:** Add four derived tokens `chat-<color>-hover` = `light-dark(color-mix(in oklch, var(--chat-<color>), black 30%), color-mix(in oklch, var(--chat-<color>), white 30%))`, with descriptions; manifest gains four (34 colors); `gen:tokens`, `gen:check` clean. Preset color `chat-<color>-hover`.
- [ ] **Step 2:** Every solid fill's hover uses it: `hover:bg-chat-accent-hi` on a `bg-chat-accent` fill (button solid, tooltip-icon-button solid, both `TRAILING_SEND_ACTIVE`, both edge-tab classes) becomes `hover:bg-chat-accent-hover`; the Allow button becomes `bg-chat-warn text-chat-on-color hover:bg-chat-warn-hover`. `chat-accent-hi` stays a text alias (link hover, whiteboard) until Tasks 5–10.
- [ ] **Step 3: Slop.** (a) Allow button, `BUTTON_WARN` and the settings danger title stop forcing colors with `!`: fix the base class they fight instead. (b) New code uses `chat-on-color`, never the `chat-on-status` alias. (c) `TEXT_STEP_DOCS` is typed by its names, so readers drop their `Object.hasOwn` guards. (d) Tokens page: the lab also writes the four text steps (built the same way as `textStep`, lightness capped at 0.48) so moving the accent hue moves its text; the conciv wrappers come from one query of the rendered page, not a list pushed on every ref; the double space in the wrapper class goes. (e) `scrollable-code.ts`: three `if`s for the labels, the observer made once. (f) Thread and scroll-area stories: their scroll boxes are named groups, not regions. (g) The brand mark story's backgrounds use tokens, not hex literals. (h) Undo the class reorder churn in the trace-gallery story.
- [ ] **Step 4:** Typecheck affected, lint, fallow. One commit per step. Fable runs the four storybook projects and screenshots a solid button hovered in four themes.

### Task 4d: The preset speaks antfu's class names

**Files:** `packages/uno-preset/src/colors.ts`, `packages/uno-preset/test/unit/` (one test), `packages/uno-preset/package.json` (`test` script, `testBudget` 1, if CONCIV-126 has not added them yet).

**Interfaces:**

- Produces: every class name in the spec's "Class names: antfu's vocabulary" table resolves to its `--chat-*` variable, variants included (`hover:bg-hover`, `dark:` is never needed). Status colors are theme colors `primary`, `error`, `success`, `warning` whose `color-*` utility resolves to the text step and whose `bg-*`, `border-*`, `ring-*` resolve to the anchor; `-hover` and `-soft` keys for `bg-`.

- [ ] **Step 1: Write the failing test** (through `createGenerator({presets: [presetConciv()]})`): `bg-base`, `color-muted`, `border-base`, `hover:bg-hover`, `bg-error`, `color-error`, `bg-primary-hover`, `bg-warning-soft`, `color-inverted` each generate CSS naming their variable from the table (`var(--chat-surface)`, `var(--chat-text-secondary)`, …, `color-error` naming `--chat-danger-text`, never `--chat-danger`).
- [ ] **Step 2:** Fable runs it. Expected: FAIL.
- [ ] **Step 3:** Implement in `colors.ts`: shortcuts for the neutral names (antfu's way), theme colors for the four status names. The old `chat-*` colors stay until Task 10, so nothing breaks in between.
- [ ] **Step 4:** Fable runs it. Expected: PASS.
- [ ] **Step 5:** Typecheck, lint, fallow. Commit: `feat(uno-preset): antfu's class names for the closed color set`.

### Task 4e: No hand-written token list

The manifest copied names the skin contract and `derived-tokens.ts` already define, and the Tokens story typed its own sections, anchors and sliders. Both go.

**Files:** delete `packages/ui-kit-system/src/token-manifest.json` and `src/tokens.stories.tsx`; modify `src/scripts/check-tokens.ts` (drop the manifest check, keep the drift check), `src/scripts/contract-docs.ts` (color names from the contract and derived tokens), and un-export anything only the story used.

- [ ] **Step 1:** Delete and modify as above. `gen:tokens` produces no change to generated files.
- [ ] **Step 2:** `gen:check`, typecheck, lint, fallow. Commit: `chore(ui-kit-system): delete the token manifest and the token story page; the skin contract is the only list`.

### Task 4f: The token docs page, generated from the preset (after Task 4d)

Built the way Panda builds its "Default Theme" page (`website/src/components/token-docs/` in their repo): one small block per kind, each reading the preset. See the spec's "Storybook: the token docs page".

**Files:** `packages/ui-kit-system/src/token-docs/` (`query.ts` reads `@internal/uno-preset/theme`; one Solid block per kind; one story `Foundations/Tokens` with a heading and one sentence per kind); `apps/storybook/src/storybook/preview.tsx` (a story can opt out of the 560px frame). No MDX: Storybook's docs page does not take the toolbar theme.

**Interfaces:**

- Consumes: `theme`, `colorShortcuts`, `statusColors`, `shadows` from `@internal/uno-preset/theme` (the object `presetConciv` uses); `TOKENS` and `TEXT_STEP_DOCS` for what each variable is for; `getComputedStyle` for the live value.

- [ ] **Step 1:** Grep the page, blocks and stories: no array or object literal of token names, classes, values or descriptions.
- [ ] **Step 2:** Sections: colors, radius, shadows, fonts, font sizes, easing, durations (as the preset's theme holds them). Each: heading, one sentence, the block. A row copies its class.
- [ ] **Step 3:** Typecheck, lint, fallow. Commit: `feat(ui-kit-system): token docs page generated from the preset`.
- [ ] **Step 4: CHECKPOINT.** The maintainer reviews the page live in Storybook in all four themes before Task 5.

### Tasks 5–10: Move every call site

These six tasks share one procedure. Each package is its own commit.

**Interfaces:**

- Consumes: the spec's "Old to new" table, then its "Class names: antfu's vocabulary" table: an old class moves straight to its antfu name (`bg-chat-panel` becomes `bg-base`, `text-chat-text-3` becomes `color-faint`, `text-chat-danger-text` becomes `color-error`), never to an intermediate `chat-` name.

**Procedure for each package:**

- [ ] **Screenshots before.** Take screenshots of the package's stories in all four themes, or the dev app's matching screen if it has no stories. Keep them in the scratch directory; do not commit them.
- [ ] **Find old names.** Run `rg -n -e '<old-name-pattern>' packages/<pkg>`, where the pattern is built from every old name in the table and every `chat-[a-z-]+/[0-9]+` transparency. Expected: a list of call sites.
- [ ] **Move each call site** to its new token per the table. The table's judgment cells mean:
  - `/NN` on `chat-text` takes the nearest text level or `chat-border-strong`;
  - an accent edge that marks selection takes `chat-accent`, otherwise `chat-border`.
- [ ] **Re-run the search.** Expected: no matches, and no `*-chat-*` color class left in the package.
- [ ] **Run the gates.** The lane runs `turbo run typecheck --filter=<pkg>`, lint and fallow only; Fable runs `turbo run test --filter=<pkg>` and the four storybook projects.
- [ ] **Screenshots after.** Take the same screenshots in all four themes and put them beside the before set in the task report.
- [ ] **Commit.** Message: `refactor(<pkg>): move to the closed color tokens`.

**The tasks:**

- **Task 5:** `packages/uno-preset` shortcuts.
  - Every color in `src/*.ts` shortcuts moves to a token.
  - The raw `rgba()` tooltip shadow in `controls.ts` becomes `chat-shadow-sm`.
  - The `danger 14%` ring becomes `chat-danger-soft`.
  - `loader.ts` `currentColor` mixes stay.
- **Task 6:** `packages/ui-kit-system`.
  - `drawer.tsx`: `bg-black` becomes `bg-chat-backdrop`.
  - `input-frame.ts`, `text-field.tsx` and `scroll-area.tsx`: their transparencies move.
  - Control edges (inputs, checkbox, radio, switch) move to `chat-border-control`.
- **Task 7:** `packages/ui-kit-chat`, then `packages/ui-kit-chat-tools`. Two commits.
  - The diff's changed-word highlight (`--diffs-bg-*-emphasis-override` in `theme/tokens.css`) is a one-off `color-mix(… 12%)`. On it, light keywords, strings and comments sit at 4.0–4.4:1 (measured after the rebase onto #1449). Replace it with a token from the set or drop it for another cue; show the maintainer the options in the running app before choosing. Every syntax and text color drawn on a diff line must reach 4.5:1 on its ground.
  - `chip.tsx`, `tool-fallback.tsx`, `classes.ts` and `corner-remove-button.tsx` (`text-white` / `fill-white` become `chat-on-color`).
- **Task 8:** `packages/ui-kit-tap`, `packages/ui-kit-terminal` and `packages/frontend-app-api`. Three commits.
  - `chat-agent` in ui-kit-tap becomes `chat-text-muted`.
- **Task 9:** `packages/frontend-defaults`, including `src/styles.css`.
  - `frontend-plugin-api/src/host-apis.ts`: its doc example uses tokens in place of `#000` / `#fff`. Put this in the same commit.
- **Task 10:** each plugin with color use, one commit each: insights, ios, page, recorder (with `src/assets/player-theme.css`), tanstack, terminal, test-runner, try-it, whiteboard. Last, `apps/storybook/src/storybook/storybook.css`.

### Task 11: The `conciv/no-color-literal` lint rule

**Files:**

- Create: `packages/oxlint-plugin/src/no-color-literal.js`
- Create: `packages/oxlint-plugin/test/unit/no-color-literal.unit.test.js`
- Modify: `packages/oxlint-plugin/src/plugin.js` (register the rule)
- Modify: `packages/oxlint-plugin/package.json` (`testBudget`, per the budget procedure)

**Interfaces:**

- Produces: rule `conciv/no-color-literal` with options `{tokens: string, allow: Array<{file: string, reason: string}>}`.
  - `tokens` is a repo-relative path to the generated `tokens.css`; the known names are the `--chat-*` names it declares. `allow[].file` is a glob.
  - Message ids: `colorLiteral`, with data `{literal}`, saying "use a color token from the closed set"; and `unknownToken`, with data `{name}`, saying "--{name} is not a token; ask the maintainer before adding a token".

- [ ] **Step 1: Write the failing tests.** Follow the `optical-text-box` test's setup (`RuleTester`, a filename under `packages/ui-kit-system/src/`). The tests use a fixture `test/fixtures/no-color-literal/tokens.css` declaring `--chat-text`, `--chat-accent` and `--chat-font`.

  Valid:
  - `"const A = 'text-chat-text'"`
  - ``"const B = `var(--chat-accent)`"``
  - `"const C = {'--chat-font': 'x'}"`
  - `"const D = '#heading'"` (a fragment, not a color)
  - a hex literal in a file matched by `allow`

  Invalid, each with one error:
  - `"const A = '#d7263d'"` gives `colorLiteral`
  - `"const B = 'rgb(0, 0, 0)'"`, `'hsl(0 0% 0%)'`, `'oklch(0.5 0.1 20)'` and `'color-mix(in oklch, red 10%, transparent)'` each give `colorLiteral`
  - ``"const C = `var(--chat-text-hi)`"`` gives `unknownToken`
  - `"const D = 'bg-[var(--chat-panel)]'"` gives `unknownToken`
  - `"<div style={{'--chat-made-up': '1'}} />"` gives `unknownToken`
  - the template ``"const E = `border ${x} var(--chat-gone)`"`` gives `unknownToken`

- [ ] **Step 2: Run the tests and see them fail.** Run `pnpm vitest run test/unit/no-color-literal.unit.test.js` in `packages/oxlint-plugin`. Expected: FAIL, "Cannot find module '../../src/no-color-literal.js'".
- [ ] **Step 3: Implement the rule.**
  - It visits string `Literal`, `TemplateElement` and JSX attribute strings.
  - Color literal regex: `/#[0-9a-f]{3,8}\b(?![\w-])|\b(?:rgba?|hsla?|oklch|oklab|lab|lch|color-mix)\(/i`. A `#` followed by a non-hex word (`#heading`) does not match.
  - Token names: `/--(chat-[a-z0-9-]+)/g`, checked against the names declared in `tokens`, read once, resolved from the repo root (`context.cwd`).
  - Files matching `allow` skip only the color literal check.
- [ ] **Step 4: Run the tests.** Expected: PASS.
- [ ] **Step 5: Run the gates.** Run `turbo run test --filter=@internal/oxlint-plugin`, plus the test budget check from `docs/agents/testing.md`. Expected: PASS.
- [ ] **Step 6: Commit.** Message: `feat(oxlint-plugin): no-color-literal blocks color literals and unknown --chat- names`.

### Task 12: Close the set

**Files:**

- Modify: `packages/ui-kit-system/src/derived-tokens.ts` and the generator (delete `LEGACY_TOKENS`)
- Modify: `packages/uno-preset/src/colors.ts`, `uno-preset.ts`, `blocklist.ts`
- Modify: `.oxlintrc.json`, `.github/CODEOWNERS`, `AGENTS.md`, `packages/ui-kit-system/src/README.md`
- Create: `.changeset/<name>.md`

- [ ] **Step 1: Delete the aliases.** Delete `LEGACY_TOKENS`. Run `gen:tokens`, then `gen:check`. Expected: PASS. Run `rg -n 'chat-(text-hi|text-2|text-3|panel|glass|ground|line|accent-hi|accent-link|accent-0|accent-20|accent-line|danger-line|danger-1|success-18|warn-20|perm-|frame-|rail-bg|statusbar-bg|queue-bg|on-accent|on-status|dim|glyph|separator|perforation|microlabel|faint|hint|target|prompt|summary|action|affordance|body-settled|mono-lift|agent|read|selection-bg|bg)\b' packages apps/storybook`. Expected: no matches.
- [ ] **Step 1b: Descriptions name classes.** The token descriptions (`SKIN_ANCHOR_DOCS`, `TEXT_STEP_DOCS`, `DERIVED_TOKENS`) still name old variables where a reader needs the class (`chat-on-color`, `chat-success-soft`). Rewrite each to the class from the spec table (`color-inverted`, `bg-success-soft`). They feed both the token page and `plugin-tokens.md`; run `gen:tokens` and commit both.
- [ ] **Step 2: Replace the preset's colors.** `colors.ts` holds only the spec's antfu class names (Task 4d): every `chat-*` color key goes, plus `transparent: 'transparent'`, `current: 'currentColor'` and `inherit: 'inherit'`. In `presetConciv`, add `extendTheme: (theme) => ({...theme, colors})`, so presetWind4's palette is replaced, not merged.
- [ ] **Step 3: Extend the blocklist.** Add three rules to `blocklist.ts`:
  - `/-\$/` with message `no CSS variable shorthand: use a class from the closed set (bg-base, color-muted, bg-error …)`. The preset's own shortcuts expand to `bg-$chat-*` after the blocklist is checked, so they keep working (Fable checked this with `createGenerator` on 2026-12-09); code can no longer write `bg-$chat-surface` around the names;
  - `/^(?:[\w-]+:)*-?(?:bg|text|border(?:-[trblxyse])?|ring|outline|fill|stroke|from|via|to|decoration|divide|accent|caret|shadow|placeholder)-[\w-]+\/[\d.]+$/` with message `no one-off transparency: use a -soft token from the closed set (packages/ui-kit-system/docs/plugin-tokens.md)`;
  - the same prefixes followed by `(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})$`, with message `no Tailwind palette color: use a class from the closed set (bg-base, color-muted, bg-error …)`.
- [ ] **Step 4: Turn on the rules in `.oxlintrc.json`.**
  - Remove `packages/uno-preset/**` from the `unocss/blocklist: off` override.
  - Add `"conciv/no-color-literal": ["error", {"tokens": "packages/ui-kit-system/src/tokens.css", "allow": [...]}]` for `packages/**`.
  - Turn it off for `**/test/**` and `**/*.test.*`. It stays on for stories.
  - The allowlist, each entry with its reason:
    - the token sources (`packages/ui-kit-system/src/skin-*.ts`, `derived-tokens.ts`, `tokens.css`, `scripts/**`);
    - page plugin `cursor.tsx`, `toast.ts`, `simulator.ts`, `screenshot.ts` and `grab-card.tsx` (draw on the host page);
    - whiteboard `draft-svg.ts`, `stores.ts`, `svg-convert.ts`, `preview.ts`, `island.tsx`, `agent-cursor.ts` and `live-cursors.ts` (Excalidraw canvas);
    - `packages/mascot/src/**` (mascot art);
    - `packages/plugins/design/src/**` (reads and computes page colors);
    - `packages/plugins/tanstack/src/tanstack-logo.ts`, `packages/brand/**` and `packages/brand-react/**` (logos);
    - `packages/frontend-defaults/src/composer/clawd/clawd.tsx` (illustration);
    - `packages/uno-preset/src/loader.ts` (`currentColor` mixes);
    - `packages/frontend-defaults/src/shell/panel/bend.ts`, only if it is debug drawing. Otherwise move it to a token.
- [ ] **Step 5: Run lint and fix what remains.** Run `pnpm lint`. Expected: no `unocss/blocklist` and no `conciv/no-color-literal` errors. Fix any remaining hit by moving it to a token. Add no allowlist entry beyond Step 4 without the maintainer's OK.
- [ ] **Step 6: Check both sheets.** Write a scratch file (not committed) containing `text-red-500 bg-white bg-primary/10 bg-chat-accent bg-$chat-surface bg-transparent bg-current color-primary`. Generate CSS with `presetConciv()` and with `presetConciv({sheet: 'plugin'})`. Expected for both: only `bg-transparent`, `bg-current` and `color-primary` produce CSS. Delete the scratch file.
- [ ] **Step 7: Write the rule text, CODEOWNERS and changeset.**
  - Add the rule text from the spec ("The color token set is closed …") to `AGENTS.md` under Rules, and to the ui-kit-system README.
  - Add to `.github/CODEOWNERS` under `@omridevk`: `skin-contract.ts`, `skin-*.ts`, `derived-tokens.ts`, `packages/uno-preset/src/colors.ts`, `packages/uno-preset/src/blocklist.ts`, `packages/ui-kit-chat/src/theme/tokens.css`.
  - Add the changeset.
- [ ] **Step 8: Run the full gates.** Run `pnpm test:affected`, `pnpm typecheck:affected`, `pnpm build:affected`, `pnpm lint`, `pnpm format`, `gen:check`, and all four storybook projects. Expected: all PASS.
- [ ] **Step 9: Commit.** Message: `feat: the color token set is closed: old names gone, preset colors replaced, lint on`.
