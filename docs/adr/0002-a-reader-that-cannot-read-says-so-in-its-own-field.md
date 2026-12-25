# ADR-0002: a reader that cannot read something says so in its own field

Status: accepted (retroactive, 2026-12-23)

## Context

A fact that was never read and a fact that was read and agreed are different claims. If they share a
shape, a reader cannot tell them apart, and the tool reports agreement it never established.

## Decision

A nullable field means unread. A reader that cannot read a fact says so in its own field and never
emits a default that reads like an observation. Where a door cannot carry a fact at all, that is
declared (`uncarried`) rather than silently absent.

## Consequences

More arms, more fields, and answers that are longer than they would otherwise be. What it buys is
that silence and agreement are different answers.

## Evidence

Measured 2026-12-23: `readText` discarded a node's typography whenever it could not read that node's
words, so a font size sitting in the same class list died with the content — six of 21 text nodes at 1440. Downstream, `color-scorer.ts:531` re-points the colour comparison from `color` to
`background-color` when `text` is null, so **twenty real departures were invisible** for as long as
the gate existed, each one covered by a label the judgement already called real.

`src/model/tree.ts:26` holds the arms of `how`: `bounded`, `refused`, `unreadable`, `unshaped`,
`unparsed`, `unasked`, `uncarried`.
