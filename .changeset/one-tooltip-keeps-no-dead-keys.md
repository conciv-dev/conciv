---
'@conciv/ui-kit-system': patch
---

The one tooltip no longer keeps a key for every tooltip that has ever been mounted. The provider held each layer element in a Solid store keyed by a per-mount unique id, and a read of a key a store has never seen creates a data node that outlives its reader, so a page that never unmounts the provider gained one permanent node per `Tooltip.Root` and lost none. The layer elements now live in a `ReactiveMap`, whose per-key trigger is reference counted and dropped when its last reader goes, and `enterLayer`'s cleanup deletes the entry outright.
