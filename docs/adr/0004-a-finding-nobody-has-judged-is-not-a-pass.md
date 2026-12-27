# ADR-0004: `unaccounted` is zero, and stays zero

Status: accepted (retroactive, 2026-12-23)

## Context

The grade scores the tool's findings against a judgement a person wrote. A fix that makes the tool
see more will produce findings that judgement does not cover.

## Decision

The ratchet holds `unaccounted` at `z.literal(0)`. A finding nobody has judged is not scored as
correct. When a change surfaces findings no label covers, the route forward is a judgement that
covers them — not a wider ceiling, not a relabelling, not a bumped count.

## Consequences

Real improvements block on a person. Two did on the day this was written. What it buys is that the
grade cannot be made to look better by reporting things nobody has checked.

## Evidence

Measured 2026-12-23: fixing `readText` surfaced twenty findings, every one covered by a label the
judgement already calls real, taking `real` from 83 to 103 against a judged 85 — and two pairs then
exceeded the document's per-pair count, tripping _"a fix removes findings and never invents them"_.
Separately, widening the control-role lookup made `control` fire on a real page for the first time
and took `unaccounted` from 0 to 4. Both were held rather than landed.
