---
'@conciv/ui-kit-system': patch
'@conciv/app': patch
---

The tree keeps its rows under the pointer. A virtualised tree whose rows are built on demand rebuilt a row's rendered line on every machine state change, so the element the pointer went down on was replaced before it came up and the browser never raised the click: the first click on a branch did nothing. The internal ui's `TreeView` now holds each row's line per node key for as long as the rows it came from stand, so pointerdown, pointerup and click land on the same element, and a row still re-renders when its rows are rebuilt. A selected row also gets the kit's own styling in `TreeView`'s row (`bg-active`, `color-base`), rather than each caller reaching it through a descendant selector, and when the host selects a row the tree scrolls it into view, which until now only keyboard navigation did.
