---
'@conciv/app': patch
'@conciv/frontend-plugin-api': patch
'@conciv/plugin-page': patch
---

An agent outside the widget can drive the page before the user ever opens the panel. The page registers its browser tab, and answers page commands, for the session the panel last showed, or the newest session, as soon as the widget mounts. The tab stays registered while the panel is closed. The Allow card still gates every action.

When something waits for the user and the panel is closed, the launcher says so. It shows a count, adds the reason to its accessible name (for example "Open conciv chat, release_ship needs your permission"), and an accent ring pulses (none with reduced motion). Clicking it opens the panel on the session that waits. A permission ask, a reply that finished while the panel was closed, and any notice a plugin sends are all shown this way.

Plugins send a notice with `ctx.attention.notify({id, title, session})` and take it back with `ctx.attention.clear(id)`. A notice also goes when the panel opens on its session, or when the plugin goes away. `ctx.sessions.attached()` returns the session the page answers for, whether the panel is open or closed.
