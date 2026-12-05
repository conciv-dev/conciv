---
'@conciv/app': patch
'@conciv/frontend-plugin-api': patch
---

The status bar view tabs and the settings sections are links. The status bar view tabs are Ark's router tabs: a click follows the link, and arrow keys on a focused view tab move to the next view and open it. The chat slides in from the left when the user comes back to it from another view.

Inside a host page, a widget link's `href` is a fragment (`#/panel/…`), so a host router that prefetches links, or an open in a new tab, no longer asks the host for a widget path it does not have.

The settings sections are the settings route's child routes, each with its tab in `staticData`. Settings open on the section the user last left in this session, and on General the first time or when that section is gone. Leaving settings returns to the view the user came from, also after a reload.

`ctx.layout.settings(page)` opens one of the plugin's own settings pages; `page` is required, and built-in sections are no longer opened through it.
