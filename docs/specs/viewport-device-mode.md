# Viewport device mode

The emulated page sits centred on a canvas with its size written above it, and a toolbar switches sizes —
what a browser's device mode looks like, in the user's own page.

Stacked on `feat/viewport-plugin` (#1588), which emulates the size but leaves the page anchored top-left
with a hairline border and nothing around it.

## The decision that shapes the rest

The canvas, the label and the frame's edge are drawn by **the widget overlay**, not by CSS on the page.

The page already has a `page.overlay` slot (`frontend-plugin-api/src/registries.ts`, `SlotMap`), the widget
host is `position: fixed; inset: 0` and hoisted into the top layer, and it keeps the real window's
coordinates while the page below is emulated. So the widget can draw anything at any point of the real
window, including the area around the emulated page.

Three things follow from drawing there rather than in the page:

- **Animation works in both directions.** Animating the page's own `width` reflows the whole page every
  frame, and the rewritten stylesheets hold the answers for the final size, so intermediate frames paint the
  final layout at the wrong width. A `clip-path` on `<html>` animates a grow but a shrink reveals nothing,
  because at 390 the box already is 390. An overlay rectangle animates from the old box to the new one while
  the page reflows once underneath, on the compositor, in both directions.
- **Nothing new has to be undone.** Every page mutation goes through the ledger; an overlay that lives in
  the widget adds no page mutation to reverse.
- **It is themed like the widget**, with the kit's tokens, rather than a second set of colours injected into
  someone else's page.

## Centring

`<html>` becomes the device box today, anchored top-left. Centring offsets it, and the offset has to be a
value the rest of the runtime already accounts for: `frame.origin()` is read by `surfaces.ts` to shift every
rect, every pointer coordinate and every `*FromPoint` call.

An earlier spike centred with a margin on `<html>`, and that margin was itself a 28px measurement bug. The
offset belongs wherever `origin()` reports it truthfully; the implementation reads the real rect of the root
element, so any mechanism that moves the box is fine as long as `origin()` keeps telling the truth.

**The widget must be excluded from the pointer shift.** `surfaces.ts:210-240` patches
`MouseEvent.prototype.clientX/clientY/x/y/pageX/pageY` globally, subtracting `frame.origin()`. Today the
origin is `{0, 0}` so nothing notices. Once it isn't, every widget drag — the launcher, the panel resize,
the composer — reads coordinates shifted by the canvas offset. The element accessors already guard with
`this === root`; the pointer accessors need the equivalent: an event whose path lies inside the widget host
reports real coordinates.

## The toolbar

As the mockup (`/tmp/vp-mockup.html`, opened for the maintainer 2026-12-18):

- a segment group of presets — Phone, Tablet, Laptop, Off — each with its lucide icon, the chosen one
  marked, built from `ctx.ui` components
- a width field and a height field, mono digits, tabular figures, accepting a custom size
- a swap button that turns `420 × 120` into `120 × 420`

`ctx.ui` offers 27 components and a segment group is not among them, so the plugin builds its own in its own
package — `packages/plugins/AGENTS.md`: a plugin that misses a part builds it, and nothing is added to
`ui-kit-*` or the internal plugin ui without the maintainer's specific request.

## The animation

A size change animates the overlay's rectangle from the old box to the new one. The page reflows once, to
its final size, before the animation starts; what moves is the frame the viewer sees, not the layout.

It respects `prefers-reduced-motion`.

## Out of scope

- Dragging the frame's edge to resize. The handles are cheap — `createResizable` in
  `ui-kit-system/src/resize.ts` already gives pointer and keyboard resizing on one axis — but every `set()`
  rebuilds the emulation, re-rewriting every rule in every stylesheet, which a drag would do per frame. That
  needs a cheap resize path first.
- The restore delay after a reload. A kept size lives in a `project` scoped store, and
  `frontend-defaults/src/runtime/plugin/host-apis.tsx:251` opens a `global` store immediately while every
  other scope waits on `attached`. Picking `global` to go faster would be choosing a scope for its timing
  rather than for what the state is. Either the wait is inherent and documented, or the platform grows a page
  scope — tracked in FIR-190.
