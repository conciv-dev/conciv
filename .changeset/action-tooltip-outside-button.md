---
'@conciv/ui-kit-chat': patch
'@conciv/ui-kit-system': patch
---

Sending a message while a tooltip in the last answer's action bar is open no longer stops the chat from updating: Refresh, Edit, Previous and Next now sit inside their tooltip instead of feeding it their button's state. TooltipIconButtonSlot takes `disabled`, which keeps its tooltip closed.
