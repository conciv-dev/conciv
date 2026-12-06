---
'@conciv/cli': patch
'@conciv/harness': patch
'@conciv/backend-defaults': patch
---

The hub starts in under a second and offline. `conciv mcp connect` installs the newest published `@conciv/cli` into `<conciv home>/hub/<version>`, points the `<conciv home>/hub/current` link at it, and registers the hub as `node <conciv home>/hub/current/node_modules/@conciv/cli/dist/bin.js mcp serve --agent <agent>`, so an agent never waits on npx when it starts. An engine starting while an agent is connected installs a newer published CLI in the background and switches the link; only the current and the previous version stay. When the install fails (offline, no npm) or on Windows, the registration stays on `npx --prefix <conciv home>/npx -y @conciv/cli@latest`, and connect says why. Reconnect an agent once (`conciv mcp connect <agent>`) to move its entry from npx to the installed hub.
