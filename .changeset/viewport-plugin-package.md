---
'@conciv/plugin-viewport': patch
'@conciv/app': patch
---

A new opt-in plugin, `@conciv/plugin-viewport`, shows the page at another viewport size — 390×844, 768×1024,
anything — in the user's own browser tab, with no iframe and no reload, so the page keeps its state, its scroll
position and its open dialogs. A person picks a size from the Viewport tab; an agent calls `viewport_set`, which
asks before it changes anything and acts in the browser tab the call came from.

It works by making `<html>` the device box and rewriting every readable stylesheet's size media queries through
the CSSOM — read with `@csstools/media-query-list-parser` and `postcss-value-parser`, so a nested group, a `not`,
a range query and a `url()` or a string in a declaration value are all read as the spec defines them — each one
decided by a hidden probe iframe that really is that size — so `print`,
`prefers-color-scheme` and `hover` keep answering for the real browser. Viewport units follow the frame,
`@media (min-device-width: …)` is asked as its non-device twin, and stylesheets that arrive later — a late
`<style>`, an `insertRule`, a constructed sheet, a new shadow root — are caught as they land. The page's own
measurements answer for the device: `innerWidth`, `matchMedia`, `screen`, the scroll accessors, rects, pointer
and touch coordinates, hit testing, and a root-less `IntersectionObserver`.

The proof is a comparison rather than a claim: the suite measures one page twice in the same browser, once with
the window really resized to 390×844 and once emulated, and requires every field to agree at zero tolerance, at
the top of the page and at a scroll offset.

The widget keeps its own size while the page is emulated: its host is lifted into the top layer, out of the
frame's layout containment, and its own stylesheets are left alone.

`@internal/frontend-defaults` changes with it, and is a fix in its own right: the widget's layout now measures
its own box instead of the window. In the docked surface the widget is a panel inside its container rather than
the whole window, so a window-sized breakpoint was always answering about the wrong box there.
