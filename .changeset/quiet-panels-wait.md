---
'@conciv/app': patch
---

The connect panel says what the routed server is actually doing instead of claiming it is connecting. A
registered server that draws its own pane (try-it, while it waits for you to run the connect command) no
longer renders a spinner behind that pane, a failed or incompatible server says so and says what to do, and
only a handshake that is genuinely in flight keeps a spinner.
