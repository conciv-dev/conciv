---
'@conciv/app': patch
---

A widget that goes away stops pinning the one before it. The accessor behind the host page watched the window, the document and the Navigation API through `createEventSignal`, which is `createSignal` plus a listener that stores the event, so each widget held the last `focus`, `focusin` and `currententrychange` event for its whole life. A `focusin` is dispatched from deep inside the panel and carries an event path naming every node it passed, so a kept one held the DOM of the widget it came through — on a docs page whose playground loops, five earlier widgets' hosts stayed in the heap. The three now bump the counter the `<head>` observer already bumps, and the memo reads that instead; it never read an event.
