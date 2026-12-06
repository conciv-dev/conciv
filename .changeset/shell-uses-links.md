---
'@conciv/app': patch
'@conciv/frontend-plugin-api': patch
---

The status bar view tabs and the settings sections are links. The status bar view tabs are Ark's router tabs: a click follows the link, and arrow keys on a focused view tab move to the next view and open it. The chat slides in from the left when the user comes back to it from another view.

Inside a host page, a widget link's `href` is a fragment (`#/panel/…`), so a host router that prefetches links, or an open in a new tab, no longer asks the host for a widget path it does not have.

The settings sections are the settings route's child routes, each with its tab in `staticData`. Settings open on General. Leaving settings returns to the view the user came from, also after a reload.

Every control a user clicks to go somewhere is a link (the Settings toggle, Pop out, Bring it back, Log in, the login dialog's Close, Reset all's Cancel, the pop-out notice's Pop out again, Close quick terminal), and moving between screens adds a history entry. When the widget navigates the page's own history, the browser's Back returns through them; a widget inside a host page keeps its own history, so its screens add no browser history entry and the browser's Back does not step through them. The quick terminal closes back to where it was opened from, and each pane change in it is its own Back step.

`ctx.layout.settings(page)` opens one of the plugin's own settings pages; `page` is required, and built-in sections are no longer opened through it.

`/panel` opens the newest session (it replaces `/panel/latest`), read through the same cached session queries the widget already holds, as do the quick terminal's first pane and the connect flow. The quick terminal's first pane starts in the route, so an empty layout never shows: going back to a layout whose panes were all closed opens the newest session in its place. The quick terminal's `panes` search param is now a JSON array of session ids.
