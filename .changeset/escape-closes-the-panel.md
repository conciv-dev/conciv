---
'@conciv/app': patch
'@conciv/ui-kit-chat': patch
---

Escape typed in the composer closes the panel again, after a first Escape stops a running reply. The panel no longer reads `defaultPrevented`, which the editor sets on every Escape; a part that handles Escape itself keeps the panel open by stopping the key, as the permission card now does.
