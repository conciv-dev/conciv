# @internal/uno-preset

## Overview

Private UnoCSS preset that every `uno.config.ts` in the repo loads, built with tsdown into `dist`. It is presetWind4
with the conciv theme and only the design two or more packages share. The lint's `unocss/*` rules read the repo-root
`uno.config.ts` (`.oxlintrc.json` `settings.unocss.configPath`), which loads this preset from its source, so the lint
needs no build. Source map: [src/README.md](./src/README.md).

## What goes where

- **Shared design lives here**: the theme on Wind4's own keys, the closed color set, the keyframes, and the few
  shortcuts and rules more than one package uses.
- **Single-use styling lives in its component**: a named const of plain classes in the file that uses it. A one-off
  value is a bracket in that component (`duration-[500ms]`, `[transition:…]`). A value the theme has is never a
  bracket: write the theme key (`text-sm`, `rounded-lg`, `ease-out`).
- **Skins** are hand-written CSS variables in `packages/ui-kit-system/src/tokens.css`, switched by `data-theme`. The
  theme here names those variables; its only own values are the type scale, `leading`, `tracking` and the keyframes.
- **Icons** are sized by one variable, as Ariakit's slots are: a preflight sizes every svg with the class `lucide` to
  `var(--icon-size, 1em)` square and gives it a block margin of `(1lh - var(--icon-size, 1em)) / 2`, so its box is one
  line tall and the icon sits centered on its line (`:where(svg.lucide)`, so any class wins). The size is a step
  relative to the text, set on the icon or on its control (the variable inherits): `icon-xs` (`1ex`), `icon-sm`
  (`1cap`), `icon-md` (`1em`, the default), `icon-lg` (`0.875lh`), `icon-xl` (`1lh`). No icon carries a `size-*`;
  a row whose texts set `leading-none` owns its line height, and so does a fixed control smaller than a line. Only a
  picture (an empty state, an error screen, an attachment tile) keeps a `size-*`.

## The theme

All on Wind4's keys, so the classes are Wind4's: `rounded-lg`, `font-mono`, `ease-out`, `shadow-lg`, `text-sm`.

| Key         | Values                                                                                                                                                   |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `colors`    | the statuses `primary`, `error`, `success`, `warning` (each with `hover`, `soft`, `edge`, `focus`), plus `transparent`, `current`, `inherit`; no palette |
| `radius`    | `xs`, `sm`, `md`, `lg`, `xl`, `pill` from `--radius-*`                                                                                                   |
| `font`      | `sans`, `mono`, `display` from `--font-*`                                                                                                                |
| `ease`      | `out`, `in-out`, `expo` from `--ease-*`; `animate-ease-<key>` reads the same                                                                             |
| `shadow`    | `sm`, `lg` from `--shadow-*`                                                                                                                             |
| `text`      | `xs` 11px, `sm` 12px, `base` 14px, `lg` 16px; every other size is Wind4's                                                                                |
| `leading`   | `chat` (1.45), `chat-gutter` (`--chat-trace-gutter`)                                                                                                     |
| `tracking`  | `chat-caps` (0.13em), `chat-tight` (-0.012em)                                                                                                            |
| `data`      | `open`, `closed`, `checked`, `disabled`, `readonly`, `invalid`, `highlighted`, `selected`, `active`, `focus-visible` (`data-open:` …)                    |
| `aria`      | `current` (`aria-current:`)                                                                                                                              |
| `animation` | the `chat-*` keyframes with their durations, counts and fill modes                                                                                       |

The neutral colors are shortcuts over the skin's variables: `bg-base`, `bg-secondary`, `bg-raised`, `bg-sunken`,
`bg-hover`, `bg-active`, `bg-backdrop`, `color-base`, `color-muted`, `color-faint`, `color-inverted`, `border-base`,
`border-strong`, `border-control`, and the status text colors (`color-primary`, `text-primary` …).

## Shortcuts, rules and variants

- `motion.ts`: `anim-*` (each with its reduced-motion fallback) and `trans-*`.
- `shortcuts.ts`: `prose-chat`, `scrollbar-hidden`, `outline-focus`, `focus-ring`, `max-w-viewport-inset`,
  `margin-reset`, `font-inherit-all`, `press-scale`, `trans-press`, `grid-icon-body`, `shadow-tooltip`, and the
  `shadow-chat-*` shadows and `layers`, the z ladder below; `children-over-inline-styles` puts `!important` on its
  children's position, inset, size, transform, opacity, visibility, border, radius and shadow, to beat zag's inline
  styles in the PiP window.
- `rules.ts`: optical spacing (`pad-optical-<n>`, which sets padding only, `row-optical-<n>` and `row-x-optical-<n>`,
  which a row writes instead to carry that padding and the gap derived from it in one class, `optical-inset-<n>`,
  `px-optical-inset`, `text-cap-box`), the icon steps (`icon-xs`, `icon-sm`, `icon-md`, `icon-lg`, `icon-xl`, each setting only
  `--icon-size`), the panel inset (`px-chat-inset`, `ps-chat-inset`) and `ps-chat-gutter`. Each is made by
  `defineRule` (`define-rule.ts`): its name once, its CSS (an object, or a function of the value and the escaped
  selector), and `replaces`, the tailwind-merge group ids of the utilities it overrides.
- `variants.ts`: `svg:`, any svg inside.

## Merging a caller's class

`mergeConfig` (`./merge`) is the tailwind-merge extension `cn` in `@conciv/ui-kit-system` is built from. It holds:

- one class group per rule, conflicting with the groups its `replaces` names, from the same list as the UnoCSS rules;
- the Wind4 names kit callers pass that tailwind-merge does not group: `color-*`, `leading-inherit|chat|chat-gutter`,
  `tracking-chat-caps`, `rounded-pill|<n>`, `content-empty`, `h-<n><unit>`, `w-$…`, `max-h-<n><unit>`,
  `max-w-<n><unit>|$…`, `min-w-$…`, `top-$…`, `left-$…`, `stroke-cap-round`, `border-s-solid`;
- the `trans-*` shortcuts as one group, since a caller's `trans-color-bg` replaces Button's `trans-press`;
- no `font-size` to `leading` conflict: a Wind4 `text-<size>` reads `--unx-leading`, so a `leading-*` always wins.

A kit part merges with `cn(base, props.class)`, the caller last. tailwind-merge only removes whole classes, so a
caller's longhand (`px-3`) over a kit's rule (`pad-optical-2`) keeps both, and the sheet order decides, as before.

## The z ladder

Every z-index is a named layer, one map in `shortcuts.ts`, ascending, named by purpose. Two elements on one layer
tie, and a tie falls to DOM order: the later one paints on top. A popup sits above what opens it: a dropdown or
tooltip inside a dialog or drawer shows on top.

| Layer        | Value | For                                                               |
| ------------ | ----- | ----------------------------------------------------------------- |
| `z-under`    | -10   | behind the page or panel content: the whiteboard, the panel ruler |
| `z-raised`   | 10    | above its siblings in place: a corner action, a strip, a handle   |
| `z-nav`      | 20    | the title bar, a page banner                                      |
| `z-floating` | 30    | a floating panel                                                  |
| `z-toast`    | 40    | toasts                                                            |
| `z-modal`    | 50    | a dialog, its backdrop first                                      |
| `z-drawer`   | 60    | a drawer, its backdrop first                                      |
| `z-dropdown` | 70    | menus, selects, popovers, hover cards                             |
| `z-tooltip`  | 80    | tooltips                                                          |
| `z-drag`     | 90    | drag marks and the launcher's edge tab                            |

## The blocklist

`blocklist.ts`, carried by `presetConciv`, so every config generates nothing for:

- `!important` on any utility (`!p-2`, `p-2!`, `hover:!bg-hover`): a kit part merges your class over its own with
  `cn`; beat an inline style with the `style` prop;
- a plain z-index (`z-50`, `z-[70]`, `-z-1`, `z-0`, behind any variant): use a layer from the ladder; `z-auto` is
  allowed, and a shortcut's expansion is never re-checked;
- a margin, except `m*-auto`: space boxes with the parent's `gap` or padding;
- an old chat color (`bg-chat-…`, `color-chat-…`, `border-chat-…`); the `shadow-chat-*` shortcuts are not colors;
- on a color utility, a CSS variable shorthand (`bg-$chat-surface`), a one-off transparency (`bg-primary/10`) or a
  Wind4 palette color (`bg-white`, `text-red-500`);
- a spacing or size number that is not on its list (below), behind any variant, with or without a minus sign
  (`p-2.75`, `-translate-x-0.75`, `hover:h-13`, `w-64`). The message names the nearest allowed numbers.

### Spacing and sizes

A number is a multiple of `--spacing` (4px in the conciv skin). The two lists live once, in `blocklist.ts`:

| Utilities                                                                                                                                                         | Allowed numbers                                                                                                                                      |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| spacing: `p*`, `m*`, `gap*`, `space-*`, `inset*`, `top`/`right`/`bottom`/`left`/`start`/`end`, `translate*`, `scroll-m*`/`scroll-p*`, `indent`, `border-spacing*` | `0`, `px`, `0.5`, `1`, `1.5`, `2`, `2.5`, `3`, `4`, `6`, `8`                                                                                         |
| sizes: `w`, `h`, `size`, and their `min-` and `max-` forms                                                                                                        | `0`, `px`, `0.5`, `1`, `1.5`, `2`, `3`, `3.5`, `4`, `4.5`, `5`, `6`, `7`, `8`, `9`, `10`, `11`, `12`, `14`, `16`, `20`, `24`, `32`, `40`, `48`, `56` |

Above `56` (224px) a size takes Wind4's name, never a number: `3xs` 256px, `2xs` 288px, `xs` 320px, `sm` 384px, `md`
448px, `lg` 512px, `xl` 576px, `2xl` 672px, `3xl` 768px and up. Keywords (`full`, `auto`, `fit`, `screen` …),
fractions (`w-1/2`), units (`max-h-11lh`), `$` variables and brackets are not checked: a bracket is for one-off
geometry in its component (`calc`, `min`, `clamp`, `var`), never for a token value. A shortcut's own expansion is never
re-checked.

`unocss/blocklist` (`.oxlintrc.json`, error) reports a blocked class in a JSX `class` literal, and
`pnpm conciv-publish check-uno-blocklist` (CI repo checks) one in a const, a template or `cn(...)`. Storybook's config
passes `presetConciv({blocklist: false})`.

## Options

- `presetConciv({sheet: 'plugin'})`: utilities and Wind4's properties layer only, with no theme variables, no
  `@property` preflight and no icon preflight, so a plugin's sheet adds nothing the app's sheet owns.
  `pluginSheetConfig(packageUrl)` is a plugin's whole config, and `buildPluginSheet` (`./build-shadow-css`) writes its
  `src/.generated/css.ts`.
- `presetConciv({blocklist: false})`: no blocklist.

## Invariants

- `exports` (`package.json`): `.`, `./build-shadow-css`, `./theme`, `./panel`, `./media` and `./merge`, each `types` from
  `./src/<name>.ts` and `import` from `./dist/<name>.js`; private; peer `unocss`. `./panel` and `./media` have no
  dependencies and are safe in the browser bundle; `./merge` imports only types from tailwind-merge and nothing from
  unocss, so the kit's build inlines it.
- Every rule is made by `defineRule`; `presetConciv` adds no rule of its own and no sub-preset but Wind4 and
  typography.

## Verification

- `pnpm exec turbo run typecheck build test --filter=@internal/uno-preset` from the repo root.
