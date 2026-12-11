# uno-preset/src

## Overview

`presetConciv()` (`uno-preset.ts`) is presetWind4 (reset preflight off, variablePrefix `unx-`, class-based dark mode) plus presetTypography, the theme, and the shared shortcuts and rules. A name is here only while two packages use it.

`presetConciv({sheet: 'plugin'})` emits utilities and presetWind4's properties layer only (no theme variables, no loader preflight), so a plugin's sheet adds nothing the app's sheet owns. `pluginSheetConfig` is a plugin package's whole UnoCSS config, scanning only its own `src`; `buildPluginSheet` (`build-shadow-css.ts`) runs it and writes `src/.generated/css.ts`.

## Invariants

- `theme.ts`: Wind4's own keys pointed at our values: `colors`, `radius`, `font`, `ease`, `animation`, `leading-chat-gutter`, the `data`/`aria` state maps (`data-open:` is `[data-state="open"]`) and the `narrow` container (400px, `@narrow:`; the chat pane's density query reads it as `theme(container.narrow)`). The type scale is Wind4's, untouched. Re-exports the color data, `shadows` and Wind4's `text` for the token page.
- `colors.ts`: the closed color set. `colors` replaces Wind4's palette, so a palette class generates nothing; `colorShortcuts` maps antfu's class names (`bg-base`, `color-muted`, `text-error` …) to the `--chat-*` variables, from the data the token page also reads.
- `shortcuts.ts`: `zLayers`, the app's named stacking layers, antfu's way: one ladder written lowest first, each layer its own small number with room between, the one place a z-index is written since the blocklist bans plain `z-*`. The widget host is its own stacking context, so the ladder only orders the widget's own layers: below the base, the in-flow parts and `z-error-banner`, then `z-floating-panel`, `z-toast`, the modal and drawer layers, `z-dropdown` and `z-tooltip` above every modal, since they open from inside dialogs and drawers, then the launcher's drag marks (`z-drag-preview`) and its edge tab (`z-edge-tab`) on top, so the tab shows over its own mark while it is dragged; `shadows` (`shadow-sm`, `shadow-lg` on the skin's shadows); and the shared shortcuts.
- `motion.ts`: the theme `ease` and keyframes, the shared `anim-*` and `trans-*` shortcuts (every `anim-*` has a `motion-reduce` fallback), and the loader's `@property` registrations (app sheet only). A keyframe one component uses lives here too, named after it, since the theme is the only place UnoCSS emits keyframes.
- `rules.ts`: the panel inset (`px-chat-inset`, `ps-chat-inset`), the timeline gutter (`ps-chat-gutter`), and optical spacing from the font, where `(1lh - 1cap) / 2` is the slack above the capitals: `pad-optical-<n>` (padding and gap in `0.25em` steps, scaled by `--optical-scale`), `optical-inset-<n>` with `px-optical-inset` (a list's text inset, an `@property` length so rows inherit pixels), `icon-line` and `text-cap-box`.
- `blocklist.ts`: margin except `m*-auto` and `m*-0`, plain z-index, `!`, color variable shorthand, one-off transparency and Tailwind palette colors, each with the message the lint shows.

- `postprocess` (`uno-preset.ts`): every utility is `noMerge`. Vite 8's lightningcss wraps a merged selector list holding `:has()` in `:is()`, which gave every selector the specificity of the most specific one.
- `typography` (`uno-preset.ts`): every prose color variable is set to a closed-set variable, named with `variablePrefix`; `prose-chat` is `prose-default prose-sm`, since `prose` adds the palette's `prose-gray`.

## Verification

- Typecheck: `pnpm exec turbo run typecheck --filter=@internal/uno-preset` from the repo root
- Test: `pnpm exec turbo run test --filter=@internal/uno-preset` from the repo root
