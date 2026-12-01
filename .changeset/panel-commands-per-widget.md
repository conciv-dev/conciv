---
'@conciv/types': patch
'@conciv/app': patch
'@conciv/plugin-ios': patch
---

Each mounted widget gets its own instance id, and the panel bus is namespaced by it: `open`/`close`/`toggle` and `rebind` reach only the widget whose handle sent them (`rebind` replaces the page-wide `conciv:rebind` window event), and the panel and connection reports carry the id. Two widgets on one page (the dev widget and a site's own widget) no longer open, close or report for each other. A command with no instance id reaches no widget. Only one widget on a page relays the bus: a starting widget asks first and relays only if no relay answers, and when the relaying widget unmounts another takes over, so each message is delivered once.
