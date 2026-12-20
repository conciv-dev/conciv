# Spacing and sizes: fewer numbers, and a rule that keeps them few

Status: decided by the maintainer, 2026-12-14; icons decided 2026-12-15 (`1em`, centered on its line). Replaces the 2026-12-09 draft (which had named sizes, layout
names and a Storybook page; all three are dropped). Lands after CONCIV-126, CONCIV-136 and CONCIV-145 (all merged).

## Problem

A spacing or size class carries a number: `p-2`, `size-4`, `w-80`. The number is a multiple of one base unit
(`--spacing`, 4px in the conciv skin, a little less in terminal), so `size-4` is 16px and `w-80` is 320px. Any number
works, so each author picks one, and nobody checks whether a nearby one already exists.

Counted on main at 207bda2f9e, product code only (stories, tests and the preset excluded):

- **Spacing** (padding, gap, inset, translate) uses **23 numbers**. Thirteen of them are used 12 times or fewer:
  `0.75`, `1.25`, `1.75`, `2.25`, `2.75`, `3.5`, `4.25`, `5`, `6.5`, `7.5`, `9`, `12`, `14`.
- **Sizes** (`w`, `h`, `size` and their `min-` and `max-` forms) use **60 numbers**. Thirteen are used once.

Things that should match do not:

- Icons are sized five different ways, in pixels and in numbers (see "Icons").
- Popups that read as the same kind of box come in seven widths between 224px and 384px: `w-56`, `w-60`, `w-64`,
  `w-72`, `w-80`, `w-90`, `w-96`.

## How antfu does it

`@antfu/design` (read at 0d63ec3) has no spacing scale, no size names and no spacing rule in its blocklist; it
blocks only plain `z-` numbers. Its components stay on a short list out of habit: about 13 spacing numbers (mostly
`1`, `1.5`, `2`, `3`, `4`) and 27 size numbers.

- A control carries its own size inside the component: the icon button is always `w-9 h-9`, and no caller passes a
  size.
- A width is a plain number written where the component is used (`w-64`, `w-80`), from the same few numbers.

## Decisions (maintainer, 2026-12-14)

1. **Cut the numbers.** Every rare number moves to its nearest number on the allowed list, checked on screenshots.
2. **Add a blocklist rule** that refuses any spacing or size number not on the allowed list, as CONCIV-136 did for plain
   `z-` numbers. Here we go further than antfu, so the cut cannot wear away.
3. **No size names.** No `size-icon`, `h-control` or `w-menu`. Control sizes stay in the kit Button, which already
   owns them (its `size` prop). Widths stay plain numbers where the component is used, as antfu does.
4. **No Storybook page** for the scale. The README lists the allowed numbers.
5. **Icons are sized as Ariakit sizes them.** One variable, `--icon-size`, drives an icon's width, height and block
   margin, so its box is always one line tall with the icon centered. It defaults to `1em`. A control that wants a
   different icon size sets a step relative to its text, as Ariakit's slot `$size`: `icon-xs` (`1ex`), `icon-sm`
   (`1cap`), `icon-md` (`1em`), `icon-lg` (`0.875lh`), `icon-xl` (`1lh`). No icon carries `size-N`, fixed controls
   included. (Maintainer, 2026-12-15.)

## Icons

On main an icon gets its size five ways: `icon-line` (`1lh` plus a negative margin) on the icon or through
`svg:icon-line` on its parent, Button's own icon sizes, the ui-kit-chat `Icon`'s `small/normal/large` (fixed 14, 16,
20px), Lucide's `size={N}` pixel prop, and `size-N` classes at the caller.

Decided: one way.

- One preset rule sizes every icon (Lucide svgs and the registered icons, which carry the class `lucide`):
  `:where(svg.lucide){width:var(--icon-size,1em);height:var(--icon-size,1em);margin-block:calc((1lh - var(--icon-size,1em)) / 2);vertical-align:top}`.
  A top-aligned row lines its icon up with the first line, and an icon in running text fills its line. There is no
  inline margin: the gap at the caller is the only room between an icon and its text.
- The steps `icon-xs` to `icon-xl` set only `--icon-size`. They go on the control (like Ariakit's slot) or on the icon;
  the variable inherits.
- A row owns its line height (as Ariakit's frame does): a row whose texts set `leading-none` sets its line height on
  the row, so its icons' boxes match it.
- Gone: `icon-line` and its margin trim (the preset rule, every `icon-line` and `svg:icon-line` use), every
  `size={N}` and `size-N` on an icon, the `size` prop of the ui-kit-chat `Icon`, and `UiIconProps.size` in the plugin
  API. The plugin API's Button, IconButton and Loader keep their `size` props (control sizes).
- A control of fixed size owns its mark's size through a step on the control: icon-only Buttons, the checkbox check,
  stepper chevrons, tag remove X, swatch check and the like. No `size-N`.
- An icon used as a picture (the empty-state icons) keeps a size from the allowed list (`size-7`).
- A box that used `icon-line` only to be one line tall for something that is not an icon keeps a line-tall size.

## The allowed numbers

These lists are the starting point, taken from what main uses most. The final lists are what the screenshot pass
settles, shown to the maintainer before the rule turns on.

**Spacing, 11 numbers** (padding, gap, inset, translate, scroll padding; negative forms allowed on inset and
translate):

| Number    | conciv                             | Replaces                                                                             |
| --------- | ---------------------------------- | ------------------------------------------------------------------------------------ |
| `0`, `px` | 0, 1px                             |                                                                                      |
| `0.5`     | 2px                                | `0.75` → `0.5` or `1`                                                                |
| `1`       | 4px                                | `1.25` → `1` or `1.5`                                                                |
| `1.5`     | 6px                                | `1.75` → `1.5` or `2`                                                                |
| `2`       | 8px                                | `2.25` → `2` or `2.5`                                                                |
| `2.5`     | 10px (kept, maintainer 2026-12-15) | `2.75` → `2.5` or `3`                                                                |
| `3`       | 12px                               | `3.5` → `3` or `4`                                                                   |
| `4`       | 16px                               | `4.25`, `5` → `4` or `6`                                                             |
| `6`       | 24px                               | `6.5` → `6`                                                                          |
| `8`       | 32px                               | `7.5`, `9`, `12`, `14` → `8`, or a bracket where the site really needs its own value |

**Sizes** (w, h, size, and their min- and max- forms):

- Numbers up to `56` only: `0`, `px`, `0.5`, `1`, `1.5`, `2`, `3`, `3.5`, `4`, `4.5`, `5`, `6`, `7`, `8`, `9`, `10`, `11`,
  `12`, `14`, `16`, `20`, `24`, `32`, `40`, `48`, `56`. Button's squares are `6`, `7`, `8`, `9`; `11` is the 44px touch
  target. (`4.5` and `14` added by the maintainer 2026-12-15 after the screenshot pass.)
- Anything wider or taller than `56` (224px) uses Wind4's named sizes, never a number (maintainer 2026-12-16, as
  `@antfu/design` does): `3xs` 256px, `2xs` 288px, `xs` 320px, `sm` 384px, `md` 448px, `lg` 512px, `xl` 576px, `2xl`
  672px, `3xl` 768px and up, plus the custom `narrow` 400px for the panel's own width. So there is one way to write
  each wide size.
- Moves: `0.375` → `0.5`; `1.25` → `1`; `1.75` → `1.5` or `2`; `2.5`, `2.75` → `2` or `3`; `3.75` → `3.5` or `4`;
  `5.5` → `5` or `6`; `8.5` → `8` or `9`; `10.5`, `11.5` → `10`, `11` or `12`; `13`, `14.5` → `12`, `14` or `16`;
  `28`, `30` → `24` or `32`; `35`–`37.5` → `32` or `40`; `42`–`45` → `40` or `48`; `55` → `56`. Above `56`: `64` →
  `3xs`, `72` → `2xs`, `80` → `xs`, `96` → `sm`, `104`, `112` → `md`, `120` → `md` or `lg` (the smaller unless the
  screenshot shows cut content), `136`, `160` → `xl` or `2xl` (the session card story frame takes `2xl`), or a bracket
  where the site really needs its own value.

**Not checked by the rule:** keywords (`full`, `auto`, `fit`, `min`, `max`, `screen`), fractions (`1/2`) and
brackets. Brackets stay as CONCIV-126 decided: fine for one-off geometry in the component (`calc`, `min`, `clamp`,
`var`), never for a token value.

## The rule

- One entry in `packages/uno-preset/src/blocklist.ts`, built from the two lists, so the lists live in one place. It
  matches the utility behind any variant, with or without a minus sign.
- Its message names the nearest allowed numbers and points at the preset README.
- It runs where the existing rules run: the generator (so a refused class makes no CSS, in the widget, Storybook and
  every plugin sheet), `unocss/blocklist` in lint, and CI's `check-uno-blocklist`.
- The generator refuses the class everywhere, stories included: the lint override for stories cannot bring a refused
  class back (CONCIV-136). So stories move their numbers too.
- A preset shortcut's own expansion is never re-checked, so a shortcut may hold any number. None needs to today.

## Order of work

One branch from main (`refactor/spacing-steps`), one herdr lane, local commits. The orchestrator opens a draft PR
when the branch is ready (maintainer, 2026-12-15).

1. **Icons first:** the preset rule and `icon-line`'s removal in one commit, then one commit per package (same
   package order): icon sizes, pixel props and `icon-line` out, the `Icon` and plugin API `size` props removed.
   Screenshot pass after.
2. **Moves, one package per commit,** in this order: ui-kit-system, ui-kit-chat, ui-kit-chat-tools,
   frontend-app-api, frontend-defaults, then the plugins. Each commit only changes numbers on the lines that hold
   them (the touch rule from the narrow CONCIV-126 plan); no restyling.
3. **Screenshot pass** after each package: every story, four skins, main against the branch. A story that changes
   by more than the move itself is fixed, or shown to the maintainer.
4. **The rule, the README list and the preset test** in the last commit.

## Testing

- **The preset unit test** (`packages/uno-preset/test/unit/preset.unit.test.ts`) gains refused and allowed pairs:
  `p-2.75`, `gap-1.25`, `-translate-x-0.75`, `w-37.5`, `size-5.5`, `hover:h-13`, `w-64`, `max-h-80` make no CSS; `p-2.5`, `gap-1`,
  `-translate-x-1`, `w-56`, `w-md`, `max-h-xs`, `size-3.5`, `w-full`, `w-1/2`, `w-[calc(100%-2rem)]` do.
- **CI's blocklist check and lint** prove no refused number is left in product code.
- **The screenshot diff** against main is the review of every move; there is no other automated check of spacing.
- Nothing automated catches a pixel `size={N}` on an icon; review greps for it, and the `Icon` type no longer
  takes `size`, so typecheck catches those callers.
- No new story, no test budget raise beyond the added assertions.

## Out of scope

- Radius, type, opacity, durations and z-index.
- Removing the default widths kit parts set for themselves (Menu and Popover `min-w-44`, Dialog `w-90`, Toast `w-80`,
  ColorPicker `w-60`, NumberInput `w-36`). They stay in the kit; an off-list one only moves to the nearest allowed number,
  like every other class.
- The marketing site, examples and e2e host apps (already outside the blocklist).
- CONCIV-135 (plugin builds skip UnoCSS transformers).
