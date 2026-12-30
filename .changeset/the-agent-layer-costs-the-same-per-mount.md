---
'@conciv/ui-kit-system': patch
---

Mounting an agent-aware component costs the same whatever else is on the page. The registry's indices are written in place instead of being copied entry by entry on every mount and unmount, a component kind's anatomy is read once instead of twice per instance, recording a part's events no longer rebuilds its prop object, and reading one value off a part's api no longer copies the whole api into a Map. Over 25 frames of scrolling a thread with 250 live parts: map entries copied 113,115 to 148, regex replaces 46,142 to 1,166, object keys enumerated 262,646 to 9,054.
