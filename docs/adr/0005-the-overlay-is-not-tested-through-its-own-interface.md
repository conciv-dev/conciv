# ADR-0005: the overlay is not tested through its own interface

Status: accepted (2026-12-25)

## Context

An architecture review found that the design overlay's interface — the `scene` and `standing` rpc
methods, `registerOverlay` and `installOverlay` — has zero test references at any tier, while four
modules behind it are unit-tested. By the usual rule this is the strongest finding a review can
make: callers and tests should cross the same seam, and here they cross different ones. The
composition in `installOverlay` is where two real defects of 2026-12-25 lived.

The recommendation was to test through `scene` and `standing`.

## Decision

We do not. The overlay is a proof of concept whose shape is not settled, and a test suite is a
commitment to a shape. Tests written against today's `scene`/`standing` would have to be rewritten
or deleted with the next version of the overlay, and in the meantime they would argue against
changing it.

This is a decision about the overlay specifically, not a general exemption. The same finding
anywhere else in this plugin — a module tested only by reaching past its interface — stands and
should be acted on.

## Consequences

- Composition bugs in `installOverlay` are not caught by the suite. They are caught by looking at
  the overlay in a browser, which is how the two defects on 2026-12-25 were found.
- The four unit tests behind the interface (`paired-scale`, `overlay-rows`, `src-layer`,
  `unvoted-said`) stay. They prove arithmetic and narrowing that would be worth proving under any
  overlay, and they are cheap.
- When the overlay's shape settles, this decision should be revisited rather than inherited.

## Not decided here

Whether the overlay is kept, replaced or deleted. This says only that while it is unsettled, its
interface does not get a test suite.
