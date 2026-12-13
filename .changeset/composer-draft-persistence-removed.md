---
'@conciv/ui-kit-chat': minor
'@conciv/errors': minor
---

The composer no longer saves its own draft. `Composer.Root` drops its `draftStorage`, `draftWriter` and `draftKey` props, and `readComposerDraft`, `writeComposerDraft`, `useComposerDraftPersistence` and their types are gone. A host keeps the draft through `ChatProvider`'s `draft` and `onDraftChange`. `encodeAttachments` stays in `@conciv/ui-kit-chat/draft-storage`.

The errors `DRAFT_NOT_KEPT`, `COMPOSER_NOT_SHOWN` and `COMPOSER_INPUT_NOT_READY` are removed: nothing throws them any more.
