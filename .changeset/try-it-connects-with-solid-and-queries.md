---
'@conciv/plugin-try-it': patch
---

The try-it plugin's browser part is Solid and the query layer, with no Effect left in the window. The connect state lives in a Solid signal, the probe sweep is a `fetchQuery` whose own `retry` and `retryDelay` carry the back-off the Effect schedule used to, the slow hint and the connected hold are `@solid-primitives/timer` timers armed by the machine's effects, and the local network access permission is a query whose `change` event is followed by `@solid-primitives/event-listener`. A browser that cannot report the permission now logs `tryIt/PERMISSION_UNSUPPORTED` instead of swallowing it. The connect machine, the back-off timings and everything on screen are unchanged.
