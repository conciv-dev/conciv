# ADR-0003: the stated shape carries no default

Status: accepted (retroactive, 2026-12-23)

## Context

A page sends each width as a delta — only what changed — and the engine merges each into a whole
reading. The stated shape was derived from the whole shape with `partial()`.

## Decision

The whole shape carries no `.default()`. The one place a whole reading is built seeds what nothing
has stated yet. A delta silent about a field says nothing about it; it does not say the page states
none.

## Consequences

An absent field must be seeded explicitly at the single construction site. What it buys is that
adding a defaulted field to the whole shape can no longer silently destroy data on the wire.

## Evidence

Measured 2026-12-23: **`.partial()` does not suppress a `.default()`.** A delta row silent about
`textBoxes` parsed with the field present and null, and the merge over the interval before it
overwrote the glyph boxes that interval had stated. The live reading is rarely the first interval, so
the reading the pixel pass uses was the one most likely to arrive emptied.

It was destroyed on every live reading, deterministically, and **380 tests, the corpus and the whole
thesis stayed green** — because a round-trip case of exactly the right shape was blind: the corpus
states every elidable field at the value a default injects, and null over null is invisible.
