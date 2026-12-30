---
'@conciv/frontend-plugin-api': patch
'@conciv/plugin-whiteboard': patch
'@conciv/app': patch
---

`createSimpleContext` is a plugin API primitive. A context with its provider and its `use` hook — the provider runs `init(props)` once under its own owner, gates its children on the value's `ready`, and `use` throws `use<name> called outside <name>` — was an app-private helper, so a plugin that needed a context hand-rolled `createContext`, `useContext` and a throw. It now sits beside `createKeyed` and `createVisitState`, and the widget's own providers import it from there.

The whiteboard's browser half asks for its parts instead of being handed them. The room, the rpc client and the catch-up delay are one provider at the level where the room becomes known; the compose driver is one provider both the canvas and the comment popover read, instead of one half reaching each; the live cursors are provided around the island that uses them; and the canvas background comes from the store that already holds it. No behaviour changes.
