# The browser holds no state it does not own

The recorder's and the whiteboard's browser halves were rewritten off Effect and onto Solid, and both were
closed unmerged: PRs #1715 and #1716. The Effect removal was right and the suites passed. What was wrong was the
plumbing that replaced it, and the reason it was wrong is this document's subject, because it will happen again
otherwise.

Both lanes ran on Opus. The model was not the problem. **The brief was**: it prescribed shapes — `settle()`, a
named `queryOptions` factory, `createEventListener` — and said nothing about what questions to ask. The lanes
produced the prescribed shapes. The review then checked for the shapes the brief had asked for, so it passed
itself, twice.

## The boundary, which this work moves code across

**The engine stays Effect. All of it, without exception.** This redo adds an rpc, so it touches engine code for
the first time, and that code is Effect by design: `store.ts`, `rpc-handlers.ts`, `tools.ts`, `index.ts` and
everything reachable only from them. An engine operation that can fail or does IO is an `Effect`; a pure total
function stays plain. Nothing in this document is a licence to remove Effect from a file that runs in the engine,
and a lane that does so has misread it.

**The browser holds no Effect.** Not `Effect`, not `ManagedRuntime`, `SubscriptionRef`, `Stream`, `Queue`, `Ref`,
`Deferred`, `PubSub`, `Schedule`, `FiberHandle`, `FiberMap`, `Scope` or `Layer`. That half is Solid and the
plugin API. This is `packages/plugins/AGENTS.md`'s existing rule, and the closed branches did achieve it — it is
the one thing about them that was not in question.

So a single lane in this work writes Effect on one side of the rpc and Solid on the other, and must keep track of
which file it is in.

## What went wrong, concretely

Each of these is from the closed branches, and each is a class rather than a one-off.

**A mechanism connected to nothing.** `change-feed.ts`'s `read` created an `AbortController` per read. Its signal
was never passed to any async work — `sinceQuery`'s `queryFn` uses TanStack Query's own `context.signal`. The
controller was only ever aborted inside `stopReading`, which cleared the handle on the same line, so
`reading !== controller` and `controller.signal.aborted` were always true together: one fact, two mechanisms, one
of them inert. Around it sat `done()`, which mutated the handle, and `const mine = …` captured before `done()`
only to survive that mutation.

**One fact in two variables.** `reading` and `readingKey` were set together and cleared together in three places.

**A fact in a `let` that something else already owned.** `player.ts` kept `let current = 0`, written from the
rrweb player's own time event, while the player already answers `readPlayback(player).currentTime`. A second,
divergeable copy of the playhead that no test could reach.

**Logic in the browser that belongs in the engine.** `change-feed.ts` defined `LATEST = Number.MAX_SAFE_INTEGER`
and passed it to `since` as a cursor, to ask "where is the head". Server-side, `store.since(room, after)` scans
every change after `after` — finding none, by construction — and returns `{changes, cursor: readSequence(room)}`.
So the browser performed a scan it knew would be empty, to read back a number `readSequence` already holds. That
function exists at `store.ts:106` and is **not in the store's returned object**, so the sentinel was a workaround
for something simply not exported.

**Error handling that erased a distinction.** `rpcChangeSource.since` caught every failure and rethrew
`canvasErrors.SINCE_FAILED`, so an abort arrived wrapped and `isCancelledError` on it was false. It only looked
correct because an unrelated `controller.signal.aborted` guard ran first.

**A lock held across an await on someone else's promise.** The sync adapter's `open()` took the mutex and then
awaited `feed.opened` inside it, so every incoming change queued behind a promise resolved elsewhere.

## The rule

**The browser holds no state it does not own.** Three owners, and every piece of state belongs to exactly one:

| owner       | holds                                           | reached by                               |
| ----------- | ----------------------------------------------- | ---------------------------------------- |
| the engine  | anything durable, and any number it can compute | an rpc that answers that question        |
| the machine | every fact a decision depends on                | its state, through the driver's accessor |
| the driver  | handles to resources that must be released      | a `let`, and nothing else                |

A driver's `let` may hold only: a timer id or its clear function; an `AbortController` **passed to real async
work**; an unsubscribe function returned by something outside our control; an instance of a third-party object
that must later be destroyed. A loop counter inside one self-contained async function is not component state.

For comparison, the references get this right at these counts: `tanstack/src/devtools-flight.tsx` has one `let`,
`terminal/src/terminal-driver.ts` has two, and opencode's `mcp-sign-in.ts` has five — three timers and two
controllers, each passed to real work. None of the three keeps a fact in a `let`.

## The questions, which replace the shapes

Every file in the diff is read against these, and the answers go in the lane's report, per file. A brief that
lists shapes produces shapes; a brief that lists questions produces answers a reviewer can check.

1. **Does this state need to exist?** For each `let`, each signal, each field: name what owns this fact. If the
   machine, the engine, or a third-party object already answers it, delete the copy and ask the owner.
2. **Is this mechanism connected to anything?** For each `AbortController`, signal, flag and guard: name the call
   it is passed to. If it is passed to nothing, it is not a mechanism, it is ceremony.
3. **Are two things checking one fact?** If two conditions are always true together, one of them goes.
4. **Could the engine answer this?** A sentinel, a magic number, a scan whose result is discarded, a loop that
   reassembles something the store could return — each is an rpc that was not added.
5. **Does a failure stay distinguishable from a cancellation, and from a miss?** Wrapping every throw in one
   error code destroys the distinction the caller needs. A miss is a value the type states; a cancellation is
   recognisable; a failure keeps its cause.
6. **What settles this wait when the owner disposes?** Every pending promise, lock and listener answers it.
7. **Is a lock held across an await on a promise someone else resolves?** Then it is not a lock, it is a queue
   with no bound.

## The eighth question, which the first draft of this document left out

8. **Does a library we already depend on do this?** Deleting a mechanism is only progress if the job it did goes
   to something better, and "better" never means hand-rolled. A `for` loop with a failure counter computing
   `base * 2 ** n` and awaiting a delay is a retry you wrote: the repo has TanStack Query, which does retry,
   backoff, jitter, deduplication and cancellation, and the rule against hand-rolling a retry, a backoff, a
   mutex or a TTL map is older than this document.

   The first rework of `change-feed.ts` fixed the state and then removed Query in favour of exactly that loop.
   That is a regression, and it happened because this document replaced a list of shapes with a list of
   questions and dropped the oldest rule along with them. Both halves are needed: ask who owns the state, **and**
   do not rebuild what a dependency already does.

   For a read a machine asked for, that means `queryClient.fetchQuery` on a named `queryOptions` factory, spread
   not inlined, with Query's own `retry` and `retryDelay`. The key is the question being asked — the room and the
   cursor — and **not** an attempt counter: with an attempt in the key every re-read mints a fresh entry and
   orphans the last, which is the only reason the first version needed to cancel by key at all. With a stable
   key, a re-read of a cursor already in flight joins that fetch instead of racing it.

   The driver then holds **one** handle, the key, and cancels with `queryClient.cancelQueries({queryKey, exact:
   true})`. It holds no `AbortController` for that read, because Query owns the signal and passes it to the
   `queryFn` — which is the honest answer to question 2 for this case.

## The engine changes this requires

**`whiteboard.position`.** `readSequence` joins the store's returned object, and the rpc contract gains
`position: {input: RoomInput, output: {cursor: Cursor}}`, handled as `Effect.orDie(store.readSequence(room))`.
The browser asks for the head by asking for the head. `LATEST` is deleted. The engine half stays Effect, as
always.

**`since` stops being two questions.** With `position` present, `since` only ever answers "what changed after
this cursor", and its `cursor` input is a real cursor.

**The change source stops flattening its errors.** `rpcChangeSource.since` lets a cancellation through as a
cancellation. Only a genuine read failure becomes `SINCE_FAILED`, with its cause.

## What is not in scope

The machines themselves. Both plugins' `*-machine.ts` files were already pure and were not touched by the closed
branches; they are the part that was right. Facts move **into** them; their existing transitions do not get
rewritten for style.

The rest of the design systems, the ui kits, and anything outside `packages/plugins/recorder/`,
`packages/plugins/whiteboard/` and the whiteboard's engine half.

## How this is reviewed

By reading every changed file end to end against the seven questions, and by rejecting any report that answers
them with a shape rather than an owner. Not by grepping for `let` at the start of a line, which is what produced
a rework brief asserting "the rest are fine, I checked each" about state it had never looked at.
