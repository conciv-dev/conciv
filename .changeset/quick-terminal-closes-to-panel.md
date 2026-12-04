---
'@conciv/app': patch
---

The quick terminal opened from the open panel closes back to that panel. It used to take the panel's place in the widget history, so closing it went back one entry further and closed the panel whenever the user had come to the panel from somewhere: after opening it from the closed page, or after leaving settings once a named widget kept its history across a reload. A Vite dev server restart reloads the page into that saved history, so the panel came back closed.
