---
'@conciv/frontend-plugin-api': minor
---

New `TitlebarItem` registry: a plugin adds a status icon to the address bar with `ctx.add(TitlebarItem, item)` or `ctx.add(TitlebarItem, () => item | undefined)`. An item has an `id`, a `label` and an `icon`, and optionally a `tone`, a `title`, a `description`, `busy`, `pressed` and a `run` that a click calls; without `run`, a click opens the icon's card.
