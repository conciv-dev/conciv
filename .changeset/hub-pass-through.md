---
'@conciv/cli': patch
'@conciv/init': patch
'@conciv/home': patch
'@conciv/backend': patch
'@conciv/app': patch
---

The hub forwards each call to the engine's own MCP, so any CLI version works with any engine.
Project setup moved to its own package: run `npx @conciv/init@latest`.
