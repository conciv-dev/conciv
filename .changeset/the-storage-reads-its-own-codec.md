---
'@conciv/ui-kit-chat': patch
'@conciv/app': patch
---

A composer draft storage hands back a draft, not a string to narrow. `DraftStorage` was
`Pick<Storage, 'getItem' | 'setItem'>`, so every reader of a draft re-derived its shape: the kit parsed the string it
read, and the pane kept its own second schema for the same three fields and parsed the string it had just written.
`getItem` now answers a `PersistedComposerDraft` or the documented miss and `setItem` takes one, so the pane's storage
hands over the row it already holds and the kit's reader takes a typed value.

The pane's local draft no longer re-parses what it wrote. `persistStore` keeps the value beside the serialized copy
it holds and answers it through `last()`, deserializing once per written string with the codec the store was
constructed with, which is what the `deserialize` option always was. `kept()` read `state.last` and ran
`JSON.parse` plus a schema over it on every call, and the parse it ran threw its reason away; the codec logs what it
could not read with the key and the error, and answers the miss.

A leaving copy that cannot be read says so before it is dropped. `settleLeavingCopy` parsed the copy only to compare
its stamp and dropped an unreadable one in silence, so a draft lost to a bad copy left no line behind.
