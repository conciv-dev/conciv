# uno-preset/src

## Overview

`presetConciv()` (`uno-preset.ts`, preset name `@internal/uno-preset`) builds the conciv UnoCSS preset: presetWind4 (reset preflight off, variablePrefix `unx-`, class-based dark mode) plus a typography preset themed with --chat-* CSS variables, theme tokens (colors, radius, fonts, easing, keyframes, text sizes, durations, spacing), shortcuts for motion, transitions, effects and shadows, and block rules for json-tree, density and the loader.

`presetConciv({sheet: 'plugin'})` emits utilities and presetWind4's properties layer only (no theme variables, no loader or spacing preflight), so a plugin's own sheet adds nothing the app's sheet already owns; its `@property` rules reach the document through the shell's `AdoptedStyle`. `pluginSheetConfig` is a plugin package's whole UnoCSS config, scanning only its own `src`; `buildPluginSheet` (`build-shadow-css.ts`) runs it over a plugin's `src` (tests, specs, stories and `.generated` left out) and writes `src/.generated/css.ts`.

## Invariants

- Theme tokens (`colors.ts`, `radius.ts`, `fonts.ts`, `easing.ts`, `animation.ts`, `type-scale.ts`, `duration.ts`, `spacing.ts`): typed with `satisfies Theme[...]`
- `spacingPreflight` (`spacing.ts`, app sheet only): declares `--spacing-<key>` on `:root, :host` for every theme spacing key but DEFAULT (ours and presetWind4's named ones). presetWind4's theme preflight with `theme: true` skips the `spacing` key, yet its utilities read `var(--spacing-<key>)` (`w-chat-mark`, `size-chat-mark-dot`, `p-xs`)
- `postprocess` (`uno-preset.ts`): every utility is `noMerge`, so UnoCSS never joins rules with the same body into one selector list. Vite 8's lightningcss minify wraps a list holding a selector its target lacks (`:has()` before Firefox 121) in `:is()`, which gives every selector in it the specificity of the most specific one (`.[background:transparent]` beat `hover:[background:...]`). Unmerged, lightningcss merges only lists every target supports, as a plain list
- Shortcut maps (`motion.ts`, `effects.ts`, `shadow.ts`, `shortcuts.ts`, `loader.ts`): `satisfies StaticShortcutMap`
- `insetRules` (`inset.ts`): `px-chat-inset`, `ps-chat-inset`, `pe-chat-inset`, the panel's horizontal inset, one token for every row on the panel's edge; the value is `calc(var(--spacing) * 5)` written into each rule (what `px-5` gives), so it is computed where it is used and follows a skin's `--chat-space` inside `chat-density` exactly as `px-5` did. It is a rule, not a theme spacing key, because a theme spacing key is one `--spacing-<key>` variable declared once on `:root, :host`, computed there, so it could not follow a `--spacing` that `chat-density` sets lower down
- `blockRule` (`loader.ts`), `densityRules` (`density.ts`), `jsonTree` (`json-tree.ts`): match the exact class name and scope CSS with `toEscapedSelector`
- `motion` (`motion.ts`): every anim-* shortcut has a motion-reduce fallback; loader rules include prefers-reduced-motion blocks
- `loader-size` (`loader.ts`): `data-size` sm or lg, default 8rem

## Side Effects

- `loaderPreflight` (`loader.ts`): injects global @keyframes and @property CSS when UnoCSS generates

## Verification

- Typecheck: `pnpm exec turbo run typecheck --filter=@internal/uno-preset` from the repo root (the package has no `test` script)
