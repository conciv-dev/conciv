---
'@conciv/app': patch
---

Two corrections to how the widget's detached roots are owned.

The plugin composer slot owns nothing. It had been given a disposer that ran when the session or the composer
binding changed, which tears down a write already queued for the slot being replaced. The only thing in the slot
that needed an owner was a resource over the draft promise, read once to decide whether a composer write must
wait and never tracked; reading that promise directly removes the need for a root at all.

The reduced-motion media query's root is explicitly detached. A `createRoot` callback that takes its disposer but
passes no owner inherits the caller's, so this page-lifetime signal would have belonged to whichever component
asked for it first, context included.
