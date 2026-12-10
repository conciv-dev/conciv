---
'@conciv/app': minor
---

Plugin title bar items show in the address bar, right after the connection dot, ordered danger first. At rest they are grouped in one slot with a count; hovering or focusing the group deals them out, and one card glides between them with the item's label and description. A click runs the item; an item without `run` opens its card.

The panel no longer shows messages above its content that shift the layout: "The agent can inspect conciv", "This browser is no longer authorized" (its card says Log in, a click opens the login) and "the conciv engine is older" are items in that group instead. An unreachable engine is still a toast.

The address sits centred in the bar showing only the current page. Clicking it slides it to the start and shows the full address, all selected; leaving it slides it back.
