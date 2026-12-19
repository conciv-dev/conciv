---
'@conciv/app': patch
---

An unmounted widget leaves the host page's scrolling alone: the router no longer adds the capturing `scroll`, `pagehide` and `pageshow` listeners that TanStack Router's scroll restoration never removes, and no longer switches the page's `history.scrollRestoration` to `manual`. The widget still restores and resets no scroll of its own, so a page the reader scrolled stays where it was while the widget navigates.
