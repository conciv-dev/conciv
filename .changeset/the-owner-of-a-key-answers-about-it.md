---
'@conciv/app': patch
---

The module that owns a mutation answers questions about it. The drafts provider sets the defaults for the drafts save mutation and knows its variables type, so it now states the unsaved draft of a session (`unsavedDraft`) instead of leaving the chat pane to filter the global mutation cache by the provider's key and re-derive the variables with `DraftRowSchema.parse`. The draft row is parsed once, where a save enters, so the mutation carries a typed row through its defaults.

The hub connections are one provider instead of a hook each caller ran for itself. Three components took their own copy of the connect and disconnect mutations, so pending moves could only be shared through the global mutation cache, read back with a schema parse over untyped variables; they now share one owner that holds which agents are connecting and disconnecting. No behaviour changes.
