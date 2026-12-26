# The backend is Effect

The engine is half-migrated. Both styles are live in one package, and the boundary between them is where
failures, cancellation and cleanup go missing. This says what finished looks like, what the rules are, and
what is deliberately left out.

## Why this is worth doing

Three things promises cannot express, each of which the engine currently needs and does not have.

**A failure with a name.** `Effect.promise` lifts a promise with no catch, so a rejection becomes a
_defect_: no code, no `why`, no `fix`, and it bypasses the typed error channel the rpc contract declares.
The caller is told nothing it can act on.

**Cleanup that runs.** A `try/finally` only runs if control reaches the `finally`. Promises have no
cancellation, so "stop this work and release what it holds" is unexpressible — the work runs on
unobserved and its resources are freed late or never. A `Scope` finalizer runs on success, on failure
**and on interruption**, in reverse order, guaranteed.

**Supervision.** `Promise.all` has no cancellation at all: on first rejection its siblings run to
completion with nobody listening. Structured concurrency interrupts them with their parent.

A conversion that delivers none of these has moved types around and lost information. That is the bar.

## Scope

**In**: `backend-defaults`, `backend-app-api`, `backend`, `backend-plugin-api`, `harness`, `serve`,
`home`.

`backend-plugin-api` matters more than its size suggests: it is the engine half of the plugin contract, so
a promise boundary there propagates into every plugin.

**Out**: `cli` and `publish` (tooling that runs once and exits — none of the three reasons above apply),
`engine-kit` (test infrastructure), and everything frontend. The frontend's Effect usage is being removed,
so converting it is work that will be deleted.

## Rules

### Our functions become Effects

The destination is Effect and generators end to end: no promise visible above the one adapter that owns a
foreign API.

`Effect.tryPromise` is a **waypoint, not the destination**. It stops a rejection becoming a defect, but
the thing inside is still a promise and the boundary is still there. A `tryPromise` around one of our own
functions means that function is not converted yet.

A lift is correct only for a foreign API with no Effect-native option, and it lives **once** inside the
service that owns that API, never at a call site in business logic.

Where an Effect-native equivalent is already a dependency, use it rather than lifting:
`@effect/sql-sqlite-node` for SQLite, `@effect/platform-node` for fs, http and command — by subpath, never
the bare barrel, which drags in ~770 modules and lint refuses it.

### No generic lift helper

A helper like

```ts
export function attempt<A>(operation: string, run: (signal: AbortSignal) => PromiseLike<A>) {
  return Effect.tryPromise({try: run, catch: operationFailed(operation)})
}
```

is rejected. It was tried, reached 57 call sites, and is why the first draft of this work reported
`Effect.promise 73 → 1` while the real count was unchanged.

It fails three ways: it makes wrapping cheaper than converting, so the boundary never goes away; it
funnels every failure into one catch-all (`OPERATION_FAILED`, "the engine could not ${operation}"), which
is a shrug with a status attached; and it **hides the metric** — `grep Effect.tryPromise` answers 16 while
the truth is 73.

### Errors are catalogued

Every failure is a `defineErrorCatalog` entry with its own `message`, `why` and `fix`. Never a bare
`Error`, never a string, never a rethrown vendor error — a drizzle or node failure is wrapped in a catalog
error whose cause is the original, via `causeFrom`.

A failure a caller can act on is also declared on the contract's `.errors(...)`. A 500 the caller cannot
branch on is catalogued but **not** declared — the existing `MODELS_NOT_LISTED` / `LOGIN_NOT_CHECKED`
convention.

A failure and a miss are different values. Never `Effect.orElseSucceed(() => null)` over a store read:
that makes "no row for this" and "the store is broken" the same answer.

### Spans and logs

Work worth timing is `Effect.fn('<family>.<name>')`, not a bare `Effect.gen`. Extend the families already
in use — `core`, `SessionInbox`, `Job`, `InstructionState`, `Tab`, `settings` — rather than starting new
ones.

Log through `Log` from `@internal/log`, message as a sentence, fields as the second argument, per
`docs/agents/logging.md`. Log where the code gives up or falls back, not on the happy path. Count repeated
events once per call: a per-row line once produced 382,000 unhandled errors in a single test run.

The test: can a reader of the engine's logs see **why** a call failed and **where**, with a code they can
look up?

### Services own their resources, and scopes own their lifetimes

A service that acquires anything is built with `Layer.scoped`, not `Layer.effect`. `Layer.effect` builds a
service with no scope, so a service holding a socket, a watcher, a db handle or a forked fiber has nowhere
to put its finalizer — the cleanup-cannot-run problem one level up.

Today there are 98 `Layer` uses, 27 `Layer.effect` and **zero** `Layer.scoped`.

This is not separable from the cleanup rule below. `Effect.acquireRelease` requires a `Scope` in context,
so a resource held by a service built with `Layer.effect` cannot be released properly no matter how the
function around it is written. Converting a function without giving its service a scope moves the leak
rather than fixing it.

Concretely: `quickjs-worker.ts` closes `task.port` in a `finally`, which does not run when the call is
cancelled. Fixing it needs `acquireRelease`, which needs a scope, which needs the service that owns the
worker to be `Layer.scoped`. That chain is the work, not three separate pieces of work.

A service is declared with `Context.Service<Interface>('@conciv/Name')` and resolved with `yield*`, which
is already the pattern in 96 places — this extends it rather than introducing it.

### Cleanup

A converted function that holds anything — a file handle, a socket, a db transaction, a timer, a child
process, a subscription, a lock — releases it through `Effect.acquireRelease` or `Scope.addFinalizer`, not
a `finally`.

Where the old code had a `finally`, ask what happens if the caller gives up halfway. If the answer is "it
never runs", that is a leak this migration is in a position to fix.

Work forked with no owner gets `forkScoped` under the scope that owns its lifetime, so it dies with its
parent instead of outliving it.

### Concurrency is behaviour

`Effect.all(..., {concurrency})` is the corner of Effect that resembles `Promise.all`; it is not the
model. The model is fibers with parents, scopes that own them, and interruption that propagates.

Preserve **observable** behaviour — ordering, and parallelism the caller needs for speed. Do not preserve
promise-era plumbing that existed only because promises lack fibers and scopes: hand-tracked forks become
`forkScoped`, a resolve-callback handshake becomes `Deferred`, polling becomes `Schedule`, chunking
becomes `Stream` with its own concurrency and backpressure, a boolean guard becomes `Semaphore`.

Converting a parallel combinator to a sequential one, or the reverse, is a behaviour change and must be
stated, never silent.

### `*-machine.ts` stays pure

A machine implements `Machine<In, Out>` — `(input, previous) => output`, synchronous, no Effect and no IO.
That purity is what makes a decision replayable against a recorded input. IO goes around a machine, never
inside it.

## The invariant that makes size safe

**No hand-written test changes.** Not one line. This migrates how code is expressed, not what it does, so
every existing test passing untouched is the proof that behaviour held — and that proof does not weaken as
the diff grows, the way human review does.

Wanting to edit a test means the conversion changed behaviour and the test is saying so. Fix the
conversion. This is not theoretical: it has already caught a real bug, where a converted function returned
an Effect its caller never yielded, and the caller received the Effect object instead of resolved values.

**One narrow exception**, and it is explicit: a test asserting _structure this migration deliberately
changed_ — span parentage, log unit shape — may be updated. Each such change is its own commit, naming
what was asserted before, what the code does now, and why the new shape is **correct** rather than merely
different. "The migration changed it" is not a reason; "endAllRuns now runs in the chat plane's scope
because the plane owns the runs it started, so its span is a child of `ChatPlane`" is. If that sentence
cannot be written, the code is wrong, not the test.

The exception never covers a value, a count, an error message, an ordering or a user-visible outcome —
those are behaviour. And it never licenses weakening: assert the new structure with the same precision,
never a wildcard parent or a loosened `contains`.

Generated `tsnapi` `__snapshots__` are exempt and may move — a signature going `Promise<T>` →
`Effect<T, E>` legitimately changes the recorded API shape. Regenerate them, never hand-edit.

Two things a green suite cannot catch, so they are reviewed by hand every time: a `Promise.all` silently
serialised, and a finalizer that does not run under interruption.

## The chat turn is a known boundary

The chat engine runs on `@tanstack/ai`, which is promise-shaped. `@tanstack/ai-effect` is not a dependency
of this repo. That is why `src/ai/` holds a cluster of the remaining `try/finally` blocks —
`chat-server.ts`, `delivery.ts`, `run-guard.ts`, `quickjs-worker.ts`, `quickjs-thread.ts`, `code-mode.ts`,
`spans.ts`: the code is promise-shaped because the library beneath it is.

Convert the code _around_ it — the engine's own functions, the resources those files hold, the QuickJS
pool and worker ports — and keep the lift at the library call itself, in one adapter. Do not attempt the
library swap here: moving the turn onto `@tanstack/ai-effect`'s `AI.chat` is its own piece of work, and
doing it inside this migration would mean two hard things failing together.

With `@tanstack/ai` and spawned CLI processes in `harness`, that is close to the whole list of genuinely
foreign boundaries. Everything else is ours.

## Sequencing

1. Every `Effect.promise` becomes typed or, better, disappears because its function is converted.
2. `async function` → Effect, package by package, smallest first: `serve`, `home`, `backend-app-api`,
   `backend-plugin-api`, then `harness`, then `backend-defaults`.
3. The `try/finally` sweep: all 19 in `backend-defaults` and `backend-app-api`.
4. Remaining lifts audited one by one — ours or foreign, and each foreign one confined to its adapter.

## Deliberately not in this work

Nothing, as it turns out.

Two things were excluded here and both exclusions were wrong.

**`Layer.scoped`** was deferred to a later PR, which was incoherent: `acquireRelease` needs a scope, so
deferring it means deferring the cleanup this migration exists for. It is in scope — see "Services own
their resources".

**The database** was named as its own migration on the strength of growth #101's title rather than the
code. The opposite is true: it is the root of the rest, and it is in scope.

`db/connection.ts` already builds an `@effect/sql-sqlite-node` `SqliteClient`, and `openDb` is already a
scoped Effect — one serialised connection, WAL, migrating under `BEGIN EXCLUSIVE`. Drizzle only builds
statements. And then line 20 says:

```ts
readonly run: <A, E>(query: Effect.Effect<A, E>) => Promise<A>
```

`RowStore.run` takes an **Effect** and returns a **Promise**. The query is already an Effect and is
deliberately downgraded so promise-world callers can `await` it — an Effect-to-promise adapter at the
very bottom of the engine, with 41 call sites.

This is why so much above it looks like a promise boundary. Those are not foreign boundaries: they are
our own Effects thrown away and reconstituted. Make `run` return its Effect, and most of the lifts above
dissolve on their own. Do this before auditing the remaining lifts.

## Gates

The lane runs: typecheck, `turbo run build --filter=<pkg>`, `pnpm lint` at **zero findings** (every rule
is an error), `format:fix` then `format`, and `fallow audit` before committing.

The lane never runs tests, and never reads a test to decide whether a change is correct. The orchestrator
runs the full affected suite after merge. No scratch files in the repo.

## Build before testing, every time

A worktree's `dist` is not the branch's code. Three separate "regressions" in this migration were stale or
partial builds:

- `@conciv/ui-kit-system` failed with `ERR_MODULE_NOT_FOUND` for
  `backend-plugin-api/dist/effect/plugin.js` — the source was intact, that directory had simply never been
  built there.
- `@conciv/backend` had no `dist` at all in one worktree, and
  `turbo run build --filter=@conciv/cli...` does not reach it.
- The CLI's own build is `tsdown && chmod +x dist/bin.js && node dist/commands-json.js`. Running bare
  `tsdown` silently produces a dist whose `commands.json` is stale, so help output loses commands and
  integration tests fail for a reason that has nothing to do with the change.

So: `turbo run build --filter='...[origin/main]'` first, then the suite. A red test on an unbuilt tree
tells you nothing, and it costs an hour to find that out.

## Operational notes

A codex lane in a git worktree **cannot commit**: the worktree's `.git` is a file pointing into the parent
repo, outside a `workspace-write` sandbox. It commits against private git metadata and writes a bundle;
recover with `git bundle verify` then `git fetch <bundle> <branch>:refs/heads/<name>`. `fallow` fails there
for the same reason.
