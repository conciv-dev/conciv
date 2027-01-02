---
'@conciv/types': patch
---

`aguiSnapshotFor` is gone. It had no caller anywhere in the workspace — only
its own declaration and its API snapshot — and the repo had already decided
its fate: `docs/specs/test-audit/test-audit-protocol.md` records it as a src
export used only by tests, and `docs/specs/test-split/core.md` carries the
decision to delete the code and its test together. Those tests are gone, so
the function was dead outright.

It took `MessagesSnapshotChunkSchema` with it, which nothing else used. That
schema was a `z.custom<ChatEvent>` standing in for a cast between two message
models — `@ag-ui/core`'s `Message` and TanStack's `UIMessage` — which is why
it could not simply be removed while the function lived.
