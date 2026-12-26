---
'@conciv/app': patch
---

A page no longer keeps the first panel it opened. zag's focus-visible utility sets its global focus tracking up once
per window, and the `beforeunload` listener it registers to tear that tracking down closes over whichever root it was
first handed; in the widget that root was the panel's shadow root, so one dead panel stayed reachable from `window`
for the life of the page. The widget now asks for that tracking itself, against the host page's own document, as the
first thing a mount does, so zag never sees a shadow root: `trackFocusVisible({root: document})` in
`mount-impl.tsx`, released immediately, since only the setup it performs once per window is wanted. That replaces
`patches/@zag-js__focus-visible@1.47.0.patch`, which is dropped along with its `pnpm-workspace.yaml` entry. Measured
over four launcher mounts and four panel mounts, by a weak reference to each cycle's shadow root: the first panel
held before, no panel held after, matching the patch to the node. A host page that already uses zag keeps the
tracker it set up and never held our panel either, and a second widget on the same page changes nothing.

The claim is made again when a reader starts a navigation and stays. zag's teardown listener is registered
`{once: true}`, so a `beforeunload` the reader cancels runs it while the page lives on and leaves the window with
no tracking at all: the next root to ask for it then wins, and a panel of ours asked from inside a widget that is
still mounted would be captured for the rest of the page's life. The mount keeps a `beforeunload` listener of its
own, registered after zag's and released at unmount, which claims the tracking again for the host page's document.
Measured in Chromium: a cancelled `beforeunload` took zag's trackers from one to zero without it and leaves one
with it.

The claim works only while the widget shares one copy of `@zag-js/focus-visible` with the Ark components, so
that package is a dependency of `@conciv/app` and external in its client build beside `@ark-ui` and `@conciv`,
and the build now counts the copies each bundle inlines and fails when the number is wrong.
