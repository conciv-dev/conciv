---
'@conciv/ui-kit-chat': patch
---

A live code block stops following its newest line the instant the reader touches the scroller, so new lines
arriving in the same frame no longer pull them back to the bottom, and a downward wheel that reaches the end
asks it to keep following so a reader trying to keep up with the stream still does.
