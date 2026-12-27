# A translucent fill is a hole in the accessibility check, not a pass

Measured 2026-12-26 while building and then deleting the design panel's layers tree. Kept because it
applies to **every hover, highlight and selected state in this kit**, not to the thing it was found
on.

## In one paragraph

To show that a row is picked you either fill it with a colour or put a mark on it. Every fill this
kit has is one of two useless things: dark enough to see, and then the muted text sitting on it is
too faint to read; or light enough for the text, and then you cannot tell the row is picked at all.
**So a fill is out.** A small coloured dot works, and so does the accent — both are visible and
neither touches the text.

The second thing, which is the one that bites elsewhere: our fills are translucent, and the
accessibility checker silently gives up on translucent backgrounds instead of failing. A row can be
unreadable in every theme and the check will say nothing. **A quiet pass on a translucent fill means
unmeasured, not fine.**

The rest of this note is how that was measured.

## The blind spot

`bg-active` is `--chat-fill-strong`:

```
color-mix(in oklch, var(--chat-text) 11%/16%, transparent)
```

In the dark and terminal skins that computes to `oklch(0.909331 0.0121069 none / 0.16)` — a **`none`
hue**. axe-core's colour parser does not take `none`, so instead of a ratio it returns an
**incomplete** result, and `a11y: {test: 'error'}` does not fail on incomplete. In light conciv the
same mix lands a numeric hue and axe reports a number.

That is how a pairing under 4.5 in all four themes was caught in exactly one of them.

**Treat a silent pass on a translucent fill as "not measured", never as "fine".**

Two ways round it, both used to produce the table below:

- read `incomplete` as well as `violations` and `passes` from `axe.run`, and treat a missing
  `contrastRatio` as a hole rather than a pass
- composite the stack by hand and sample it; validated against axe, which gives 4.16 where axe says
  4.17

## What every fill in the closed set does under `color-faint`

Worst `color-contrast` inside a selected row, against the 4.5 bar for 11px text. _Italic_ numbers are
hand-composited because axe returned incomplete.

| fill              | light conciv  | dark conciv     | light terminal  | dark terminal   |
| ----------------- | ------------- | --------------- | --------------- | --------------- |
| `bg-active`       | **FAIL 4.17** | _4.49_          | _4.01_          | _4.40_          |
| `bg-hover`        | 4.61          | _indeterminate_ | _indeterminate_ | _indeterminate_ |
| `bg-raised`       | 5.67          | 6.19            | 5.57            | 5.81            |
| `bg-base`         | 5.67          | 5.75            | 5.57            | 5.81            |
| `bg-secondary`    | 5.98          | 6.19            | 5.97            | 6.11            |
| `bg-primary-soft` | **FAIL 4.31** | 5.71            | **FAIL 4.25**   | 5.11            |
| no fill           | 5.15          | 6.60            | 4.95            | 6.10            |

How much a filled row stands out from the row above it, as a contrast ratio — i.e. how much there is
to see:

| fill           | light conciv | dark conciv | light terminal | dark terminal |
| -------------- | ------------ | ----------- | -------------- | ------------- |
| `bg-active`    | 1.236        | 1.468       | 1.236          | 1.382         |
| `bg-hover`     | 1.114        | 1.116       | 1.115          | 1.087         |
| `bg-raised`    | 1.103        | 1.064       | 1.124          | 1.047         |
| `bg-base`      | 1.106        | 1.149       | 1.128          | 1.049         |
| `bg-secondary` | 1.167        | 1.067       | 1.209          | **1.003**     |

## The conclusion, which is a constraint on anything built next

**The three fills that clear 4.5 are the three that are barely there** — 1.05 to 1.21, and
`bg-secondary` is 1.003 in dark terminal, which is no difference at all. Nothing in the set comes near
the 3:1 WCAG asks of a non-text indicator of state (1.4.11); the closest is `bg-active` at 1.47, which
is the one that fails the text bar.

So: **a surface fill cannot mark a row that carries muted text.** Two things that can, both measured:

- **A small coloured mark.** The dots the deleted row drew read **3.39–7.74** against `bg-active` — a
  glyph clears 3 comfortably where a fill cannot, and is cheaper.
- **The accent**, which reads 4.18 light conciv, 6.66 dark conciv, 4.27 light terminal, 10.70 dark
  terminal against the row, and touches no text contrast at all. Its cost is that the kit's only
  accent-coloured row affordance today is the focus ring, so a marked row and a focused row would
  differ only in outline width unless one of them changes.

This matters for the panel being rebuilt (`docs/specs/design-panel.md`), which draws nothing by
default and marks exactly one node when a reader picks a finding. Whatever that mark is meets this
same closed set.
