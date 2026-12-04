---
'@conciv/frontend-plugin-api': patch
'@conciv/errors': patch
'@conciv/client': patch
'@conciv/ui-kit-system': patch
'@conciv/ui-kit-chat': patch
'@conciv/backend-defaults': patch
'@conciv/app': patch
---

Escape closes the panel while a tool card, trace or reasoning block is expanded; before, any expanded one kept the panel open. Hand-rolled copies of library code are replaced by the libraries already in use: media queries by `@solid-primitives/media`, resize and font-load listeners by the solid primitives, the online listener by TanStack Query's `onlineManager`, the persist batch by a `@tanstack/pacer` Debouncer, plugin dialog Escape and exit by zag's layer stack and Presence, the page agent's waits by Solid's `observable` and `AbortSignal`, and the engine's port retry, waits and races by Effect. `createLatest` leaves the plugin API (it had no caller; read async data with `useQuery`), and `useSizeHandle` leaves `@conciv/ui-kit-chat` (no caller).
