---
'@conciv/types': patch
'@conciv/app': patch
'@conciv/plugin-ios': patch
---

Each mounted widget gets its own instance id, and the panel bus is namespaced by it: `open`/`close`/`toggle` reach only the widget whose handle sent them, and the panel and connection reports carry the id. Two widgets on one page (the dev widget and a site's own widget) no longer open, close or report for each other. A command with no instance id reaches no widget.
