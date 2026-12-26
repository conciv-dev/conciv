---
'@conciv/ui-kit-tap': patch
---

A rich text field whose host element joins a shadow tree now gets its editor. The field waited for its detached host to join the page on a `MutationObserver` pointed at `document`, and a document observer is never notified of a mutation inside a shadow tree, so a field inserted into a shadow root stayed as rendered markup with no editable element at all — about one widget mount in thirty, and more often on a quiet page, where no unrelated document mutation happened to run the latch. The wait is now a `requestAnimationFrame` poll on `element.isConnected`, cancelled when the field is cleaned up.
