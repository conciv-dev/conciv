---
'@conciv/app': patch
'@conciv/ui-kit-system': patch
'@conciv/errors': patch
---

The login dialog opens on a route: `/login` with the panel closed, and `/panel/$sessionId/login` over the chat from the locked notice's Log in. The session routes and `/quick` sit behind one guard that waits for the boot login (a query per engine) and sends a locked browser to `/login`; the login routes send the page back once it is trusted. The dialog looks as before, its error texts now come from the widget error catalog, and the kit `PinInput` keeps only digits from a paste.

The kit `PinInput` shakes its digits while it is invalid, so a wrong code gets a short shake (none with reduced motion).
