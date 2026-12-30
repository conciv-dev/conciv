# A sent message is owned by its session

Status: proposed. Nothing here is built. It exists because the composer currently owns a piece of state
it should not, and the fix is a shape change rather than a patch.

## The problem

Press send and the composer empties immediately. That is deliberate — emptying late is what made an
edited draft repeat the text it had already sent. But between the emptying and the message reaching the
engine, the text exists only inside the call that is delivering it. Close the page there and it is gone.

Two reviewers filed this on PR #1902 and the fix that shipped was `inFlight`: a snapshot of the message
held in `ComposerState` and persisted alongside the draft, folded back on the next mount.

It works, and it is in the wrong place.

## Why the current shape is wrong

`inFlight` is a field of the composer, so:

- **It dies with the composer.** To survive a reload it has to be written into the draft store, which
  makes the draft a courier for something that is not a draft. `readComposerDraft` then folds a delivered
  message back in as if the user had typed it.
- **It cannot be cleared by the server.** There is no acknowledgement to clear on, so it clears when a
  local promise settles. That boundary has already moved twice: first at the end of the run, which
  restored messages the server was already answering, then at the end of the attachment read.
- **It does not reach the product.** `chat-pane.tsx` passes both `draftStorage` and `draftWriter`;
  `useComposerDraftPersistence` prefers the writer, and `writeToDocument` persists `record.draft` only.
  So the widget's own pane drops the field. The mechanism protects third-party kit embedders and not us.
- **It has caused three defects**, each filed separately: held for the whole turn, restoring a removed
  attachment, and a near-miss on overlapping sends that only the `canSubmit` guard prevented.

The last point is the argument. A single field has produced three findings in one day because the thing
it represents — _a message that has left the box but not yet landed_ — is not a composer concern.

## What opencode does

`_ref/opencode/packages/app/src/session/handoff.ts`, created in `runtime/server/runtime.tsx` with the
comment that states the whole idea:

```ts
// Owned by the server, so a first prompt's handoff outlives the draft that sent it.
const handoff = createSessionMessageHandoffs({sdk, data})
```

and in the module:

```
// Holds each session's optimistic prompt on one server until the server's admission echo, which follows
// the echoes of the switches it projects. A missed echo ends in a sync instead of a prompt that stays
// forever.
```

Four properties worth copying:

1. **Owned by the connection**, not the view. The composer can unmount, the route can change, the draft
   can be cleared; the handoff survives because it belongs to the session.
2. **Cleared by the server's admission echo**, so "delivered" means the server said so.
3. **Degrades to a resync** when the echo never arrives, rather than leaving a prompt stuck forever.
4. **A pure machine** — `transitionSessionHandoff(state, event) => {state, effects}` in
   `handoff-machine.ts` — so the lifecycle is one readable table that can be replayed against a recorded
   input, instead of a field whose clearing point is argued about in review.

Their composer reads it rather than owning it: `region.tsx:299` renders
`handoffs.held(sessionID, messageID) ? "sending" : …`, so a message with no server row yet is visibly
_sending_ rather than invisibly gone.

## What we lack

The acknowledgement. Opencode has `Session.Inbox` with `delivery: 'steer' | 'queue'` and endpoints that
create and update a row **before** the run. Our `rpc.chat.send` is one streaming call that _is_ the run:
`packages/protocol/src/contract.ts` exposes `chat.send / join / hydrate / stop / permissionDecision` and
nothing that says "received, not yet answered".

`@tanstack/ai-client@1.4.0` has nothing to offer either, and this was checked rather than assumed:

- `SendMessageOptions` is `{whenBusy?, body?}` — no acknowledgement field.
- `onResponse` fires **before** `connection.send`, with no argument. It is a pre-send hook.
- `runId` is minted locally before the send and is not on the kit's chat contract.
- the optimistic user message is added pre-wire, in the same microtask as our call.
- the first streamed chunk is the only server-sourced marker, and it is the wrong one: a run that asks a
  permission or runs a tool before speaking emits nothing for minutes, and in conciv that silence is the
  common case rather than the edge.

Note also that `ChatPersistedState` is `{messages, resume?}`. The client's own send queue is not
persisted, so a queued message is lost on reload regardless of what we do here.

## Options

**A. Delete `inFlight`.** The window it guards is `adapter.send`, which for every adapter in this repo is
a local `FileReader` — milliseconds, no network. The reviewers assumed a slow upload; there isn't one.
Losing a message would require closing the page inside that window.
Cost: a third-party embedder with a networked `AttachmentAdapter` loses the guarantee. `AttachmentAdapter`
is exported from `@conciv/ui-kit-chat`, so that is a real audience, if an unmeasured one.

**B. Move it to the session, clear it where we clear it now.** The state goes to `ChatSession`
(`packages/client/src/chat/session.ts`), beside `useChat` and the connection. It outlives the composer,
stops travelling through the draft store, and the composer reads it instead of owning it.
Cost: without an engine acknowledgement the clearing boundary is unchanged — better placed, not better
informed. Honest, and strictly an improvement, but it does not buy the guarantee.

**C. B plus an engine acknowledgement.** Give the protocol a "received" signal — either a new rpc that
records the user message before the run starts, or an early event on the existing stream that means
_the engine has this message_. Then the handoff clears on the server's word, a mid-run reload cannot
resurrect a delivered message by construction, and the pane gets the guarantee without the draft store
carrying anything.
Cost: a protocol change, a new client path, and reconciliation with the ai-client queue, which discards
on error, abort, `stop()`, `clear()`, `unsubscribe()` and `reload()`.

**Not an option: keep the text in the box until delivery.** Getting it back out of a box the user has
typed into means prefix-matching, which loses a message that legitimately starts with the sent text
(`history` after `hi`). That is the bug `499618c0fb` fixed.

## What the kit can promise, and to whom

A second question sits one layer out, found while fixing PR #1902 and worth deciding alongside the first,
because the same knowledge is involved.

The composer restores a draft when a send is lost. Whether a send **was** lost is not decided in the kit:
it is decided in `packages/client/src/chat/session.ts`, where `ChatSession.sendMessage` wraps the call and
asks `neverLeft(before, errorBefore)`. When the message never reached the server it un-appends the
optimistic message and rethrows, and that throw is what the composer catches.

So the guarantee holds for a consumer wired to conciv's `ChatSession`, and not for one wired to a plain
`createChat`. `@tanstack/ai-client` swallows stream failures — `reportStreamError` and a resolved promise —
so `chat.sendMessage` resolves, the composer takes its non-throwing branch, and the text is not restored.
This is now executable rather than argued: swapping `createChatSession` for `createChat` in the stories,
changing nothing else, fails `ASendLostAfterTheHandoffComesBackOnce` and
`ARemovedAttachmentStaysOutWhenTheSendIsLost`.

`@conciv/ui-kit-chat` is a published package and `AttachmentAdapter` is part of its surface, so "a
consumer wired to a plain client" is a real audience rather than a hypothetical one.

Three honest answers, and this spec does not pick one:

- **Say so.** Document that the kit's draft recovery requires a client that distinguishes "never left"
  from "failed after arriving", and that conciv's own `ChatSession` is the reference implementation.
  Costs nothing, promises nothing we do not keep.
- **Move the classification behind the kit's door.** The kit would need its own notion of a send that did
  not land, which means teaching it about optimistic messages — knowledge that belongs to the client.
- **Require it in the contract.** Make the kit's send handler take something that can report the
  distinction, so a client that cannot is a compile error rather than a silent gap.

Note what must not happen, because it is the obvious shortcut: restoring the draft whenever `chat.error()`
changes. An error _after_ the handoff may mean the message **was** delivered and then the run failed —
restoring there duplicates it. `deliverContent`'s non-throwing branch deliberately reports through
`onSendError` without restoring, for exactly that reason.

This interacts with the main question: under **C**, an engine acknowledgement would let the kit answer
"did it land" without any client-side classification, and this second question largely dissolves. Under
**A** or **B** it stands on its own and wants one of the three answers above.

## What to decide

0. Which of the three answers above does the kit's promise take, and does **C** make the question moot?
1. Is the kit's guarantee to embedders worth keeping at all, or is **A** enough? That is a product
   question about who `@conciv/ui-kit-chat` is for.
2. If it is worth keeping, is **B** acceptable as a step, or should it wait for **C** so the state moves
   once rather than twice?
3. If **C**: does the acknowledgement belong in a new rpc, or as an event on the existing stream? The
   protocol already has `Session.Inbox` and `session.inbox.delivery.changed`; what it lacks is a create.

## Out of scope

- Persisting the ai-client send queue. That is upstream, or a conciv-side queue, and is a separate gap.
- The pane's document draft store. If **C** lands, the pane needs no change at all, which is the main
  reason not to patch it now.
- Making a sent-but-unacknowledged message _visible_ in the thread, the way opencode's `sending` state is.
  Worth wanting, but it follows from **C** rather than preceding it.
