---
'@conciv/cli': patch
'@conciv/errors': patch
---

When an outside agent names a tab or a session no running dev server has, the hub now answers with the ids that are open, so the next call can use one.
