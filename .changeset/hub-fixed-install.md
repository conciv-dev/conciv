---
'@conciv/cli': patch
'@conciv/harness': patch
'@conciv/backend-defaults': patch
'@conciv/errors': patch
---

The hub starts in under a second and offline. `conciv mcp connect` installs the newest published `@conciv/cli` into `<conciv home>/hub/<version>`, points the `<conciv home>/hub/current` link at it, and registers the hub as `node <conciv home>/hub/current/node_modules/@conciv/cli/dist/bin.js mcp serve --agent <agent>`, so an agent never waits on npx when it starts. The install follows the `latest` tag exactly, a rollback included: an engine starting while an agent is connected installs the published `latest` in the background when it differs from `current` and switches the link. Only the current and the previous version stay, and leftovers of an install that crashed more than 3 minutes ago are removed. When the install fails (offline, no npm) or on Windows, the registration stays on `npx --prefix <conciv home>/npx -y @conciv/cli@latest`, and connect says why. Reconnect an agent once (`conciv mcp connect <agent>`) to move its entry from npx to the installed hub. A dev server newer than the hub now says to run `npx @conciv/cli mcp connect <agent>`, which installs the latest hub, then restart the agent.
