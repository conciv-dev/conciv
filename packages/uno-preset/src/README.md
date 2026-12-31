# uno-preset/src

## Overview

`presetConciv()` (`uno-preset.ts`) is presetWind4 (reset preflight off, variable prefix `unx-`, class-based dark mode)
with the theme, the typography preset, the shortcuts, rules and variant below, the blocklist, and two preflights: one
registers `@property --fold` and `--loader-angle-a..d`, the other sizes every Lucide icon
`var(--icon-size, 1em)` square and centers it on a one-line box (`margin-block: calc((1lh - var(--icon-size, 1em)) /
2)`, `vertical-align: top`; under `:where`, no specificity, so any class on the icon wins). The `icon-<step>` rules set
`--icon-size`. The package README says what belongs here and
lists every class; this file maps the source.

| File                  | Holds                                                                                                               |
| --------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `uno-preset.ts`       | `presetConciv`, `rules` (the UnoCSS rules), the `@property` and icon preflights, `pluginSheetConfig`                |
| `theme.ts`            | the theme, the closed color set (`neutralColors`, `statusTextColors`, `colorShortcuts`, `colors`), `variablePrefix` |
| `motion.ts`           | `animation` (keyframes, durations, counts, fill modes) and the `anim-*` / `trans-*` shortcuts                       |
| `shortcuts.ts`        | the shared shortcuts, `controls`, `effects`, `shadows` and `layers` (the z ladder)                                  |
| `rules.ts`            | `ruleDefinitions`: the inset, gutter, optical and icon-step rules                                                   |
| `define-rule.ts`      | `defineRule`, which checks a rule's shape and returns it                                                            |
| `merge.ts`            | `mergeConfig`, the tailwind-merge extension, and the Wind4 aliases                                                  |
| `variants.ts`         | `svgVariant`, and `dataStates` / `ariaStates` for the theme's `data` and `aria` maps                                |
| `typography.ts`       | presetTypography with every prose color on a closed-set variable                                                    |
| `blocklist.ts`        | the blocklist, the spacing and size lists, and the message the lint shows for each rule                             |
| `build-shadow-css.ts` | `buildPluginSheet`                                                                                                  |
| `panel.ts`            | `PANEL`, the panel geometry, `PHONE_WIDTH`, and `container` (`@narrow:`)                                            |
| `media.ts`            | `REDUCED_MOTION_QUERY`                                                                                              |

## Invariants

- Theme tokens are typed with `satisfies Theme[...]` and shortcut maps with `satisfies StaticShortcutMap`. A shortcut's
  expansion may hold brackets: the blocklist checks the class written in the source.
- `extendTheme` replaces Wind4's palette with `colors`, so a palette class generates nothing, and merges `radius`,
  `font`, `ease`, `shadow` and `text` over Wind4's own keys, so every key the theme does not name stays Wind4's.
- `postprocess`: every utility is `noMerge`, so UnoCSS never joins rules with the same body into one selector list.
  Vite 8's lightningcss minify wraps a list holding a selector its target lacks (`:has()` before Firefox 121) in
  `:is()`, which gives every selector in it the specificity of the most specific one, so a plain utility beat a row's
  `hover:` one.
- `typography`: the prose variables are named with `variablePrefix`, the `unx-` Wind4 also gets, because its
  postprocess renames the variables the typography rules read. `kbd` has no shadow, since its shadow needs an `rgb()`
  channel triple no token is. `prose-chat` uses `prose-default`, because `prose` adds `prose-gray`, which reads the
  palette.
- The optical rules, optical spacing from the font: a line is `1lh` tall and its capitals `1cap`, so `(1lh - 1cap) / 2`
  is the slack above and below the capitals.
  - `pad-optical-<n>`: `--optical-py` is `<n>` steps of `0.25em`, scaled by `--optical-scale` (default 1);
    `--optical-px` adds the slack. Padding-block is `--optical-py` and padding-inline is `--optical-px`; the rule sets
    no `gap`.
  - `gap-optical` (`gap`) and `gap-x-optical` (`column-gap`) read `--optical-px`, so a row whose children want the
    same optical spacing as its padding writes one beside its `pad-optical-<n>` and the two cannot disagree: there is
    no step to repeat. They take no value, as `px-optical-inset` takes none. Without a `pad-optical-<n>` on the same
    element `--optical-px` is whatever an ancestor set, or nothing, and then `gap` falls back to `normal`. There is no
    `gap-y-optical`: `--optical-px` is the inline value, and a block-axis gap would want `--optical-py`.
  - `optical-inset-<n>` sets `--optical-inset`, registered with `@property` as a `<length>`, so rows inherit pixels;
    `px-optical-inset` pads a row's sides with it. Inside a shadow root `@property` is ignored; the widget hoists every
    `@property` of its sheet into `document.head`.
  - `text-cap-box`: trims the text to cap height and baseline, and where `text-box` is supported gives the line height
    back as even padding, so the capitals sit in the box's middle. It needs a block or flex-item box.
- `panel.ts` and `media.ts` have no dependencies and are safe in the browser bundle. Their consumers list uno-preset
  under `devDependencies`, so a published package's build inlines them and never depends on the private package.
- `presetConciv({sheet: 'plugin'})` emits no theme variables and neither preflight: a plugin renders inside the widget,
  whose sheet has them. `buildPluginSheet` runs `pluginSheetConfig` over a plugin's `src` (tests, specs, stories and
  `.generated` left out) and writes `src/.generated/css.ts`.
