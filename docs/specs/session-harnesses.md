# One table links a conciv session to all its harness sessions

Spec for CONCIV-176. Written 2026-12-22 against main `aa311a1d74` plus PR #1640.
Destination in the repo: `docs/specs/session-harnesses.md` (committed by the implementing branch).

## The defect, stated as a defect

A conciv session is a chat. Its id is stable for life, and the harness behind it is swappable:
`switchRowHarness` (`backend-defaults/src/engine/sessions/session-rows.ts:332`) updates the row _by_
`sessions.id`, so the chat keeps its identity, history and title. That is correct and stays.

What is wrong is that the harness pair lives as two columns ON that row:

    harness_kind            text not null
    harness_session_id      text
    unique (harness_kind, cwd, harness_session_id)   -- backend-app-api/src/core/session/sql.ts:27

Those columns mean "the harness this chat is on RIGHT NOW". The unique index over them is not an identity —
it is a REVERSE LOOKUP: given a harness thread, which conciv session owns it? `rowByNativeRef`
(`session-rows.ts:101-112`) is its only reader.

So the lookup key is defined over mutable columns. A switch overwrites them and appends the outgoing pair to
a JSON array under `conciv.session.earlierNatives` (`session-rows.ts:347-358`) in a
`(namespace, key, value_json)` table with no index into it. After one switch, yesterday's Codex thread can no
longer find the chat it belongs to; `rowByNativeRef` simply misses.

Everything else in CONCIV-176 — unsearchable past sessions, two agents colliding on one session — is a
symptom of that one shape.

## Two lifecycles, one pair of columns

They must not share overwrite semantics:

- A **user's chat** (`origin: 'chat'`) changes harness over its life. That is the switch path.
- An **outside agent's row** (`origin: 'agent'`, minted by `ensureAgentRow`) never switches. Its kind is the
  agent's own identity: a Codex conversation does not become a Claude one. PR #1640 / CONCIV-235 fixes which
  kind is stored there (it was the engine's); that fix is right about the value and temporary about its home.

## The table

    session_harnesses
      session_id          text not null  references sessions(id) on delete cascade
      harness_kind        text not null
      harness_session_id  text not null
      cwd                 text not null
      created_at          integer not null
      ended_at            integer            -- null for the current one
      unique (harness_kind, cwd, harness_session_id)
      unique (session_id) where ended_at is null   -- at most one open harness session per chat
      index  (session_id)

The unique key is the same triple as today, but it now lives on an INSERT-ONLY row rather than on a mutable
column of `sessions`. Nothing is ever overwritten: a switch stamps `ended_at` on the outgoing row and inserts
a new one. A lookup over current and past harness sessions is one indexed query.

`sessions.harness_session_id` goes. `sessions.harness_kind` stays, for the reason decided above.

## Decided 2026-12-22: `sessions.harness_kind` STAYS

The maintainer delegated this. The answer is not the small-diff one, and my first recommendation (drop it) was
wrong.

Deriving the current harness from `session_harnesses` is impossible, not merely expensive. A chat has a
harness BEFORE any harness session exists:

- `ensureRow` (`session-rows.ts:184-188`) creates a chat with `harnessKind` set and `harnessSessionId: null`.
- `mintExternalRow` (`:274-279`) does the same.
- `switchRowHarness` (`:358`) sets the new kind with `harnessSessionId: null`, so the gap reopens after every
  switch until the new harness starts a thread.

A derived read would have no row to read in exactly those moments, including for every newly created chat.

So the column is not a denormalisation of the table. They are two different facts, and both are needed:

| Fact                               | Home                    | Nature                                                 |
| ---------------------------------- | ----------------------- | ------------------------------------------------------ |
| the harness this chat is SET TO    | `sessions.harness_kind` | chosen by a person; exists with no thread behind it    |
| the harness sessions that HAPPENED | `session_harnesses`     | insert-only history; each points at a stable conciv id |

**The invariant, held by the database rather than by discipline:** a session has at most one OPEN harness
session, and while one exists its kind equals `sessions.harness_kind`. The first half is a partial unique
index; the second is asserted in the test that covers a switch.

`sessions.harness_session_id` still goes — that one IS a denormalisation, and it is the mutable half of the
broken lookup key.

## Migration

- Create the table.
- For every `sessions` row with a non-null `harness_session_id`: insert one row, `ended_at` null,
  `created_at` from the session's `created_at`.
- For every `conciv.session.earlierNatives` entry: insert one row per `{harnessKind, nativeId}`, `ended_at`
  set (the exact instant is unknown — use the session's `updated_at`, and say so in the migration, rather
  than inventing a timestamp that looks precise).
- The `cwd` for an earlier entry is not recorded today. Use the session's current `cwd` and accept it may be
  wrong for a chat that moved; note it rather than hiding it.
- Delete the `earlierNatives` namespace rows once carried over.
- Migrations are generated, not hand-written: `packages/backend-defaults` → `pnpm gen-migrations`
  (`src/scripts/gen-migrations.ts`), with `drizzle.config.ts` already listing `core/session/sql` among the
  plugin-host tables.

## Call sites that change shape

- `ensureAgentRow` — find-or-create against the new table, keyed by the CALLER's kind (#1640 carries the
  plumbing that gets the caller's kind to it).
- `rowByNativeRef` — one indexed select over the new table, current and past alike.
- `switchRowHarness` — stamp `ended_at`, insert the new row. The `earlierNatives` blob and
  `EarlierNativesSchema` go.
- `claimNativeRow`, `mintExternalRow` — insert the session row and its first harness row together, in the
  transaction that already exists.

## Done when

- Switching a session's harness keeps the OLD harness session findable through the table, proven by a test
  that switches and then resolves the old thread id back to the same conciv session.
- An outside agent's calls, matched by its own harness session id, land in one conciv session per agent
  conversation; a Codex and a Claude agent with the SAME thread id get two different conciv sessions.
- The migration carries over every existing `harness_session_id` and every `earlierNatives` entry, proven by
  a migration test over a database holding both.
- No reader of `conciv.session.earlierNatives` remains.

## Explicitly out of scope

- `chat_runs.harness_id` gaining a harness session id (`db/run-schema.ts:12`). Separate issue.
- The hub's fallback of minting a random UUID per process when a harness exposes no session id
  (`cli/src/hub.ts:134-137`). That is upstream of storage and changes which id arrives, not where it is kept.
