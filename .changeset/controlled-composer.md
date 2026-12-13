---
'@conciv/ui-kit-chat': minor
---

The composer draft belongs to the chat and can be controlled: pass `draft` and `onDraftChange` to `ChatProvider` and every change to the text, attachments, quote and items, from the composer or from suggestion and quote buttons outside it, comes back as one next draft.

Breaking for `@conciv/ui-kit-chat` consumers: `useChatContext().view.draft` and `setView('draft', …)` are gone. Read the draft with `useChatContext().draft()` and write it through `updateDraft`, or use `useComposer().text` and `setText`.
