---
'@conciv/app': patch
---

Pending permission cards keep their warm tint above the composer instead of reading grey on the queue's background, and several asks at once scroll inside a capped strip, with the widget's thin scrollbar on hover and while scrolling, so the thread and the composer keep their room; a card reached by keyboard scrolls into view.

The strip floats over the bottom of the thread, like the toasts, so neither the thread nor the composer moves when an ask arrives or leaves. The strip fades in with the first ask and out after the last one; inside it a new card grows in and fades in, and an answered card fades out while its height closes, so the other cards glide. Reduced motion keeps every change instant.
