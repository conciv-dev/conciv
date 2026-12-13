---
'@conciv/ui-kit-chat': minor
'@conciv/ui-kit-tap': minor
---

The composer draft belongs to the chat and can be controlled: pass `draft` and `onDraftChange` to `ChatProvider` and every change to the text, attachments, quote and items, from the composer or from suggestion and quote buttons outside it, comes back as one next draft.

`RichTextField` applies an outside value without wiping the user's undo history or closing an open `/` or `@` menu, and puts the caret at the end of the outside text.
