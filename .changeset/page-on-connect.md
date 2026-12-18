---
'@conciv/protocol': minor
'@conciv/types': minor
'@conciv/errors': minor
'@conciv/client': minor
'@conciv/backend-app-api': minor
'@conciv/backend-defaults': minor
'@conciv/frontend-plugin-api': minor
'@conciv/app': minor
---

A page registers itself with the engine when its socket connects. A connection is made with its page and keeps it for
its whole life: `EngineConnection.present` is gone, and `makeBrowserEngineConnection` / `browserClient` take a `page`
source instead. The socket's trust frame carries the whole page (`id, url, title, focused, visible`) and its `token` is optional, so a
connection that holds none sends no `token` key instead of an empty string, the engine shows
it while that socket is trusted and closes it when the socket goes, and a reconnect's new socket rebinds the page to
itself, closing no socket and ending no page. `tabs.open`, the request the engine never
answered, and the widget's reopen loop for it are gone, so a reload no longer logs a failed request. A call's page is
the page its socket shows: the `x-conciv-browser-tab-id` header and the client's `tab` option are gone, and an
outside caller still names the page it acts on in the call's input. `tabs.state` takes `{tab}` and is accepted only
from the socket that holds that page, and `tab.NOT_REPORTED` is the error the widget reports when that write is refused. `connectionId` leaves the page, its events and its row.
