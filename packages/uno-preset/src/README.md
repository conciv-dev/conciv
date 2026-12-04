# uno-preset/src

## Overview

`presetConciv()` (`uno-preset.ts`, preset name `@internal/uno-preset`) builds the conciv UnoCSS preset: presetWind4 (reset preflight off, variablePrefix `unx-`, class-based dark mode) plus a typography preset themed with --chat-* CSS variables, theme tokens (colors, radius, fonts, easing, keyframes), shortcuts for motion, transitions, effects and shadows, optical spacing rules (`pad-optical-<n>`, `icon-line`, `text-cap-box`), the chat column (`chat-column`, `chat-bubble`) and block rules for json-tree, density and the loader.

`presetConciv({sheet: 'plugin'})` emits utilities only (no preflight, no theme variables), so a plugin's own sheet adds nothing the app's sheet already owns; `pluginSheetConfig` is a plugin package's whole UnoCSS config, scanning only its own `src`.

## Invariants

- Theme tokens (`colors.ts`, `radius.ts`, `fonts.ts`, `easing.ts`, `animation.ts`): typed with `satisfies Theme[...]`
- Shortcut maps (`motion.ts`, `effects.ts`, `shadow.ts`, `shortcuts.ts`, `loader.ts`): `satisfies StaticShortcutMap`
- `trans-morph` (`motion.ts`): transitions `width`, `height`, `border-radius` and `rotate` on `--chat-duration-normal` and `--chat-ease`, none under reduced motion; for an icon whose shape morphs, such as the connected-agent chip's ×, whose two bars grow and turn into one stop square.
- `gutterRules` (`gutter.ts`): `p-chat-gutter` and `ps-chat-gutter`, the chat's timeline gutter (`--chat-trace-gutter`), and `ps-chat-trace-content`, the start of a trace row's content (`--chat-trace-content`, in ui-kit-chat's tokens, which the rail's card arm also reads), and `w-chat-mark`, `size-chat-mark`, `size-chat-mark-dot`, a trace row's mark column and its running ring (`--chat-mark`, `--chat-mark-dot`), written into each rule for the same reason as `insetRules` below. `start-chat-mark` puts a box at the mark column's width from the start, the rail's spine. `gap-chat-turn`, `pt-chat-turn` and `h-chat-turn` are the chat's turn gap (`--chat-turn-gap`): the thread column's gap between its rows, the top padding each turn of the message list carries (the list itself has no gap, so a turn that continues the trace rail above it leaves the padding out), and the height of the rail piece drawn through that gap.
- `inThread` (`variants.ts`): the `in-thread:` variant, `[data-thread-list] &`: a class that applies only inside the chat's message list, e.g. the turn rows' timeline indent `in-thread:ps-chat-gutter`, which a turn drawn elsewhere (a hover card) does not get.
- `insetRules` (`inset.ts`): `px-chat-inset`, `ps-chat-inset`, `pe-chat-inset`, the panel's horizontal inset, one token for every row on the panel's edge; the value is `calc(var(--spacing) * 5)` written into each rule (what `px-5` gives), so it is computed where it is used and follows a skin's `--chat-space` inside `chat-density` exactly as `px-5` did. It is a rule, not a theme spacing key, because presetWind4 here declares no `--spacing-<key>` variable for theme spacing keys (a `chat-mark` spacing key resolved to an undeclared `--spacing-chat-mark`, so the mark column took its glyph's width and the running ring drew at 2px)
- `opticalRules` (`optical.ts`), optical spacing from the font, so the space around a line's capitals is equal on every side. A line is `1lh` tall and its capitals `1cap`, so `(1lh - 1cap) / 2` of empty space sits above the capitals and below the baseline.
  - `pad-optical-<n>`: `--optical-py` is `<n>` steps of `0.25em`, the control's own text size (Ariakit's `ui-spacing-em`), so a control is sized by its text size token alone and a smaller text gets a smaller frame. `--optical-px` is `--optical-py` plus that line slack; padding-block is `--optical-py`, padding-inline and the flex/grid gap are `--optical-px`. A control's height is `1lh + 2 * --optical-py`. Density: the em step is multiplied by `--optical-scale` (default 1), which `chat-density` sets to `--chat-space / 0.25rem` (a skin's density against the default step, `0.94` for the terminal skin's `0.235rem`), so a denser skin shrinks the em step inside the thread and composer exactly as it shrinks `--spacing`. CSS cannot divide two lengths, so the ratio is written `tan(atan2(var(--chat-space), 0.25rem))`, which is that quotient as a number in every browser with trigonometric functions. The em resolves on each element that reads `--optical-py`, so an `icon-line` child must keep its control's text size (an svg or a button with inherited font)
  - `icon-line`: an icon next to text is `1lh` square, with `margin-inline: calc(var(--optical-py) - var(--optical-px))` so an icon at a control's edge keeps the control's vertical padding as its side padding (0 outside a `pad-optical-*` parent)
  - `text-cap-box`: `text-box: trim-both cap alphabetic` trims the text to cap height and baseline, and where `text-box` is supported `padding-block: calc((1lh - 1cap) / 2)` gives the line height back evenly, with `min-height: 1lh` (Ariakit's `ui-badge-label`, `badge.css`). The box stays one line tall with the capitals exactly in its middle, so `pad-optical-*` around it keeps its math and `items-center` lines up the capitals of different fonts on one row. Without `text-box` (Firefox) the box is its plain line, as before. It needs a block or flex-item box (an inline span ignores the padding)
- `columnRules` (`column.ts`): `chat-column` is the chat column, `width: 100%` up to `46rem`; the widget root's `data-chat-width` (the Chat width setting) picks `30.5rem` for `focused` and `62rem` for `wide`, so nothing else reads the setting. The parent centres the column (`items-center` on a flex column), never a margin. `chat-bubble` is a user prompt: `fit-content` up to `min(82%, 64ch)`, aligned end with `self-end` in its flex column
- `densityRules` (`density.ts`): `chat-density` sets `--spacing` to the skin's `--chat-space` and `--optical-scale` to `--chat-space / 0.25rem`
- `blockRule` (`loader.ts`), `densityRules` (`density.ts`), `jsonTree` (`json-tree.ts`): match the exact class name and scope CSS with `toEscapedSelector`
- `motion` (`motion.ts`): every anim-* shortcut has a motion-reduce fallback; loader rules include prefers-reduced-motion blocks
- `loader-size` (`loader.ts`): `data-size` sm or lg, default 8rem

## Side Effects

- `loaderPreflight` (`loader.ts`): injects global @keyframes and @property CSS when UnoCSS generates

## Verification

- Typecheck: `pnpm exec turbo run typecheck --filter=@internal/uno-preset` from the repo root (the package has no `test` script)
