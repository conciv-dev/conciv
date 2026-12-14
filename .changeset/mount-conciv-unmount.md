---
'@conciv/app': minor
'@conciv/react': minor
'@conciv/preact': minor
'@conciv/solid': minor
'@conciv/unplugin': minor
---

`mountConciv(el, init)` mounts the widget on `el` and returns `{unmount}`; it runs no Effect. `createConciv` and
`ConcivHandle` are gone. An invalid `init.id` throws `widget.INVALID_ID` at the call. An `unmount()` before the widget
loaded means it never renders; a widget that fails to load or mount is reported once as `widget.MOUNT_FAILED` through
`reportError`. `mountConciv` is the only way in: inside a capture frame, or when a widget with the same id is already
mounted on the page, it mounts nothing and returns an `unmount` that does nothing. The one-shot
`mountConciv({plugins, logRedact, loginCode})` is gone; the script tag and the bundler plugins call
`mountConciv(document.body, {id: 'conciv'})` and make no element of their own, so a host sends `conciv:panel` to that
widget on `document.body`. The React, Preact and Solid `ConcivWidget` components use the new call.
