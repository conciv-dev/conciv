---
'@conciv/ui-kit-system': patch
---

`prefersReducedMotion()` reads the media query when it is asked instead of keeping a reactive one alive.
It used to build a `createMediaQuery` inside a `createRoot` whose disposer was discarded and cache it in a
module-level object, so the listener it registered lived for as long as the page and could never be
released. Every caller asks it at the moment it is about to animate, so the answer is read then.
