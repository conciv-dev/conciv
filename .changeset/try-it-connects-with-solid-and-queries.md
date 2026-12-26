---
'@conciv/plugin-try-it': patch
---

The try-it plugin's browser part is Solid and TanStack Query, with no Effect left in the window. The connect state is a Solid signal driven by the untouched connect machine; a probe sweep is a `useQuery` keyed by the machine's own sweep request, enabled while it wants one, carrying the back-off the Effect schedule used to in its `retry` and `retryDelay`, and `createKeyed` turns each settled sweep into exactly one dispatch; the slow hint and the connected hold are `@solid-primitives/timer` timers the machine's effects arm; and the local network access permission is a query whose `change` event `@solid-primitives/event-listener` follows. The cover reads all of it through a context provider and a `useConnect` hook instead of threaded props, and a browser that cannot report the permission logs `tryIt/PERMISSION_UNSUPPORTED` instead of swallowing it. The connect machine, the back-off timings and everything on screen are unchanged.
