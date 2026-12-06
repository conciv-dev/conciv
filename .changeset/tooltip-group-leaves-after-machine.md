---
'@conciv/ui-kit-system': patch
---

A grouped tooltip leaves its group only after its tooltip has stopped. Removing a row of grouped tooltip buttons while one of them showed its tooltip could freeze the widget in a Solid cleanup error; it no longer does.
