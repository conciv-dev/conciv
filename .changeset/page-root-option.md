---
'@conciv/app': patch
'@conciv/backend': patch
---

The page plugin takes a `root` option, a CSS selector: the page tools act only inside the element it matches, or inside the document of a same-origin frame it matches. A root that matches nothing, or a frame that cannot be read, fails the tool at once. With a frame root, the element inspector highlights inside the frame, and the console tool reads what the frame logs from each of its loads; what the frame logs while its own scripts first run, before its load event, cannot be seen from the page and is not captured.
