# ui-kit-chat/src/primitives/composer

## Overview

Headless `Composer` compound: input, send/cancel, attachments with adapters, quote, dictation, queue, plus draft persistence and a width-fitted actions toolbar. The draft (text, attachments, quote, items) is the chat's: `ChatProvider` keeps it, or is controlled through `draft`/`onDraftChange`.

## Interface

- `composer.tsx`: the `Composer` compound, exported as `ComposerPrimitive`; `composer-context.tsx` and `composer-handlers.tsx`: its draft context and send handlers; `composer-actions.tsx` and `composer-actions-core.ts`: the width-fitted actions toolbar.

## Invariants

- The draft is the chat's (`store/chat-context.tsx:ChatScope`): `ChatProvider` keeps it in its own store, or, given `draft`, renders from it and keeps no copy. `Composer.Root` reads `chat.draft()` and every `useComposer()` writer (`Suggestion.Trigger`, `Thread.Suggestion`, `SelectionToolbar.Quote`, the styled composer, the Root itself) writes through the one `chat.updateDraft`: typing, attachment upsert/replace/remove, the send-failed mark, quote, item add/remove/update, `restoreDraft`, the put-back of a failed send, the clear after send, the storage restore on mount. The change gets a fresh shallow copy of the current draft (new object, new `attachments` and `items` arrays, entries and `File`s as given), so an updater that mutates it touches neither the parent's state nor the chat's store, and a result equal to the current draft (same text and quote, attachments and items of the same length holding the same elements) writes nothing, so the field's echo of an incoming draft never calls `onDraftChange`; controlled it calls `onDraftChange` with another such copy of the next draft, otherwise it writes only the fields that changed. A `ChatProvider` scope writes nothing once it is disposed or once the provider's `chat` is no longer its own (a switch in the same batch, before its cleanup runs). Every write `Composer.Root` makes goes through one Root-local wrapper that does nothing once the Root is disposed, so a send, upload or replacement still pending from an unmounted Root never clears, marks or fills its successor's draft; an upload or replacement that resolves after that is removed from the adapter and resolves to `null`. A controlled parent must apply `onDraftChange` synchronously: an async or debounced parent lets the field re-apply a stale value mid-typing. A parent that refuses or rewrites a proposed draft is not supported: the attachment adapter flows assume each write lands. Only non-draft state (editing, dictating, sending attachments, removed attachment ids) stays in `Composer.Root`.
- Submit requires no unavailable state and either non-empty text or at least one attachment (`composer.tsx:canSubmit`).
- Enter handling ignores IME composition (`event.isComposing`); `submitMode: 'enter'` submits on Enter without Shift, `ctrlEnter` on Ctrl/Meta+Enter; Escape cancels a run when `cancelOnEscape` (default `true`) and cancel is possible.
- A file not matching the adapter `accept` throws `File type ... is not accepted`; adding attachments without an adapter throws `Attachments are not supported`.
- Drafts default to storage key `conciv-composer-draft` (`composer.tsx:DEFAULT_DRAFT_KEY`) and are restored only when `draftStorage` is passed.
- A failed send puts the draft back in the composer only when the message never left: the send rejected (the send handler threw, or the chat's `sendMessage` rejected, as the conciv session does for a send the engine refused or a Stop withdrew, after dropping that message). A send that resolves with a new chat error (the engine started the run and it failed, with or without a reply) leaves the draft empty, because the message is in the conversation; `onSendError` fires either way. Which sends come back is decided by which sends reject: see `sendMessage` in `packages/client/src/session/README.md`. The put-back message goes first and anything already in the composer (text typed while it was sending, or queued messages the app returned when the stream gave up) follows it on the next line, so neither is dropped; a quote already in the composer is kept.
- Items are kept by `key`: `addItem` keeps the existing item when its key is already there, `updateItem` changes the value of the item with that key, `removeItem` drops it. The kit never reads `value`. Items travel with the draft: snapshot and restore, the put-back of a failed send, clear, and the persisted form.
- A quote (`Composer.Quote`, `setQuote`) is kept in the kit's own persisted form only: the app saves drafts to the engine's draft row, whose `DraftRowSchema` has no quote, and the app's bridge writes `quote: null`, so a quote is lost on a reload there. Saving it is to be built with whatever first mounts a quote UI.
- `composer-actions-core.ts:computeVisibleAutoCount` only grows the visible count when the extra space exceeds `FIT_HYSTERESIS_PX`, to avoid flicker.
- `useComposerContext().element()` is the `form` `Composer.Root` renders, published so anything inside Root can scope to that one composer (the app binds its stop-the-run hotkey to it, so several composers on a page stay independent). It is `undefined` until Root's own `ref` fires, which is after its children are created, so a reader must stay reactive rather than read it once. A `ref` a consumer passes to `Composer.Root` still runs: Root's own ref records the element and then calls the consumer's with it, so neither clobbers the other.
- `useComposerContext` throws `Composer.* must be used within a Composer.Root`.

## Side Effects

- Pasting files into the input adds them as attachments and calls `preventDefault` (`composer.tsx:pastedFiles`).
- `AddAttachment` runs a caller's `onClick` first, then opens the file picker unless that handler called `preventDefault`, so a tooltip trigger's click handler spread on it keeps the picker working (`composer.tsx:AddAttachment`).
- `composer.tsx:Root` reads and writes the draft through `readComposerDraft` and `useComposerDraftPersistence` (see behaviors).
- `composer-actions.tsx:ComposerActionsHost` observes region widths with `makeResizeObserver`.

## Verification

- Run: `pnpm exec turbo run build typecheck --filter=@conciv/ui-kit-chat` from the repo root
