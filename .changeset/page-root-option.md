---
'@conciv/plugin-page': patch
---

The page plugin takes a `root` option, a CSS selector: the page tools act only inside the element it matches, or inside the document of a same-origin frame it matches. A root that matches nothing, or a frame that cannot be read, fails the tool at once.
