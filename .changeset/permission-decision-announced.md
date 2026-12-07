---
'@conciv/app': patch
'@conciv/ui-kit-chat': patch
---

A screen reader hears "Allowed the request", "Allowed the request from now on" or "Denied the request" once the engine takes a permission answer, through the app's announcer: the answered card leaves the strip at once, so its own status could never speak. TracePermissionBlock no longer renders its sr-only decision status; the host announces the decision.
