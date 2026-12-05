# @internal/uno-preset

## Overview

Private shared UnoCSS preset reused by other packages' `uno.config.ts` files, built with tsdown into `dist`. The lint's `unocss/order` rule reads the repo-root `uno.config.ts` (`.oxlintrc.json` `settings.unocss.configPath`), which loads this preset from its source, so the lint needs no build of it. Source: [src/README.md](./src/README.md).

## The law: no arbitrary values, no margins

The preset is the only source of spacing, type and colour. No class holds `[...]`, with or without a variant, and no
class sets a margin except the centring ones (`m-auto`, `mx-auto`, `my-auto`, `ms-auto`, `me-auto`, and the other
`m*-auto`). Spacing is padding and the parent's `gap`; layout is flex and grid.

- `blocklist` (`src/blocklist.ts`, exported from the preset) holds both rules. The repo-root `uno.config.ts` passes it
  to the lint's generator, so `unocss/blocklist` (`.oxlintrc.json`, error) reports a bracket or margin class in a JSX
  `class` literal. While the product is converted, an `overrides` entry in `.oxlintrc.json` turns the rule off for the
  files not yet converted; a file leaves it when it is converted, and the entry goes when it is empty. Stories, tests,
  `apps/site`, `apps/examples`, `apps/storybook` and this preset are outside the rule. The blocklist moves into `presetConciv`
  itself (so UnoCSS generates nothing for a blocked class) once no product file holds one: before that it would strip
  the styles of every file not yet converted.
- The rule sees only a literal `class="..."`. A class in a template literal, a constant or `cn(...)` is caught by
  `pnpm conciv-publish check-uno-blocklist` (CI repo checks): it runs the root generator over every tracked `.ts`/`.tsx`
  file, exempts the same files from `.oxlintrc.json` (one list), and fails on a blocked class with its `file:line`, or
  on an exempted file that no longer holds one.
- Shortcuts defined inside the preset may expand to bracket utilities (`trans-*`, `focus-ring`, `pad-safe`): UnoCSS
  checks the blocklist on the class written in the source, never on a shortcut's expansion.
- A value with no token is a design decision: map it to the nearest step and say so in the commit, or add a step here
  and say why. Never keep the bracket. Bare numeric and unit values are not brackets and stay allowed where they are a
  scale step (`gap-1.75`, `max-h-70vh`, `min-h-2lh`, `size-1em`, `duration-160`, `opacity-62`, `z-3`).

## Vocabulary

What to write instead of a bracket. presetWind4 already gives most of it; the preset adds the chat tokens.

| Instead of                                                                                                                                         | Write                                                                                             | From                                                                  |
| -------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `[font-family:var(--chat-mono)]`, `var(--chat-font)`, `var(--chat-font-display)`                                                                   | `font-chat-mono`, `font-chat`, `font-chat-display`                                                | `fonts.ts`                                                            |
| `[font-family:inherit]`, `[font:inherit]`                                                                                                          | `font-inherit`                                                                                    | wind4                                                                 |
| `text-[length:var(--chat-text-*)]`                                                                                                                 | `text-chat-micro` / `-xs` / `-sm` / `-md` / `-body` / `-lg`                                       | `type-scale.ts`                                                       |
| `text-[9.5px]`, `text-[0.59375rem]`                                                                                                                | `text-chat-micro` (9.5px)                                                                         | `type-scale.ts`                                                       |
| `text-[10.5px]`, `text-[0.65625rem]`                                                                                                               | `text-chat-2xs` (10.5px, new step)                                                                | `type-scale.ts`                                                       |
| `text-[11px]`, `text-[0.6875rem]`                                                                                                                  | `text-chat-xs`                                                                                    | `type-scale.ts`                                                       |
| `text-[12px]`, `text-[0.75rem]`                                                                                                                    | `text-chat-sm`                                                                                    | `type-scale.ts`                                                       |
| `text-[12.5px]`, `text-[0.78125rem]`                                                                                                               | `text-chat-base` (12.5px, new step)                                                               | `type-scale.ts`                                                       |
| `text-[13px]`, `text-[0.8125rem]`                                                                                                                  | `text-chat-md`                                                                                    | `type-scale.ts`                                                       |
| `text-[0.875rem]`                                                                                                                                  | `text-chat-body`                                                                                  | `type-scale.ts`                                                       |
| `text-[1.125rem]`                                                                                                                                  | `text-lg`                                                                                         | wind4                                                                 |
| `text-[1.375rem]`                                                                                                                                  | `text-chat-xl` (22px, new step)                                                                   | `type-scale.ts`                                                       |
| `leading-[1.45]`                                                                                                                                   | `leading-chat`                                                                                    | `type-scale.ts`                                                       |
| `leading-[var(--chat-trace-gutter)]`                                                                                                               | `leading-chat-gutter`                                                                             | `type-scale.ts`                                                       |
| `leading-[1.5]`, `[line-height:inherit]`                                                                                                           | `leading-normal`, `leading-inherit`                                                               | wind4                                                                 |
| `tracking-[0.12em..0.14em]`                                                                                                                        | `tracking-chat-caps` (0.13em)                                                                     | `type-scale.ts`                                                       |
| `tracking-[-0.01em..-0.015em]`                                                                                                                     | `tracking-chat-tight` (-0.012em)                                                                  | `type-scale.ts`                                                       |
| `[background:var(--chat-x)]`, `[color:var(--chat-x)]`, `[border-color:var(--chat-x)]`                                                              | `bg-chat-x`, `text-chat-x`, `border-chat-x`                                                       | `colors.ts` (now with `chat-bg`, `chat-backdrop`, `chat-perforation`) |
| `[background:color-mix(in_oklch,var(--chat-x)_10%,transparent)]`                                                                                   | `bg-chat-x/10` (mixes in srgb)                                                                    | wind4                                                                 |
| `[border:1px_solid_var(--chat-line)]`                                                                                                              | `border border-chat-line`                                                                         | wind4                                                                 |
| `[border:none]`, `[border:0]`                                                                                                                      | `border-none`, `border-0`                                                                         | wind4                                                                 |
| `[transition:none]`                                                                                                                                | `transition-none`                                                                                 | wind4                                                                 |
| `[outline:none]`                                                                                                                                   | `outline-none`                                                                                    | wind4                                                                 |
| `[outline:0.125rem_solid_var(--chat-accent)]`, `[outline:var(--chat-focus)]`                                                                       | `outline-focus` (+ `outline-offset-2` / `-outline-offset-2`)                                      | `shortcuts.ts`                                                        |
| `rounded-[var(--chat-radius-md)]`, `-lg`, `-pill`, `-chip`                                                                                         | `rounded-chat-md`, `rounded-chat-lg`, `rounded-chat-pill`, `rounded-chat-chip`                    | `radius.ts`                                                           |
| `[overflow-wrap:anywhere]`, `[word-break:break-all]`                                                                                               | `wrap-anywhere`, `break-all`                                                                      | wind4                                                                 |
| `[scrollbar-width:none]` + `[&::-webkit-scrollbar]:hidden`                                                                                         | `scrollbar-hidden`                                                                                | `shortcuts.ts`                                                        |
| `[text-wrap:pretty]`, `[font-variant-numeric:tabular-nums]`, `[text-transform:uppercase]`                                                          | `text-pretty`, `tabular-nums`, `uppercase`                                                        | wind4                                                                 |
| `content-['']`, `content-[""]`                                                                                                                     | `content-empty`                                                                                   | wind4                                                                 |
| `h-[1lh]`, `size-[1em]`, `max-w-[32ch]`, `max-h-[70vh]`, `max-w-[85%]`                                                                             | `h-1lh`, `size-1em`, `max-w-32ch`, `max-h-70vh`, `max-w-85%`                                      | wind4                                                                 |
| `gap-[6px]`, `px-[5px]`                                                                                                                            | `gap-1.5`, `px-1.25` (the spacing scale, 4px a step)                                              | wind4                                                                 |
| `z-[2]`, `z-[2147483647]`                                                                                                                          | `z-2`, `z-2147483647`                                                                             | wind4                                                                 |
| `duration-[160ms]`, `animate-delay-[200ms]`                                                                                                        | `duration-160`, `animate-delay-200`                                                               | wind4                                                                 |
| `[@media(hover:none)]:`                                                                                                                            | `touch:`                                                                                          | `variants.ts`                                                         |
| `[@media(hover:hover)]:`                                                                                                                           | `can-hover:`                                                                                      | `variants.ts`                                                         |
| `[@media(hover:hover)_and_(pointer:fine)]:`                                                                                                        | `pointer-fine:`                                                                                   | `variants.ts`                                                         |
| `[&_svg]:`                                                                                                                                         | `svg:` (any svg inside)                                                                           | `variants.ts`                                                         |
| `[&>*]:`                                                                                                                                           | `*:` (direct children)                                                                            | wind4                                                                 |
| `[&_mark]:`, `[&>li]:`, `[&_pre]:`, `[&_button]:`                                                                                                  | the class goes on the child                                                                       |                                                                       |
| `data-[state=open]:`, `group-data-[state=open]:`                                                                                                   | `data-open:`, `group-data-open:`                                                                  | `variants.ts` `dataStates`                                            |
| `data-[state=closed / checked / on / active / pending]:`                                                                                           | `data-closed:`, `data-checked:`, `data-on:`, `data-current:`, `data-pending:`                     | `variants.ts`                                                         |
| `data-[orientation=vertical / horizontal]:`                                                                                                        | `data-vertical:`, `data-horizontal:`                                                              | `variants.ts`                                                         |
| `data-[swipe-direction=up / down / left / right]:`                                                                                                 | `data-swipe-up:` ... `data-swipe-right:`                                                          | `variants.ts`                                                         |
| `data-[type=error / success]:`, `data-[floating=true]:`, `data-[autohide=true]:`, `data-[active=true]:`                                            | `data-type-error:`, `data-type-success:`, `data-floating:`, `data-autohide:`, `data-active-true:` | `variants.ts`                                                         |
| `data-[disabled]:`, `data-[readonly]:`, `data-[highlighted]:`, ... (a bare data attribute)                                                         | `data-disabled:`, `data-readonly:`, `data-highlighted:`, ...                                      | `variants.ts`                                                         |
| `aria-[invalid=true]:`, `has-[[aria-invalid=true]]:`, `[&[aria-disabled=true]]:`                                                                   | `aria-invalid:`, `has-aria-invalid:`, `aria-disabled:`                                            | `variants.ts`, wind4                                                  |
| `[&:not(:first-child)]:`                                                                                                                           | `not-first:`                                                                                      | wind4                                                                 |
| `motion-reduce:[transition:none]`                                                                                                                  | `motion-reduce:transition-none`                                                                   | wind4                                                                 |
| `[margin:0]` on `p`, `h*`, `ul`, `hr`                                                                                                              | nothing: the widget's and Storybook's reset already zeroes every margin                           | `@unocss/reset`                                                       |
| `[width:var(--width)]`, `[left:var(--left)]` (a component's own variable)                                                                          | `w-$width`, `left-$left`, `max-w-$available-width`, `gap-$optical-px`                             | wind4                                                                 |
| `[grid-area:1/1]`, `[border-block-end-width:2px]`, `flex-[0_0_0.4375rem]`                                                                          | `col-start-1 row-start-1`, `border-be-2`, `shrink-0 grow-0 basis-1.75`                            | wind4                                                                 |
| `max-w-[calc(100vw-2rem)]`, `h-[min(750px,90vh)]`, `[container-type:size]`                                                                         | `max-w-viewport-inset`, `h-panel-float`, `container-size`                                         | `shortcuts.ts`                                                        |
| `content-["·"]`, `[&[hidden]]:hidden`, `[font:inherit]`, `[&_[role=separator]]:hidden`                                                             | `content-middot`, `respect-hidden`, `inherit-font`, `hide-separators`                             | `shortcuts.ts`                                                        |
| Ark's `[--size:..] [--thickness:..]` progress circle                                                                                               | `progress-circle-sm` (0.75rem), `progress-circle-md` (1.375rem)                                   | `shortcuts.ts`                                                        |
| the `[&_mark]:` highlight set, the scroll-edge and bottom fade masks, the perforated edges                                                         | `highlight-marks`, `mask-scroll-fade-x`, `mask-fade-bottom`, `bg-perforation-x` / `-y`            | `shortcuts.ts`                                                        |
| `[box-shadow:inset_0_1px_0_var(--chat-line-soft)]`, `0_0_0_1px_var(--chat-accent)`, `inset_2px_0_0_var(--chat-accent)`                             | `shadow-chat-hairline-top`, `shadow-chat-ring-accent`, `shadow-chat-rule-left-accent`             | `shadow.ts`                                                           |
| Ark's tabs indicator `[--transition-duration:..]`, the toast stack's `[translate:var(--x)_var(--y)]`..., `[transform:translateY(8px)_scale(0.98)]` | `indicator-motion` / `indicator-motion-slow`, `toast-stacked`, `transform-pop-from`               | `motion.ts`                                                           |
| the FAB's reveal (pointer-fine hover, focus-visible, touch)                                                                                        | `fab-lift`, `fab-press`, `fab-lock-*`, `fab-unauthorized-*`                                       | `fab.ts`                                                              |

Code surfaces and sibling selectors (`code-surface.ts`, `variants.ts`):

- `[--shiki-background:transparent]`, `[--diffs-gap-block:0.5rem]`, `[--clamp-fade-from:var(--chat-x)]`: `shiki-paintless`,
  `diffs-gap-2` / `diffs-gap-block-2`, `clamp-fade-from-chat-x`.
- `[&>[data-code-header]~[data-code-viewport]]:`: `peer` on the first sibling, `peer-data-code-header:` on the later
  one (`code-header` and `code-corner` are in `dataStates`).
- `[transition:rotate_150ms_var(--chat-ease)]` (one property, one duration): `transition-transform duration-150 ease-chat`
  (`transition-colors`, `transition-opacity`).

## Invariants

- `exports['.']` (`package.json`): `types` from `./src/uno-preset.ts`, `import` from `./dist/uno-preset.js`; private; peer `unocss`.
- The `package.json` description still says presetMini; the code uses presetWind4 (`src/uno-preset.ts`).

## Side Effects

- `build` script (`tsdown`, `tsdown.config.ts`): writes `dist/uno-preset.js`, which plain `node` scripts and tsdown configs import (the
  source's `./x.js` specifiers do not resolve to `.ts` without a bundler)

## Verification

- Typecheck: `pnpm exec turbo run typecheck --filter=@internal/uno-preset` from the repo root (the package has no `test` script)
