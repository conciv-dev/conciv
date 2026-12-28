---
'@conciv/frontend-plugin-api': patch
---

A plugin can build a Solid context without writing the three pieces by hand. `createSimpleContext` returns a
provider and a `use` hook from one call, where before a plugin wrote its own `createContext`, its own `useX` that
throws when it is called outside the provider, and its own provider component — the same thirty lines in every
plugin that needed one, each with its own catalogued error to maintain.

It already existed in the widget's own code and was not reachable from a plugin. It now sits beside `createKeyed`
and `createVisitState`, where a plugin author looks for it, and the hook it returns names the missing provider
when it throws, so a context used outside its provider says which provider to add rather than failing as an
undefined value further down.
