---
'@conciv/app': patch
'@conciv/ui-kit-system': patch
---

A detached reactive root owns the cleanups registered inside it. A `createRoot` callback that declares no parameter gets Solid's shared page-lifetime `UNOWNED` sentinel instead of a root of its own: there is no disposer, the `detachedOwner` argument is ignored, and every `onCleanup` inside piles up on an array that lives as long as the page and never runs. The plugin composer slot, made once per mounted session, now takes its disposer, disposes the root it replaces when the session or the composer binding changes, and disposes the last one when the mounted session goes away, so a session switch no longer strands the slot's draft resource; it also genuinely inherits the owner the call always passed. The reduced-motion media query, created once per page on purpose, gets a real root as well rather than parking its listener's cleanup on the sentinel. What it returns and when it is created are unchanged.
