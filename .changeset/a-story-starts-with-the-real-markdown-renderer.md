---
'@conciv/ui-kit-chat': patch
---

`preloadMarkdownRenderer` hands back the promise it already starts, and warms the fence card out of the same chunk, so a caller can wait for the real renderer instead of watching the plain-text fallback swap out from under it. The thread still fires it and forgets it; Storybook awaits it once before any story renders, so no story reads a message body through the fallback node. Nothing changes in what a thread renders.
