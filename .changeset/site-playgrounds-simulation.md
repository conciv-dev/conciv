---
'@conciv/app': patch
'@conciv/plugin-page': patch
'@conciv/simulation': patch
'@conciv/react': patch
'@conciv/preact': patch
'@conciv/solid': patch
---

The page plugin takes a `root` option, a CSS selector for the element or same-origin frame its page tools act on; a
root that matches nothing fails the tool. The simulation driver and ui driver connect over a `MessagePort` as well as a
URL, and `@conciv/simulation/in-page` serves the same simulated provider and ui endpoint in a page over `MessagePort`s. A docked widget host now renders as a block, so a docked panel stays inside its host. `ConcivWidget` passes the
widget's `engine` field to `createConciv`; the field takes only a reference that conciv's own code makes.
