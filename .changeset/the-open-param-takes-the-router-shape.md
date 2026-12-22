---
'@conciv/app': patch
---

The panel's `open` address param is a boolean with a default of `false`, stripped from the URL when it is closed, which is the shape TanStack Router's own guidance asks for. A closed panel still leaves no `open` in the address and `?open=true` is still the only form that appears, so nothing about a shared link changes; inside the widget, showing the panel is `open: true`, closing it is `open: false`, and reading it is `search.open`.
