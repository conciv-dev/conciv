# Design tokens: one small color set, closed, checked, and shown in Storybook

## Why

The widget has about 90 color tokens, and it shows. Borders in dark mode can't be seen, greys don't line up, and every
component picks its own transparency. A real audit (2026-12-09, numbers below) found:

- **68 named color utilities** in `packages/uno-preset/src/colors.ts`, plus **15 one-off transparencies** in components
  (`accent/10`, `accent/42`, `accent/45`, `success/4`, `success/10`, `success/42`, `success/45`, `text/30`, `text/55`,
  `text/80`, `warn/7`, `warn/10`, `warn/42`, `danger/10`, `danger/35`), plus **7 default-palette leaks**
  (`fill-violet-500`, `fill-amber-400`, `text-white`, `bg-white`, `fill-white`, `bg-black/10`, `ring-white/10`).
- **22 text greys.** In light most of them are just `text-2` or `text-3` under another name. In dark each has its own
  hand-picked hex value. Three fail the 4.5:1 text minimum in dark: `microlabel` 3.21, `faint` 2.67, `hint` 2.55.
  `dim` is the same color as `text-3` in light.
- **16 backgrounds.** Most sit between 1.02 and 1.13:1 against the panel, so they look the same. `panel-sunk` is
  `panel` under another name.
- **9 border lines.** In dark: `line` 1.17, `line-soft` 1.12, `line-2` 1.35, `frame-line` 1.15. Nobody can see them
  or tell them apart.
- **Feature-named tokens:** `perm-*`, `frame-*`, `queue-bg`, `rail-bg`, `statusbar-bg`, `prompt`, `body-settled`,
  `action`, `summary`, `target`. None of the systems we compared (shadcn, HeroUI v3, Meta's Astryx, Ariakit, Tamagui)
  names a color after a feature.
- **Light and dark are built differently.** Light lines and fills are transparent black, but dark ones are solid hex
  values. A solid line drawn on a sunken surface looks different from the same line on the panel.
- **Green text fails in light:** `success` is 3.07:1.
- **Never used:** `read` and `panel-60`. About 25 others are used 3 times or fewer.

### The terminal skin is broken by the same mess

The skin system itself is sound. `packages/ui-kit-system/src/skin-contract.ts` defines the anchors a skin sets, and
`gen-tokens.ts` / `check-tokens.ts` generate and check `tokens.css`. But about 35 thread tokens in
`packages/ui-kit-chat/src/theme/tokens.css` hard-code **conciv's** dark hex values inside `light-dark()`, outside the
skin system. Under the terminal skin they still paint conciv's warm purple greys on terminal's green-black panel:

| Token             | Dark value under terminal | Against terminal panel `#0e1110` |
| ----------------- | ------------------------- | -------------------------------- |
| `chat-glyph`      | `#5f595d` (conciv)        | 2.78                             |
| `chat-microlabel` | `#6b666b` (conciv)        | 3.38, fails                      |
| `chat-faint`      | `#5f5a5f` (conciv)        | 2.81, fails                      |
| `chat-hint`       | `#5c575c` (conciv)        | 2.69, fails                      |
| `chat-separator`  | `#454145` (conciv)        | 1.89                             |
| `chat-frame-bg`   | `#121115` (conciv)        | 1.01                             |
| `chat-frame-line` | `#262227` (conciv)        | 1.21                             |
| `chat-target`     | `#ded8d4` (conciv)        | 13.45, but the wrong hue         |

The syntax and ANSI colors (`--shiki-*`) are conciv's only. A code block under terminal uses conciv's clay and brass.

## What we're building

1. **About 30 color tokens instead of about 90**, named by role, never by feature.
2. **Every derived token is computed from the active skin's anchors**, so conciv and terminal (and any later skin)
   come out right with no per-skin work.
3. **A closed set.** Nothing outside it resolves, the lint rule blocks the ways around it, and adding or renaming a
   token needs the maintainer's OK.
4. **A Storybook page** showing every token as a live swatch in conciv light/dark and terminal light/dark.
5. **axe checks contrast, never our own code.** Storybook's a11y addon (already installed, today set to `todo`) moves to
   `error`, so axe's color-contrast rule fails any story test, in all four themes.

## The conciv palette: brand crimson, tinted

Picked in the live theme lab on 2026-12-09. The approach comes from a tinted shadcn theme the maintainer shared, with our
brand crimson in place of its berry:

- **One hue drives the palette.** The accent is the brand crimson (`#D7263D`, OKLCH hue 21.1). Backgrounds, text greys
  and borders carry a faint tint of the same hue, so the accent reads as part of the palette, not pasted on top.
- **Error gets its own hue.** Today's error red sits at hue 27, only 6° from the brand crimson, which is why the crimson
  read as an error. Error moves to hue 47 (vermilion), the way the shared theme kept its accent and error 26° apart.
- **Warning moves toward yellow** (hue about 82, from 66) so it stays clear of the new vermilion error.
- **Status is never color alone:** icon and words carry it, color backs it up.

| Anchor                 | Light                    | Contrast on panel | Dark      | Contrast on panel |
| ---------------------- | ------------------------ | ----------------- | --------- | ----------------- |
| `chat-surface` (panel) | `#fcf6f6`                |                   | `#1c1515` |                   |
| `chat-text`            | `#2f1c1b`                | 15.08             | `#e9dede` | 13.68             |
| `chat-text-secondary`  | `#624847`                | 7.75              | `#beacab` | 8.29              |
| `chat-text-muted`      | `#745d5c`                | 5.68              | `#9e8e8d` | 5.75              |
| `chat-accent`          | `#d7263d`                | 4.64              | `#f66c6f` | 6.25              |
| `chat-danger`          | `#c03a00`                | 5.11              | `#f38042` | 6.83              |
| `chat-warn`            | about `#8f6500` (hue 82) | at least 4.5      | `#e4b750` | 9.58              |
| `chat-success`         | `#15803d`                | 4.69              | `#6fbf8b` | 8.14              |

These come from the lab's generator. In OKLCH, with the tint hue H = 21.1:

| Anchor         | Light          | Dark           |
| -------------- | -------------- | -------------- |
| panel          | L .978, C .006 | L .205, C .012 |
| text           | L .25, C .03   | L .91, C .012  |
| text-secondary | L .43, C .035  | L .76, C .02   |
| text-muted     | L .50, C .03   | L .66, C .02   |
| accent         | L .571, C .209 | L .70, C .17   |
| danger (H 47)  | L .54, C .19   | L .72, C .16   |

`canvas`, `raised` and `sunken` take the same hue at the same tint. Step 1 picks their exact values, and the token page
shows them. The skin files hold plain values, not the generator: a skin stays a list of colors.

The terminal skin keeps its own green palette and is not tinted crimson. It still gets the derived borders, fills and
syntax colors, and the same floors.

## Class names: antfu's vocabulary

Decided by the maintainer on 2026-12-09: code writes the class names of `@antfu/design`'s preset
(`unocss/shortcuts.ts`, the one devframe, Vite DevTools and Nuxt DevTools share). The CSS variables keep their
`--chat-*` names: they are the skin contract (a skin sets variables, nothing else), which antfu's preset has no concept of
because it has no skins. The preset maps each class name to its variable, so a class never names a variable and a skin
never names a class. Tasks 5–10 rename every call site straight to these names, through this map.

| Class                                          | Variable                                                       | antfu's value for it               |
| ---------------------------------------------- | -------------------------------------------------------------- | ---------------------------------- |
| `bg-base`                                      | `--chat-surface`                                               | `bg-white dark:bg-#111`            |
| `bg-secondary`                                 | `--chat-canvas`                                                | `bg-#f6f6f6 dark:bg-#101010`       |
| `bg-raised`                                    | `--chat-raised`                                                | `bg-white/65 dark:bg-black/60`     |
| `bg-sunken`                                    | `--chat-sunken`                                                | `bg-black/4 dark:bg-white/6`       |
| `bg-hover`                                     | `--chat-fill`                                                  | `bg-#99999915`                     |
| `bg-active`                                    | `--chat-fill-strong`                                           | `bg-#99999920`                     |
| `bg-backdrop`                                  | `--chat-backdrop`                                              | none (ours: the modal scrim)       |
| `color-base`                                   | `--chat-text`                                                  | `neutral-800 / 200`                |
| `color-muted`                                  | `--chat-text-secondary`                                        | `neutral-600 / 400`                |
| `color-faint`                                  | `--chat-text-muted`                                            | `neutral-500`                      |
| `border-base`                                  | `--chat-border`                                                | `#9992`                            |
| `border-strong`                                | `--chat-border-strong`                                         | none (ours: hovered fields, rails) |
| `border-control`                               | `--chat-border-control`                                        | none (ours: input edges, 3:1)      |
| `bg-primary`, `border-primary`, `ring-primary` | `--chat-accent`                                                | `primary-500`                      |
| `bg-primary-hover`                             | `--chat-accent-hover`                                          | `primary-600`                      |
| `bg-primary-soft`                              | `--chat-accent-soft`                                           | `primary-400/10` (`badge-color-*`) |
| `border-primary-edge`, `ring-primary-edge`     | `--chat-accent-edge`                                           | `primary-600/25` (`border-active`) |
| `color-primary`                                | `--chat-accent-text`                                           | `primary-700 / 300`                |
| `bg-error` … `color-error`                     | `--chat-danger`, `-hover`, `-soft`, `-edge`, `-focus`, `-text` | the `error` ramp                   |
| `bg-success` … `color-success`                 | `--chat-success`, …                                            | the `success` ramp                 |
| `bg-warning` … `color-warning`                 | `--chat-warn`, …                                               | the `warning` ramp                 |
| `color-inverted`                               | `--chat-on-color`                                              | `text-white` (Nuxt UI: `inverted`) |
| `shadow-sm`, `shadow-lg`                       | `--chat-shadow-sm`, `--chat-shadow-lg`                         | none                               |

- **Status colors take antfu's names:** `primary`, `error`, `success`, `warning`. A status class written as text
  (`color-error`) resolves to the text step, never the anchor, so small text in a status color passes by construction;
  `bg-`, `border-` and `ring-` resolve to the anchor.
- **One name per variable.** antfu also has `color-active` and `border-active`; here they would be second names for
  `color-primary` and `border-primary-edge`, so they are not added.
- **Not taken:** his `op-fade` / `op-mute` (they fade text below 4.5:1), his color ramps (a skin needs variables), his
  `bg-glass` and `bg-tooltip` (ours is `bg-raised`), and his `btn-*` / `badge-*` shortcuts (ours are the `Button` and
  `Chip` components).
- **A fill in a text level** (a status dot, a scroll or switch thumb, a grabber) is `bg-current` with the `color-*`
  class: `bg-current color-faint`. The set has no `bg-` class for a text level, and currentColor keeps it one name per
  variable. It is for an element with no text of its own.
- **A status surface has no edge** (a status chip, a callout, a notice, a toast, an error row), as antfu's badges have
  none: the `-soft` fill and the status text carry the status. A field chip's value is in the status text color, its
  key stays `color-faint`, since the fill alone is 1.2:1. Decided by the maintainer on 2026-12-10, replacing the
  full status edge picked earlier that day.
- **Active and selected edges are the `-edge` step** (`border-primary-edge`, `ring-primary-edge`), a softer primary
  in the place of antfu's `border-active`: the active tab's underline, a selected card or swatch, an open select, the
  launcher's magnetic ring. The step is 75%, the lowest that clears 3:1 on the surface in both themes (light 3.37, dark
  4.03); antfu's 25% measured 1.47, fainter than `border-base`, and the active tab's underline could not be seen.
  Decided by the maintainer on 2026-12-10.
- **Focus is the `-focus` step, antfu's focus ring** (`ring-primary-500/40`): primary at 40%, the outline of
  `outline-focus`. A focused field keeps its border and shows focus by that outline alone, as antfu's inputs do; a
  field whose only focus mark was its border takes the outline instead. Decided by the maintainer on 2026-12-10 after
  seeing it in the app beside neutral rings and the 75% step, which read as an error around a field; 40% measures about
  2:1 on the surface, below the 3:1 a focus indicator wants, and the maintainer accepted that.
- **A filled control keeps the solid color** (a checked checkbox or switch, a radio mark, a solid button), as antfu's
  `btn-primary` does, and so does a field in error.
- **Enforced:** after Tasks 5–10 the blocklist refuses every `*-chat-*` color class (`bg-chat-surface`,
  `text-chat-text-muted`) and the CSS variable shorthand (`bg-$chat-surface`), so neither the old names nor a way
  around the new ones can come back.

## The token set

Names keep the `chat-` prefix and the `light-dark()` pairs; Astryx uses `light-dark()` the same way.

**Anchor** means each skin sets the value, in `skin-conciv.ts` / `skin-terminal.ts`. **Derived** means it is computed
in `derived-tokens.ts` from anchors, the same in every skin.

### Backgrounds (7)

| Token              | Kind    | What it is for                                                                                     |
| ------------------ | ------- | -------------------------------------------------------------------------------------------------- |
| `chat-canvas`      | anchor  | What the thread and its content sit on. Today `chat-bg`: white in conciv light, the panel in dark. |
| `chat-surface`     | anchor  | Panel chrome: header, rail, status bar, settings. Today `chat-panel`.                              |
| `chat-raised`      | anchor  | Floating layers: menus, popovers, dialogs, tooltips. Translucent. Today `chat-glass`.              |
| `chat-sunken`      | anchor  | Inset areas: code, tables, read-only fields, the queue.                                            |
| `chat-fill`        | derived | Hover on a row or button: `color-mix(in oklch, var(--chat-text) 6%, transparent)`.                 |
| `chat-fill-strong` | derived | Pressed, selected, active: `color-mix(in oklch, var(--chat-text) 11%, transparent)`.               |
| `chat-backdrop`    | anchor  | Modal scrim.                                                                                       |

### Text (3)

| Token                 | Kind   | What it is for                                                   | Floor |
| --------------------- | ------ | ---------------------------------------------------------------- | ----- |
| `chat-text`           | anchor | Body text.                                                       | 7:1   |
| `chat-text-secondary` | anchor | Labels, secondary prose, verbs, frame text. Today `chat-text-2`. | 4.5:1 |
| `chat-text-muted`     | anchor | Metadata, timestamps, microlabels, hints. Today `chat-text-3`.   | 4.5:1 |

Headings and emphasis use weight, not a brighter color: `chat-text-hi` is gone (shadcn has two text colors).
Disabled is not a color: it is one opacity token (`opacity-disabled`, 0.5), the way HeroUI does it.

### Borders (3)

Derived from text over transparent, so they behave the same on `surface`, `sunken` and `canvas`, in every skin.

| Token                 | Kind    | What it is for                                                                                       | Floor (against surface and sunken) |
| --------------------- | ------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------- |
| `chat-border`         | derived | Every default edge and divider: cards, tables, code blocks, separators, rails.                       | 1.6:1                              |
| `chat-border-strong`  | derived | Emphasized edges: outer card edge where it needs it, hovered fields, rail glyphs, perforation.       | 2.3:1                              |
| `chat-border-control` | derived | The edge of an input, checkbox, radio, switch track: anything you must find to use it (WCAG 1.4.11). | 3:1                                |

The mix percentages are tuned until the floors hold in all four skin × scheme combinations. axe, run on every story in
all four themes, proves the text floors hold.

### Status (4 colors + 4 text steps + 4 hover + 4 soft + 4 edge + 4 focus + 1 = 25)

For each of `accent`, `danger`, `success`, `warn`:

| Form                 | Kind      | What it is for                                                                                                                                                                                                           | Floor                                        |
| -------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------- |
| `chat-<color>`       | anchor    | The brand value. Solid fills, icons, a filled control and the border of a field in error. Never small text.                                                                                                              | 3:1 on surface; `chat-on-color` on it 4.5:1  |
| `chat-<color>-text`  | generated | Any text in that color: links, code keywords and strings, badge text on `-soft`, status labels.                                                                                                                          | 4.5:1 on surface, sunken and its own `-soft` |
| `chat-<color>-hover` | derived   | A solid fill on hover: `light-dark(color-mix(in oklch, var(--chat-<color>), black 30%), color-mix(in oklch, var(--chat-<color>), white 30%))`. Darker in light, lighter in dark, so `chat-on-color` only gains contrast. | `chat-on-color` on it 4.5:1                  |
| `chat-<color>-soft`  | derived   | Tinted background: `color-mix(in oklch, var(--chat-<color>) 12%, transparent)`.                                                                                                                                          | none                                         |
| `chat-<color>-edge`  | derived   | An active or selected edge: `color-mix(in oklch, var(--chat-<color>) 75%, transparent)`.                                                                                                                                 | 3:1 on surface                               |
| `chat-<color>-focus` | derived   | The focus outline: `color-mix(in oklch, var(--chat-<color>) 40%, transparent)` (antfu's `ring-primary-500/40`).                                                                                                          | none (about 2:1, accepted)                   |

Plus one:

| Token           | Kind   | What it is for                                                                                                                                                           | Floor                   |
| --------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------- |
| `chat-on-color` | anchor | Text and icons on any solid status fill. One token works because the four colors share one lightness (the tinted palette): white-ish in light, the dark surface in dark. | 4.5:1 on all four fills |

Cut, and what replaces them:

- **No `-line` borders.** A tinted chip or callout has no edge and gets `-soft` behind it; an active or selected edge
  uses `-edge`, and an error field the solid `chat-<color>`.
- **The text step replaces `accent-strong`.** The skin sets only the brand value. `gen:tokens` makes each
  `chat-<color>-text` from it with colorjs.io (the approach of `@antfu/design`'s `generateColorRamp`, used by devframe,
  Vite DevTools and Nuxt DevTools): light keeps the anchor's OKLCH hue and chroma and sets lightness to
  `min(L, 0.48)`, mapped into sRGB and written as hex; dark is the dark anchor unchanged. A skin never writes a text
  step by hand. Decided by the maintainer on 2026-12-09, after the axe gate showed the brand crimson `#d7263d` at
  4.18:1 on a code box and 3.86:1 on its own tint.
- **Solid hover is its own derived step, not the text step.** Picked by the maintainer on 2026-12-09 from live buttons:
  shadcn fades the fill to 90% and Nuxt UI to 75% (`hover:bg-primary/75`), and only Nuxt's strength reads as a hover in
  all four themes, but a fade toward the background drops the label under 4.5:1 (3.2 to 4.1). `-hover` keeps Nuxt's
  visible distance and moves the safe way (30% toward black in light, toward white in dark): label contrast 8.9 to
  10.5. The text step stays text-only.
- **No `focus` token.** The ring is `chat-accent`.
- **No `selection` token.** Text selection is `chat-accent-soft`.

Conciv light `success` (`#16a34a`, 3.07) changes to a darker green that passes.

### Elevation (2)

`chat-shadow-sm`, `chat-shadow-lg`: anchors, unchanged.

### Syntax

Code-block and terminal colors stop being conciv-only. They are derived from the skin's anchors plus two new syntax
anchors, so a terminal code block follows the terminal palette.

| Role                                    | Comes from                       |
| --------------------------------------- | -------------------------------- |
| foreground, parameter                   | `chat-text`                      |
| keyword                                 | `chat-accent`                    |
| string, inserted, ANSI green            | `chat-success`                   |
| deleted, ANSI red                       | `chat-danger`                    |
| changed, ANSI yellow                    | `chat-warn`                      |
| comment, punctuation, ANSI bright black | `chat-text-muted`                |
| function                                | anchor `chat-syntax-function`    |
| constant, link, ANSI blue and cyan      | anchor `chat-syntax-constant`    |
| ANSI white / bright white               | `chat-text`                      |
| ANSI magenta                            | `chat-accent`                    |
| background                              | `chat-sunken` over `chat-canvas` |

The `--shiki-*` and `--diffs-*` variables stay, since pierre and diffs read them, but each is defined from the table
above, never from a hex value.

A diff marks changed words, not changed lines: the line backgrounds are transparent, and the changed words take
`chat-success-soft` and `chat-danger-soft`. The gutter bar still marks the line.

**Total:** 7 + 3 + 3 + 25 + 2 + 2 syntax anchors = **42 named colors**, of which 17 are anchors a skin sets, 4 are generated from them and 21 are derived (shadcn: 31).

## Old to new

Everything not listed in this table is deleted.

| Old                                                                                                                                     | New                                                                                               |
| --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `chat-bg`                                                                                                                               | `chat-canvas`                                                                                     |
| `chat-panel`, `chat-panel-sunk`, `chat-rail-bg`, `chat-statusbar-bg`, `chat-panel-60`                                                   | `chat-surface`                                                                                    |
| `chat-ground` (2 uses)                                                                                                                  | `chat-canvas` (check both uses on screen)                                                         |
| `chat-glass`                                                                                                                            | `chat-raised`                                                                                     |
| `chat-sunken`, `chat-frame-bg`, `chat-queue-bg`                                                                                         | `chat-sunken`                                                                                     |
| `chat-fill-soft`, `chat-fill`                                                                                                           | `chat-fill`                                                                                       |
| `chat-fill-strong`                                                                                                                      | `chat-fill-strong`                                                                                |
| `chat-text`, `chat-text-hi` (headings take weight), `chat-prompt`, `chat-target`, `chat-body-settled`, `chat-summary`, `chat-perm-path` | `chat-text`                                                                                       |
| `chat-text-2`, `chat-action`, `chat-affordance`, `chat-frame-text`, `chat-mono-lift`                                                    | `chat-text-secondary`                                                                             |
| `chat-text-3`, `chat-dim`, `chat-microlabel`, `chat-faint`, `chat-hint`                                                                 | `chat-text-muted`                                                                                 |
| `chat-glyph`, `chat-separator`, `chat-perforation`                                                                                      | `chat-border-strong`                                                                              |
| `chat-code` (inline code)                                                                                                               | `chat-text` in mono                                                                               |
| `chat-code-path`                                                                                                                        | `chat-accent`                                                                                     |
| `chat-line-soft`, `chat-line`, `chat-frame-line`                                                                                        | `chat-border`                                                                                     |
| `chat-line-2`                                                                                                                           | `chat-border-strong`                                                                              |
| inputs, checkboxes, switches on `line` / `line-2`                                                                                       | `chat-border-control`                                                                             |
| `chat-accent-hi`, `chat-accent-link`                                                                                                    | `chat-accent`                                                                                     |
| `chat-accent-08`, `chat-accent-20`, `accent/10`                                                                                         | `chat-accent-soft`                                                                                |
| `chat-accent-line`, `accent/42`, `accent/45`, `accent/50`                                                                               | `chat-border`, or `chat-accent` where the edge marks selection                                    |
| `chat-danger-10`, `chat-danger-14`, `danger/10`                                                                                         | `chat-danger-soft`                                                                                |
| `chat-danger-line`, `chat-frame-line-error`, `danger/35`                                                                                | `chat-danger` on an error field, `chat-border` on a tinted card                                   |
| `chat-frame-text-error`                                                                                                                 | `chat-danger`                                                                                     |
| `chat-success-18`, `success/4`, `success/10`                                                                                            | `chat-success-soft`                                                                               |
| `success/42`, `success/45`                                                                                                              | `chat-border`                                                                                     |
| `chat-warn-20`, `chat-perm-bg`, `chat-perm-chip-bg`, `warn/7`, `warn/10`                                                                | `chat-warn-soft`                                                                                  |
| `chat-perm-line`, `warn/42`                                                                                                             | `chat-border`                                                                                     |
| `chat-perm-label`                                                                                                                       | `chat-warn`                                                                                       |
| `chat-status-running` / `-waiting` / `-failed` / `-done`                                                                                | `chat-accent` / `chat-warn` / `chat-danger` / `chat-success`                                      |
| `chat-on-accent`, `chat-on-status`                                                                                                      | `chat-on-color`                                                                                   |
| `chat-selection-bg`                                                                                                                     | `chat-accent-soft`                                                                                |
| `chat-dim` as the shimmer base                                                                                                          | `chat-text-muted`                                                                                 |
| `text/30`, `text/55`, `text/80`                                                                                                         | the nearest text level or `chat-border-strong`, per use                                           |
| `chat-read` (0 uses)                                                                                                                    | deleted                                                                                           |
| `fill-violet-500`, `fill-amber-400`, `text-white`, `bg-white`, `fill-white`, `bg-black/10`, `ring-white/10`                             | the matching token per use, or the site moves to the allowlist below if it draws on the host page |

`chat-agent` (the teal agent identity, 3 uses: the Agent icon in the trigger menu) is deleted. That icon uses
`chat-text-muted`. shadcn's AI Elements has no identity color either.

Pre-release rule: no aliases and no shims. Old names are gone when the work ends, and every call site is moved.

## The set is closed

### Rule (written into `AGENTS.md` and `packages/ui-kit-system/src/README.md`)

> The color token set is closed. Use only the tokens in the token table. Do not add, rename, split or remove a token,
> or define a local color (`--my-color`, `color-mix()` of your own, a hex value, a `/NN` transparency) without the
> maintainer's explicit OK in the conversation. If no token fits, stop and ask; never invent one.

The plugin author contract (`docs/plugin-tokens.md`, generated) loses its "derive a bespoke color locally" example and
says the same thing.

### What enforces it

1. **Only token colors exist.** The preset replaces the theme's colors instead of extending them, so `text-red-500`,
   `bg-white` and `bg-black/10` generate no CSS. A uno-preset test proves it.
2. **No one-off transparency.** The preset's blocklist bans `/NN` on any color utility (`bg-chat-accent/10`), with a
   message pointing at the `-soft` tokens.
3. **No color literals in code.** A new rule, `conciv/no-color-literal` in `packages/oxlint-plugin`, flags hex, `rgb()`,
   `hsl()`, `oklch()` and `color-mix()` literals in product source. It is allowed only in:
   - the token sources: skins, `derived-tokens.ts`, generated `tokens.css`;
   - code that draws on the host page outside the widget, each listed by file with its reason. Today that is the page
     plugin's cursor, toast, simulator and screenshot; the whiteboard canvas; the mascot effects; the design plugin's
     color tools; the brand and logo assets.
4. **No unknown `--chat-*` names.** The same rule flags any `var(--chat-…)` or `--chat-…:` whose name the generated
   `tokens.css` does not declare. That catches both a removed token and a made-up one.
5. **No hand-written token list.** The skin contract and `derived-tokens.ts` define every token and generate
   `tokens.css`; the preset maps class names onto them. Nothing else lists tokens: no manifest, no array of names or
   descriptions in a story or a script. Anything that needs the names reads them from those sources. The skins,
   contract, derived tokens, `colors.ts`, `blocklist.ts` and ui-kit-chat's `theme/tokens.css` are added to
   `.github/CODEOWNERS` under @omridevk. A new token can't merge without the maintainer.
6. **The preset is no longer exempt.** `.oxlintrc.json` drops `packages/uno-preset/**` from the `unocss/blocklist: off`
   override. The preset's own shortcuts must use tokens too: no raw `rgba()` shadows, no raw ms values. Today it has 168
   `[...]` values. Stories and tests stay exempt from the `[...]` rule (demo frame sizes), but not from rules 1–4.

## Storybook: the token docs page

One page, built the way Panda's "Default Theme" page is built (read in their repo:
`website/content/docs/theming/theme.mdx`, `website/src/components/token-docs/`). It is made after Task 4d, when the
preset speaks antfu's names, because the page shows the names you write.

- **Generated, never typed.** Panda's `query.ts` imports the preset and reads its tokens. Ours reads the uno preset's
  theme (`@internal/uno-preset/theme`, the same object `presetConciv` uses, safe to load in a browser) for the classes
  and values, and the skin contract and
  derived tokens for what each one is for. No list of names, values or descriptions lives in the page.
- **Shape:** one section per kind (colors, radius, shadows, fonts, font sizes, easing, durations): a heading, one
  sentence, then the generated block. Each kind takes the layout that shows it best, as Panda's blocks do (a swatch grid
  for colors, a card grid for radii and keyframes, a big sample for shadows and fonts, rows for sizes):
  - Surfaces, text and borders: a grid of cards. A card is a large sample (a filled box for `bg-*`, "Aa" for `color-*`,
    a bordered box for `border-*`), then the class, the live value and what it is for, with a copy button.
  - Status colors: a matrix, one row per status, one column per variant the theme gives (`DEFAULT`, `hover`, `soft`, `edge`, `focus`)
    plus the text shortcut. Rows and columns are read from the theme, never listed.
  - Radius and shadows: a grid of cards, each a box with that radius or shadow, the class and the value.
  - Fonts: one card per font, "Ag" large in it, the class and the font stack.
  - Font sizes, easing and durations: rows. A size row shows "Ag" at that size; an easing or duration row slides its
    square across on hover with that curve or length.
    Every sample shows the live value in the toolbar theme, and every card or row copies its class.
- **One story page, not an MDX page.** Storybook's docs page keeps its own light chrome whatever the toolbar theme
  (antfu fixes that with extra CSS, which this repo does not allow), and it wraps each block in a "Show code" frame.
  A story takes the toolbar theme, is checked by axe in all four themes, and is built from our components. It
  uses the full width, not the 560px story frame. No demos, sliders or invented examples.
- **No contrast code of our own.** axe, through the a11y addon in `error` mode, checks every story's text contrast in
  all four themes. axe has no rule for non-text contrast (WCAG 1.4.11), so border mixes are reviewed by the maintainer.

## Order of work

All on one branch, one commit per step. Nothing merges until the last step.

1. **New tokens.** Rewrite the skin anchors and derived tokens to the new set. Add the syntax anchors to both skins.
   Fix conciv light `success`. Regenerate `tokens.css` and the docs. Old names stay
   only until step 3 ends.
2. **The a11y addon in `error` mode,** with axe green in all four themes, before any call site moves. Then the preset
   learns antfu's names, and the generated token docs page is built on them.
3. **Move every call site,** one package per commit: uno-preset shortcuts, ui-kit-system, ui-kit-chat (thread tokens
   and the `theme/tokens.css` hex block go), frontend-defaults, app, each plugin. Each commit has before/after
   screenshots of that package's stories in all four combinations.
4. **Delete the old names. Turn on rules 1–6.** Lint, typecheck, test and `gen:check` must all pass.
5. **The page session card** (branch `feat/page-card-browser-frame`) resumes on the new tokens.

Each step is checked by me against the diff and the screenshots before the next starts.

## Not in this spec (next one)

The same audit found the same mess outside color. It gets its own spec after this one lands:

- **Spacing:** 21 steps in use (0.5 through 14, including 0.75, 1.25, 1.75, 2.25, 6.5, 7.5).
- **Timings:** 11 raw `duration-*` values in components (80–300ms), and 18 distinct ms values in preset shortcuts,
  next to the three timing tokens.
- **Opacity:** 13 values (32, 45, 55, 62, 65 …).
- **Radius:** `radius-sm`, `radius-md` and `radius-surface-sm` are all 4px in conciv. Default `rounded`, `rounded-xs`,
  `rounded-sm` and `rounded-lg` also leak in.
- **Type:** about 27 uses of the default `text-xs` / `text-sm` / `text-base` next to the chat type scale.

## Coverage: every package, checked three ways

Audited on `origin/main` at `2ab678f757` (2026-12-09), 2,778 source files, three independent ways:

1. **Source scan** of every class string and `var(--chat-*)` in `.ts`, `.tsx`, `.css`, `.mdx`, `.html`.
2. **Generated CSS:** UnoCSS run with our preset over each package's product sources, collecting what really comes out.
3. **Literal scan** for hex, `rgb()`, `hsl()`, `oklch()`, `color-mix()` and named colors in code.

The source scan and the generated CSS agree on every token.

**Packages whose styles use tokens (17):** frontend-app-api, frontend-defaults, plugins/insights, plugins/ios,
plugins/page, plugins/recorder, plugins/tanstack, plugins/terminal, plugins/test-runner, plugins/try-it,
plugins/whiteboard, ui-kit-chat, ui-kit-chat-tools, ui-kit-system, ui-kit-tap, ui-kit-terminal, uno-preset.

**CSS files that read tokens directly (3):** `frontend-defaults/src/styles.css`, `plugins/recorder/src/assets/player-theme.css`
(uses `accent-08`, `accent-20`, `accent-line`, `line-soft`, `panel-sunk`, `text-hi`), `apps/storybook/src/storybook/storybook.css`.

**Color written in TypeScript:**

| Where                                                                                  | What                                                              | Plan                                                  |
| -------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ----------------------------------------------------- |
| `ui-kit-chat/src/theme/code-theme-tokens.ts`                                           | 18 conciv-only code and ANSI colors, the defaults for `--shiki-*` | derived from the skin (Syntax table)                  |
| `ui-kit-chat/src/styled/classes.ts`, `corner-remove-button.tsx`                        | `text-white`, `fill-white`                                        | `chat-on-color`                                       |
| `ui-kit-system/src/drawer.tsx`                                                         | `bg-black`                                                        | `chat-backdrop`                                       |
| `frontend-defaults/src/shell/panel/bend.ts`                                            | `rgb(${shade},0,128)`                                             | check: debug drawing or real UI; token or allowlist   |
| `frontend-defaults/src/composer/clawd/clawd.tsx`                                       | 3 fixed art colors                                                | allowlist (illustration)                              |
| `frontend-plugin-api/src/host-apis.ts`                                                 | `#000` / `#fff` in a doc example                                  | rewrite the example with tokens                       |
| `uno-preset/src/controls.ts`                                                           | raw `rgba()` tooltip shadow, `danger 14%` ring                    | `chat-shadow-*`, `chat-danger-soft`                   |
| `uno-preset/src/loader.ts`                                                             | `currentColor` mixes                                              | allowed: derived from the current color, no new color |
| page plugin `cursor.tsx`, `toast.ts`, `simulator.ts`, `screenshot.ts`, `grab-card.tsx` | draws on the host page                                            | allowlist                                             |
| whiteboard (`draft-svg`, `stores`, `svg-convert`, `preview`, `island`, cursors)        | Excalidraw canvas colors                                          | allowlist                                             |
| `mascot` effects                                                                       | the mascot's own art                                              | allowlist                                             |
| design plugin color machines                                                           | reads and computes page colors                                    | allowlist                                             |
| `tanstack-logo.ts`, `brand`, `brand-react`                                             | logos                                                             | allowlist                                             |

**One-off transparencies in product code (11 files):** `frontend-app-api/settings-layout.tsx` (`danger/35`),
`frontend-defaults/settings-ui.tsx` (`warn/10`, `warn/42`), `frontend-defaults/shortcuts-list.tsx` (`warn/7`),
`plugins/page/session-card.tsx` (`accent/50`), `ui-kit-chat/chip.tsx` (7), `ui-kit-chat/tool-fallback.tsx` (`success/4`,
`success/45`), `ui-kit-system/input-frame.ts` and `text-field.tsx` (`text/30`), `ui-kit-system/scroll-area.tsx`
(`text/55`, `text/80`). Each maps to a `-soft`, border or text token.

**Never used:** `action`, `mono-lift`, `panel-60`, `perm-path`, `read`, `selection-bg`. **Used once:** `agent`,
`body-settled`, `frame-line-error`, `frame-text-error`, `glass`, `ground`, `perforation`, `perm-chip-bg`, `prompt`,
`status-failed`, `status-running`, `statusbar-bg`, `summary`. This confirms the old-to-new table: none of them needs to
survive.

**Out of scope:** `apps/site` (the React marketing site, its own Tailwind theme), `apps/examples` and `e2e/` host apps
(they stand in for a user's page). The rule and lint apply to the widget's packages only.

The audit scripts and raw output are in the raw data folder below (`audit.py`, `audit.json`, `generated.json`,
`matched.json`).

## No preset tokens at all

The preset sits on `presetWind4` and extends its theme, so every Tailwind default is usable next to ours. The rule is
the same for every kind of value: only our tokens exist. The generated CSS of all product code uses these defaults today:

| Kind                  | Distinct values in use | Examples                                                                                                                                                      |
| --------------------- | ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Default colors        | 3                      | `bg-black`, `fill-white`, `text-white`                                                                                                                        |
| Font size             | 3                      | `text-xs`, `text-sm`, `text-base` (next to the chat type scale)                                                                                               |
| Font weight           | 4                      | `font-normal`, `font-medium`, `font-semibold`, `font-bold`                                                                                                    |
| Line height           | 9 defaults             | `leading-4`, `leading-5`, `leading-3.5`, `leading-4.5`, `leading-none`, `leading-snug`, `leading-tight`, `leading-normal`, `leading-relaxed`, `leading-loose` |
| Letter spacing        | 6 defaults             | `tracking-tighter` … `tracking-widest`                                                                                                                        |
| Radius                | 17                     | `rounded`, `rounded-xs` … `rounded-lg`, `rounded-full`, corner variants                                                                                       |
| Shadow                | 3                      | `shadow`, `drop-shadow`, `shadow-none`                                                                                                                        |
| Duration              | 9                      | 1, 80, 110, 120, 140, 150, 160, 200, 300 ms                                                                                                                   |
| Easing                | 1                      | `ease-out`                                                                                                                                                    |
| Opacity               | 13                     | 0, 32, 40, 45, 50, 55, 60, 62, 65, 70, 80, 90, 100                                                                                                            |
| z-index               | 8                      | 0, 1, 2, 3, 10, 50, 2147483646, 2147483647                                                                                                                    |
| Spacing steps         | 125 utilities          | `p-1` … `p-8`, `gap-*`, `inset-*` and so on                                                                                                                   |
| Size steps            | 128 utilities          | `w-0` … `w-90`, `h-*`, `size-*`, `max-w-*`                                                                                                                    |
| Border and ring width | 13                     | `border-2`, `ring-1` … `ring-3`, `outline-2`                                                                                                                  |

**This spec (color):** the theme's colors are replaced, not extended, and rule 1 above proves it.

**The next spec (everything else):** the rest of the theme is replaced the same way, one kind at a time, each with a
short allowed list: one type scale, two or three weights, the chat line heights and tracking, a radius set cut from 8 to
about 4, the two shadows, three durations, the chat easings, a few opacities (`0`, `disabled`, `100`), named z-layers,
and spacing and size steps from the density scale. When it lands, the preset no longer exposes a single Tailwind
default.

## How other systems compare

| System             | Color                               | Radius | Spacing                | Type       | Shadow      | Motion     | Other | Total              |
| ------------------ | ----------------------------------- | ------ | ---------------------- | ---------- | ----------- | ---------- | ----- | ------------------ |
| shadcn             | 31                                  | 8      | Tailwind's             | Tailwind's | Tailwind's  | Tailwind's | 0     | 39                 |
| HeroUI v3          | 74                                  | 10     | 1                      | Tailwind's | 3           | 27         | 8     | 123                |
| Astryx (Meta)      | 99                                  | 7      | 15                     | 61         | 8           | 14         | 8     | 212                |
| Tamagui v6         | Tailwind's palette + 11 theme steps | ≥9     | Tailwind's             | ≥26        | 7 per theme | 0          | 0     | no total published |
| Ariakit            | 0 (ships none)                      | 0      | Tailwind's in examples | 0          | 0           | 0          | 0     | 0                  |
| Us today           | 64                                  | 8      | 12                     | 10         | 4           | 7          | 0     | 105                |
| Us after this spec | 34                                  | 8      | 12                     | 10         | 4           | 7          | 0     | 75                 |

Code-highlighting variables are left out of every row. shadcn's AI Elements adds no colors of its own and shows status
with text, icons, opacity and shimmer, with red only for errors. We keep green and amber, which every system but shadcn
has, under the rule above: status is never color alone.

## Decided

- Accent: brand crimson, tinted palette, error at hue 47 (above).
- Green and amber stay, used sparingly.
- `chat-agent` is deleted.

## Still open

1. **Thread background vs panel:** keep `chat-canvas` (the thread) separate from `chat-surface` (the panel chrome)?
   Recommended: keep. One token would turn the light thread from white to the panel tint.
2. **Inline code color:** plain `chat-text` in mono, or accent? Decide on the token page. It is one value.

## Raw data

The audit's raw data is in
`/private/tmp/claude-501/-Users-omri-Public-web-aidx/e6727563-17c0-48f9-b1ec-fc4e25500f9a/scratchpad/tokens-audit/`.
`contrast.txt` is conciv; for terminal, run `contrast-terminal.mjs`. `color-usage.txt` has how often each token is
used.
