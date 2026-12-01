---
'@conciv/app': patch
---

The widget opens its browser tab on the engine again after the engine connection drops (for example when the engine stalls past the 45 s idle watch), so the agent keeps its page instead of getting "no page is open".
