---
'@conciv/app': patch
---

A setting saves under the name its own field declares. The preferences form saved through one form-level listener,
which TanStack Form types with a flat `AnyFieldApi`, so the field's name arrived as a plain string and the form
re-parsed it against the preference-key schema before it could save. Each field now carries the save listener and
hands its own name, which the library types as that field's key, so the save takes a preference key by type and the
schema parse is gone. The form clears or sets the field's error the same way, through the form's own field meta.
