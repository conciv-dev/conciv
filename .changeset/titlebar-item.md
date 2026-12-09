---
'@conciv/frontend-plugin-api': minor
---

New `TitlebarItem` registry: a plugin adds a status icon to the address bar with `ctx.add(TitlebarItem, () => item | undefined)`. An item has an `id`, a `label`, an `icon` and an optional `tone`, and either a `run` that a click calls or an `action` whose button in the icon's card calls it.
