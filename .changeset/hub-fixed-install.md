---
'@conciv/cli': patch
'@conciv/harness': patch
'@conciv/backend-defaults': patch
'@conciv/errors': patch
---

The hub starts in under a second and offline. `conciv mcp connect` installs the latest `@conciv/cli` with `npm install -g --prefix <conciv home>/hub` and registers the hub as `node <npm root>/@conciv/cli/dist/bin.js mcp serve --agent <agent>`, where `<npm root>` is the folder npm reports for that install (`npm root -g --prefix <conciv home>/hub`), so an agent never waits on npx when it starts. An engine that starts while an agent is connected updates an installed hub in the background, so the hub follows the `latest` release, a rollback included; it never installs a hub that is not there, never moves an agent's entry, and stops when the engine stops. Only one conciv process installs into `<conciv home>/hub` at a time: a connect or engine that finds another install running leaves npm to it. When the install fails (offline, no npm), the registration stays on `npx --prefix <conciv home>/npx -y @conciv/cli@latest`, and connect says why. An agent left on npx moves to the installed hub when you run `conciv mcp connect <agent>` again. A dev server newer than the hub now says to run `npx @conciv/cli mcp connect <agent>`, which installs the latest hub, then restart the agent.
