---
'@conciv/app': patch
---

Pending permission cards keep their warm tint above the composer instead of reading grey on the queue's background, and several asks at once scroll inside a capped strip, with the widget's thin scrollbar on hover and while scrolling, so the thread and the composer keep their room; a card reached by keyboard scrolls into view.

The strip and its cards now move like the toasts: the strip grows open when the first ask arrives and closes when the last one leaves, a new card grows in and fades in, and an answered card fades out while its height closes, so the thread, the composer and the other cards glide instead of jumping. Reduced motion keeps every change instant.
