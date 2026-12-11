# A thin UnoCSS preset: shared design only, one-off styling back in its component

## Why

`@internal/uno-preset` has turned into a dumping ground. Audit of 2026-12-09 (`presetConciv()` from the built dist,
usage counted with ripgrep over `packages/` and `apps/`, stories and tests included, the preset itself excluded):

| What                                    | Count                                                                                                                                                    |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lines in `packages/uno-preset/src/*.ts` | 1,379 in 30 files                                                                                                                                        |
| Named shortcuts                         | 179                                                                                                                                                      |
| used in exactly one file                | 117                                                                                                                                                      |
| used nowhere                            | 20                                                                                                                                                       |
| used in two or more packages            | 32                                                                                                                                                       |
| Custom rules                            | 41 (loader parts, trace rail, json tree, density, optical, diff gaps, gutter, inset, column)                                                             |
| Custom variants                         | 14 (`lit`, `after-grabber`, `child-grabber`, `in-thread`, `hover-editable`, `has-field-*` … and the generic `touch`, `can-hover`, `pointer-fine`, `svg`) |
| README                                  | about 300 lines, mostly describing single components                                                                                                     |

For comparison, Anthony Fu's `@antfu/design` preset (used by devframe, Vite DevTools and Nuxt DevTools) is 710 lines in
11 files and holds only shared design: tokens, semantic shortcuts, a few generic rules. shadcn has no preset at all.

**Cause: our own blocklist.** It bans every class holding `[` or `]`, and `.css` files are banned too. So every
one-off value a component needs (a drawer's drag offset, the fab's hover motion, the rail's elbow) had to get a name,
and the only place a name could live was the shared preset. All of `fab-*` lives there for `fab.tsx`, all of `rail-*`
for `rail.tsx`, all of `anim-drawer-*` for `drawer.tsx`, and the loader's 267 lines for `loader.tsx`.

## Decision (maintainer, 2026-12-09)

Allow arbitrary values (brackets) in component code, the way shadcn and `@antfu/design` do. The preset keeps only what
is shared design. Everything single-use goes back to the component that uses it.

## The shape: antfu's preset

`@antfu/design` is consumed as one preset next to a base preset, in each app's `uno.config.ts`:
`presets: [presetAnthonyDesign({primary: '#49833E'}), presetWind4(), …]`. It ships semantic shortcuts, a few generic
rules, two preflights and a blocklist, in 10 files and 710 lines, and nothing per component. Ours ends the same way:
`presetConciv()` next to `presetWind4()`, with these files and nothing else:

| File                                          | Holds                                                                                          | antfu's counterpart                                    |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| `uno-preset.ts`                               | `presetConciv()`, `pluginSheetConfig`, `buildPluginSheet`                                      | `index.ts`                                             |
| `colors.ts`                                   | the class names of `design-tokens.md` ("Class names: antfu's vocabulary") mapped to `--chat-*` | `shortcuts.ts` (text, surfaces, borders) + `colors.ts` |
| `theme.ts`                                    | Wind4 keys pointed at our values: radius, fonts, easings, durations, shadows, z layers         | `options.ts`                                           |
| `shortcuts.ts`                                | shared shortcuts (two packages or more)                                                        | `shortcuts.ts` (buttons, badges, type)                 |
| `motion.ts`                                   | shared `trans-*` / `anim-*` and their keyframes                                                | `shimmer.ts`                                           |
| `rules.ts`                                    | shared rules: density, optical                                                                 | `rules.ts`, `patterns.ts`, `scroll-fade.ts`            |
| `variants.ts`                                 | `touch`, `svg`, shared data/aria states                                                        | none                                                   |
| `blocklist.ts`                                | the rules below                                                                                | `blocklist.ts`                                         |
| `build-shadow-css.ts`, `media.ts`, `panel.ts` | machinery and constants other packages import                                                  | none                                                   |

## No leftovers

When this spec is done, each of these holds, checked by Fable with the command beside it:

- Every name the preset defines is used by two packages or more: the audit script reports zero exceptions.
- Nothing the package exports is unused: `fallow` reports no unused export in `packages/uno-preset`.
- No old name survives: no `*-chat-*` color class (`rg` over `packages/` and `apps/`), no legacy token alias in
  `derived-tokens.ts`, no `chat-on-accent` / `chat-on-status` / `chat-accent-hi`.
- No `!` override in any class string (24 today in 12 files: `session-header.tsx`, `setting-fields.tsx`,
  `zoomable-image.tsx`, `place.tsx`, `harness-model-selector.tsx`, `whiteboard/inbox.tsx` …). Each is a class
  fighting its component's base; the fix is a component variant or a base that does not set the value.
- No plain `z-<n>` (69 today: `z-10`, `z-50`, `z-2147483647` …). Stacking uses devframe's named layers (`z-nav`, `z-dropdown`, `z-tooltip`,
  `z-toast`, `z-modal-backdrop`, `z-modal-content`, `z-drawer-backdrop`, `z-drawer-content`) as shortcuts, and `z-<n>` and
  `z-[…]` are blocked, as antfu's preset does (maintainer, 2026-12-10).
- No README paragraph describing a single component.

## What the preset keeps

A thing stays in the preset only if it is one of these:

1. **Theme**: the token mapping (`colors`, `radius`, `font`, `ease`, `duration`, `leading`,
   `container`, `data`/`aria` state maps) and `@keyframes` that a theme `animation` entry needs.
2. **Shared shortcuts**: used in two or more packages today. The audit found 32: `focus-ring`, `outline-focus`,
   `prose-chat`, `scrollbar-hidden`, `margin-reset`, `font-inherit-all`, `max-w-viewport-inset`, `press-scale`,
   the shared `trans-*` and `anim-*` motion pairs, `shadow-chat`, `shadow-chat-lg`, `shadow-tooltip`.
3. **Shared rules**: a rule stays under the same two-package test. Expected to stay: `chat-density`, the optical
   rules (`pad-optical-*`, `optical-inset-*`, `icon-line`, `text-cap-box`). Each kept rule is listed with its
   packages in the implementation report.
4. **Generic variants** used by two packages: `touch`, `svg`, and the `data`/`aria` states that pass the test.
5. **The preset machinery**: `presetConciv()`, `pluginSheetConfig`, `buildPluginSheet`, the blocklist, and the two
   browser-safe constant modules `media.ts` and `panel.ts` (constants other packages import, not styling).

Everything else leaves.

## File by file

Every item in every file, with its users and verdict, is in `uno-preset-thin-inventory.md`. Per file:

| File                  | Lines | Keep | Theme rename | Delete or cut | Port | Where the ported part goes                                                                                                                                                                       |
| --------------------- | ----- | ---- | ------------ | ------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `animation.ts`        | 47    | 1    | 0            | 0             | 0    | -                                                                                                                                                                                                |
| `blocklist.ts`        | 15    | 2    | 0            | 0             | 0    | -                                                                                                                                                                                                |
| `build-shadow-css.ts` | 23    | 1    | 0            | 0             | 0    | -                                                                                                                                                                                                |
| `chat.ts`             | 20    | 0    | 0            | 0             | 8    | ui-kit-chat (7), ui-kit-chat-tools (1)                                                                                                                                                           |
| `code-surface.ts`     | 19    | 0    | 0            | 0             | 6    | ui-kit-chat (4), classes module in ui-kit-chat (1), ui-kit-chat-tools (1)                                                                                                                        |
| `colors.ts`           | 103   | 0    | 0            | 0             | 0    | FIR-122                                                                                                                                                                                          |
| `column.ts`           | 30    | 0    | 0            | 0             | 2    | ui-kit-chat (2)                                                                                                                                                                                  |
| `controls.ts`         | 76    | 5    | 0            | 0             | 33   | ui-kit-system (27), classes module in ui-kit-system (4), plugins/insights (2)                                                                                                                    |
| `density.ts`          | 27    | 0    | 0            | 1             | 1    | frontend-defaults (1)                                                                                                                                                                            |
| `duration.ts`         | 8     | 0    | 3            | 1             | 0    | -                                                                                                                                                                                                |
| `easing.ts`           | 8     | 0    | 3            | 0             | 1    | ui-kit-system (1)                                                                                                                                                                                |
| `effects.ts`          | 12    | 1    | 0            | 4             | 2    | classes module in frontend-defaults (1), frontend-defaults (1)                                                                                                                                   |
| `fab.ts`              | 28    | 0    | 0            | 0             | 14   | frontend-defaults (14)                                                                                                                                                                           |
| `fonts.ts`            | 7     | 0    | 3            | 0             | 0    | -                                                                                                                                                                                                |
| `gutter.ts`           | 30    | 1    | 0            | 2             | 9    | ui-kit-chat (6), classes module in ui-kit-chat (2), frontend-defaults (1)                                                                                                                        |
| `inset.ts`            | 11    | 2    | 0            | 0             | 1    | classes module in frontend-defaults (1)                                                                                                                                                          |
| `json-tree.ts`        | 70    | 0    | 0            | 0             | 1    | classes module in ui-kit-chat (1)                                                                                                                                                                |
| `loader.ts`           | 267   | 0    | 0            | 0             | 11   | ui-kit-system (10)                                                                                                                                                                               |
| `media.ts`            | 1     | 1    | 0            | 0             | 0    | -                                                                                                                                                                                                |
| `motion.ts`           | 114   | 22   | 0            | 12            | 35   | ui-kit-system (15), frontend-defaults (12), ui-kit-chat (3), classes module in ui-kit-system (2), plugins/try-it (1), classes module in ui-kit-chat (1), classes module in frontend-defaults (1) |
| `optical.ts`          | 42    | 5    | 0            | 0             | 1    | plugins/recorder (1)                                                                                                                                                                             |
| `panel.ts`            | 14    | 3    | 0            | 0             | 0    | -                                                                                                                                                                                                |
| `radius.ts`           | 12    | 0    | 8            | 0             | 0    | -                                                                                                                                                                                                |
| `shadow.ts`           | 12    | 2    | 0            | 1             | 5    | frontend-defaults (3), ui-kit-system (1), plugins/page (1)                                                                                                                                       |
| `shortcuts.ts`        | 28    | 4    | 0            | 2             | 12   | frontend-defaults (9), classes module in frontend-defaults (2), plugins/test-runner (1)                                                                                                          |
| `trace.ts`            | 58    | 0    | 0            | 1             | 26   | ui-kit-chat (25), classes module in ui-kit-chat (1)                                                                                                                                              |
| `type-scale.ts`       | 25    | 0    | 10           | 3             | 1    | plugins/insights (1)                                                                                                                                                                             |
| `typography.ts`       | 56    | 1    | 0            | 0             | 0    | -                                                                                                                                                                                                |
| `variants.ts`         | 111   | 15   | 0            | 2             | 40   | ui-kit-system (22), ui-kit-chat (9), frontend-defaults (7), plugins/try-it (2)                                                                                                                   |

Totals: 66 items kept, 27 stay as theme values under Wind4 names, 29 deleted or cut, 209 ported, 87 colors handled by
FIR-122.

Corrections the inventory applies by hand, since the usage scan cannot see them: theme `keyframes` and the
`COLLAPSE_*` durations are used inside the kept motion shortcuts; `duration-chat-normal`, `duration-chat-slow` and
`ease-chat-in-out` are used inside kept motion shortcuts; the json tree rule is used by three `ui-kit-chat` files; the
loader preflight goes with the loader; `data-overflow-x` goes with `mask-scroll-fade-x`.

Changes to "What the preset keeps" that the scan forced: `can-hover` and `pointer-fine` are each used by one file,
so they port as bracket variants (`[@media(hover:hover)]:`); single-file `data-*` and `aria-*` states port the same
way (`data-[state=on]:`); `text-chat-2xs` and `text-chat-base` are cut although two packages use them, because they sit
between the skin's steps.

## Where the rest goes

| Today                                                                                                       | Goes to                                                                                                                                                                                |
| ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A shortcut used in one file                                                                                 | Its classes written in that file. Repeated in that file: a `const` class string at the top of the file (`const RAIL_SPINE = '…'`), never exported across packages                      |
| A shortcut used in several files of one package                                                             | One `<thing>-classes.ts` in that package, beside its users (the pattern `turn-classes.ts` already uses)                                                                                |
| A component variant (`lit`, `after-grabber`, `child-grabber`, `in-thread`, `hover-editable`, `has-field-*`) | An arbitrary variant at the call site, e.g. `[[data-part=header]+&]:pt-0`                                                                                                              |
| A component rule (`json-tree`, `loader-*`, `rail-*`, `gutter`, `inset`, `column`, diff and clamp rules)     | Bracket utilities in the component. Where CSS needs a selector over children (the json tree's `[data-part=…]` parts), arbitrary variants on the root (`[&_[data-part=branch]]:h-full`) |
| `@keyframes` used by one component (loader arcs, drawer slides)                                             | Stays in the preset's theme `animation.keyframes`, the only place UnoCSS can emit them. Named after the component, listed in the report                                                |
| The loader's `@property` registrations                                                                      | Stay as a preflight if no component-side form works; the report says which                                                                                                             |
| The 20 unused shortcuts                                                                                     | Deleted                                                                                                                                                                                |

### The theme only points Wind4's own names at our values

A skin changes CSS variables and nothing else: colors, shadows, fonts, radii, easing, durations and the spacing step
(`--chat-space`). Type is not skin-set at all: the widget has one type scale, preset-wind4's own `text-*` sizes,
untouched, as `@antfu/design` does (maintainer, 2026-12-11). So the preset's whole job for radius, fonts and motion is
to say which value a class name means. It does that by overriding Wind4's own scale keys, the way Nuxt UI overrides Tailwind's `rounded-*`
with its `--radius-*`, instead of adding a parallel `chat-` scale:

| Today                                                                 | After                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `text-chat-micro`, `-xs`, `-sm`, `-md`, `-body`, `-lg`, `-xl`         | Wind4's own `text-xs` (9.5, 11 and 12px), `text-sm` (13 and 14px), `text-base` (16px), `text-xl` (22px becomes 20px); no `--chat-text-*` variables, no named extras, no brackets (maintainer, 2026-12-11)                                                                                      |
| `text-chat-2xs` (10.5px, 6 files), `text-chat-base` (12.5px, 7 files) | The same mapping by pixel size                                                                                                                                                                                                                                                                 |
| `rounded-chat-*` (8 skin values)                                      | `rounded-xs`, `rounded-sm`, `rounded-lg`, `rounded-xl`, `rounded-pill` with the conciv values in the theme config; a skin overrides Wind4's own `--radius-<key>` (maintainer, 2026-12-11, one hop like colours)                                                                                |
| `font-chat`, `font-chat-mono`, `font-chat-display`                    | `font-sans`, `font-mono`, `font-display`, conciv stacks in the theme config; a skin overrides Wind4's own `--font-*`                                                                                                                                                                           |
| `ease-chat*`, `duration-chat-*`                                       | `ease-out`, `ease-in-out`, `ease-expo`, conciv curves in the theme config; a skin overrides Wind4's own `--ease-*`, the `--chat-ease*` variables go (maintainer, 2026-12-12); durations are Wind4 numbers (`duration-120`, `-200`, `-300`), the duration variables go (maintainer, 2026-12-10) |
| `leading-chat-tight` (1 file)                                         | Written at the call site                                                                                                                                                                                                                                                                       |

`prose-chat` is `@unocss/preset-typography` (66.13), configured. It stays, thinned: its `colorScheme` points each
element at a token (the preset's defaults are its own grey steps), and its `cssExtend` keeps only what differs from the
preset's built-in `sm` size, which is blog-sized (14px body, `1.14em` paragraph gaps, `h1` at `2.14em`) and too loose
for a chat turn. The plan lists each override it keeps beside the built-in value it replaces.

`leading-chat` becomes `leading-normal`, `tracking-chat-caps` becomes `tracking-widest` and `tracking-chat-tight` goes (Wind4's nearest is `tracking-normal`, the default). `leading-chat-gutter` stays: it reads `--chat-trace-gutter`, which the narrow container swaps, so the trace rows keep the rail's alignment.

Colors take antfu's class names (`bg-base`, `color-muted`, `bg-error`), set by `design-tokens.md` Tasks 5–10 before
this spec starts; Wind4's palette names (`red-500`) are blocked by the closed color set.

The exact key-to-value table is the plan's first task, with the old and new pixel value of every step side by side.

File layout after: `uno-preset.ts`, `theme.ts` (colors, radius, fonts), `motion.ts` (easing, duration,
keyframes, motion shortcuts, reduced-motion), `shortcuts.ts`, `rules.ts`, `variants.ts`, `blocklist.ts`,
`build-shadow-css.ts`, `media.ts`, `panel.ts`. About ten files.

## The new blocklist

Brackets are allowed. Colors stay on tokens through the one gate that already exists: the lint rule
`conciv/no-color-literal` (FIR-122), which reports a color literal in any string under `packages/**/src`, class strings
included. The blocklist adds no second color check. Blocked by the blocklist:

- Margin, except `m*-auto` (unchanged).
- Plain `z-<n>`: use a named layer (`z-overlay`, …).
- An old color class (`bg-chat-surface`, `text-chat-text-muted`): use its antfu name.
- `!` on any utility: fix the base class it fights.
- Spacing and size steps follow `docs/specs/spacing-tokens.md` when that spec lands; this spec adds no spacing rule.

The message of each rule says what to use instead.

## Rules and docs to update

- `AGENTS.md` "Style with UnoCSS classes from the preset's tokens; no new `.css` files or rules" becomes: "Style
  with UnoCSS classes. Colors come from tokens; arbitrary values are fine for one-off geometry. Add to the preset
  only what two packages share. No new `.css` files."
- `docs/agents/code-style.md`: the same change.
- `packages/uno-preset/README.md` and `src/README.md`: cut to what the preset holds and the two-package rule.

## Order

After `docs/specs/design-tokens.md` (its call-site moves touch the same files and its last task closes the color
set), before `docs/specs/spacing-tokens.md` (which adds named sizes to the thinned theme and spacing rules to the
new blocklist).

## Proof

No visual change is the bar.

- Fable takes a screenshot of every Storybook story in all four themes before the first commit and after the last,
  and diffs them pixel by pixel (scratch tooling, not a committed test). Any changed story is either fixed or shown
  to the maintainer.
- The four storybook projects pass, axe included.
- `pnpm test:affected`, `typecheck:affected`, `build:affected` pass; the widget is built and opened in the
  playground once, by Fable.
- The audit script is rerun: no shortcut, rule or variant used by fewer than two packages remains, and the line
  count is reported.

## Not in this spec

- Color tokens (`design-tokens.md`) and spacing steps (`spacing-tokens.md`).
- Moving `panel.ts` or `media.ts` to another package.
- Any change to how plugin sheets are built.

## Still open

- None. The two-package test decides every item; the report lists the edge cases for review.
