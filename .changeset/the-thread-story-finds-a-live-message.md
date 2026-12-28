---
'@conciv/ui-kit-chat': patch
---

The thread's hover story resolves the message it asserts on at the moment it asserts: `Markdown` paints its content through a Suspense whose plain-text fallback is replaced when the lazy renderer arrives, so an element held across an await is detached and the walk up to its assistant container returns nothing. Each lookup now reads the text, walks to the container and queries the toolbar in one step inside the retry. No behaviour changes.
