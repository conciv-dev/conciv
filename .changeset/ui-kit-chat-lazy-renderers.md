---
'@conciv/ui-kit-chat': patch
---

The markdown renderer (Streamdown, Shiki, the highlight worker, mermaid) and the code and diff renderer (`@conciv/solid-diffs`) now load the first time a message, code block or diff is drawn, not with the kit: `Markdown` shows the plain text and a code block shows the plain code until then. Importing a card part, a status or the markdown context no longer pulls either in.
