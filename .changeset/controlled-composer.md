---
'@conciv/ui-kit-chat': minor
'@conciv/ui-kit-tap': minor
---

`Composer.Root` can be controlled: pass `draft` and `onDraftChange` and every change to the text, attachments, quote and items, including suggestion and quote buttons outside the composer, comes back as one next draft.

`RichTextField` applies an outside value without wiping the user's undo history or closing an open `/` or `@` menu, and puts the caret at the end of the outside text.
