# uno-preset/src

## Overview

`presetConciv()` (`uno-preset.ts`) is presetWind4 (reset preflight off, variablePrefix `unx-`, class-based dark mode) plus presetTypography, the theme, and the shared shortcuts and rules. A name is here only while two packages use it.

`presetConciv({sheet: 'plugin'})` emits utilities and presetWind4's properties layer only (no theme variables, no `@property` preflight), so a plugin's sheet adds nothing the app's sheet owns. `pluginSheetConfig` is a plugin package's whole UnoCSS config, scanning only its own `src`; `buildPluginSheet` (`plugin-sheet.ts`) runs it and writes `src/.generated/css.ts`.

## Invariants

- `theme.ts`: Wind4's own keys pointed at our values: `radius`, `font`, `ease`, `duration` (`collapse-open` 200ms and `collapse-close` 150ms, the one home of a fold's timing), `shadow` (`shadow-sm`, `shadow-lg`), `animation`, `leading-trace-gutter`, `property` (so `transition-[translate,scale,rotate]` names those properties), the `data`/`aria` state maps (`data-open:` is `[data-state="open"]`) and the `narrow` container (400px, `@narrow:`; the chat pane's density query reads it as `theme(container.narrow)`). The type scale is Wind4's, untouched. A skin overrides the radius, font, ease and shadow variables through `Skin.theme` (ui-kit-system `skin-contract.ts`). Also `zLayers`, the app's named stacking layers, antfu's way: one ladder written lowest first, each layer its own small number with room between, the one place a z-index is written since the blocklist bans plain `z-*`. The widget host is its own stacking context, so the ladder only orders the widget's own layers: below the base, the in-flow parts and `z-error-banner`, then `z-floating-panel`, `z-toast`, the modal and drawer layers, `z-dropdown` and `z-tooltip` above every modal, since they open from inside dialogs and drawers, then the launcher's drag marks (`z-drag-preview`) and its edge tab (`z-edge-tab`) on top, so the tab shows over its own mark while it is dragged.
- `colors.ts`: the closed color set. `colors` replaces Wind4's palette (`extendTheme` in `uno-preset.ts` merges the theme, then sets `colors` whole), so a palette class generates nothing; `colorShortcuts` maps antfu's class names (`bg-base`, `color-muted`, `color-error` …) to the `--chat-*` variables, from the data the token page also reads; `text-*` is only a size, and the blocklist refuses a `text-<color>`.
- `shortcuts.ts`: the shared shortcuts that are not color, motion or prose.
- `motion.ts`: the keyframes (the theme's `animation`), the shared `anim-*` and `trans-*` shortcuts (every `anim-*` has a `motion-reduce` fallback; a `trans-*` is named for the properties it moves), the loader's angles (`loaderAngles`, one table for each arc's start and end), and `animationEaseAfterWind4`, the `animate-ease-*` rules reading the theme curves, a nested preset so they sort after Wind4's literal ones. A keyframe one component uses lives here too, named after it (`drawer-in`, `pin-input-shake`) and never under a name Wind4 ships, since the theme is the only place UnoCSS emits keyframes.
- `rules.ts`: `shadow-sm` and `shadow-lg` reading the theme's `--shadow-*` variables, `duration-<key>` reading its `--duration-*` variables (Wind4 reads them only in `animate-duration-<key>`), the panel inset (`px-inset`, `ps-inset`), the timeline gutter (`ps-trace-gutter`, `w-trace-gutter`), and optical spacing from the font, where `(1lh - 1cap) / 2` is the slack above the capitals: `pad-optical-<n>` (padding and gap in `0.25em` steps, scaled by `--optical-scale`; `pad-optical-<n>/<gap>` sets the gap in spacing steps instead, as `text-sm/6` sets a line height), `optical-inset-<n>` with `px-optical-inset` (a list's text inset, a registered length (`opticalInset`) so rows inherit pixels), `icon-line` and `text-cap-box`.
- `blocklist.ts`: margin except `m*-auto` and `m*-0`, plain z-index, `!`, color variable shorthand, one-off transparency, `text-<color>` and Tailwind palette colors, each a RegExp with the message the lint shows.

- `postprocess` (`uno-preset.ts`): every utility is `noMerge`. Vite 8's lightningcss wraps a merged selector list holding `:has()` in `:is()`, which gave every selector the specificity of the most specific one.
- `typography.ts`: presetTypography with every prose color variable read from the closed set's own names (`colors.ts`), named with `variablePrefix`, one paragraph gap for paragraphs, lists and quotes, and `prose-chat`, which is `prose-default prose-sm`, since `prose` adds the palette's `prose-gray`.
- `propertyPreflight` (`uno-preset.ts`): the one place a custom property is registered with `@property` (the loader's angles, `--optical-inset`), app sheet only; the widget copies these rules to the page, since a shadow root ignores `@property`.

## Verification

- Typecheck: `pnpm exec turbo run typecheck --filter=@internal/uno-preset` from the repo root
- Test: `pnpm exec turbo run test --filter=@internal/uno-preset` from the repo root
