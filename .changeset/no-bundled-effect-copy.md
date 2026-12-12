---
'@conciv/serve': patch
'@conciv/backend-plugin-api': patch
'@conciv/backend-app-api': patch
'@conciv/backend-test-utils': patch
---

These packages no longer ship their own copy of `effect`, `@orpc/*`, `es-toolkit` or `get-port` in `dist`: they depend on them, so a host loads one Effect runtime and one oRPC instead of a second, bundled copy.
