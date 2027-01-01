---
'@conciv/app': patch
---

A value an agent reads from the page says when it was cut. `dehydrate` clamps a string to `stringCap` (200 characters
by default) and used to append a bare `…`, so a `page_eval` answer gave no sign that 4,800 characters were missing and
a caller silently read the short string as the whole value. The marker now names the characters it dropped
(`… +4800 more chars`), the way a clamped array already reports its remaining items, and the value stays a plain string
for every reader, an `Error`'s message included.
