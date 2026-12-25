# ADR-0001: no object model or edge kind is removed for having no producer

Status: accepted (retroactive, 2026-12-23)

## Context

Five object models and eight edge kinds exist, and at any moment some have no code writing them. A
"produce it or delete it" brief was written once and withdrawn within minutes, because two of the
apparently-dead kinds carry facts nothing else can.

## Decision

A kind with no producer is a missing call, not a candidate for removal. Removing one requires an
argument about the fact it carries, not an observation that nothing writes it.

## Consequences

Static dead-code analysis will keep flagging them; that is accepted. The cost is a standing set of
findings nobody acts on. What it buys is that the design's shape survives contact with a tidy-up.

## Evidence

`fom-src` carries a design layer to a component **definition**, which the composition of `fom-com`
and `com-src` cannot reach. Measured 2026-12-23: those two do not compose at all — the `com` key on
one side is `specifier#exported` (`src/components/fom-com.ts:29`) and on the other is a rendered
instance key (`src/identity/trees.ts:72`), and no join exists between them. The spine walks
`fom-dom` → `com-dom` → `com-src` (`src/pairing/joins.ts:421`–`:447`). So a design layer whose
component the page never instantiated has no `com` node of either kind to hop through, and `fom-src`
is the only edge that can say which component it is.

`dom-cssom` carries the attribution of a painted pixel to the rule that painted it, which the
computed `appearance` column cannot, and is the prerequisite for the `painted-by` hint kind.
