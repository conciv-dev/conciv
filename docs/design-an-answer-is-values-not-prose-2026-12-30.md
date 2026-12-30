# An answer is values, not prose — measured

Branch `feat/an-answer-is-values-not-prose`, from `origin/main` at `9e8a0814c4`.

## What this answers, and what it does not

The claim under test was that `design_check` spends an agent's context restating, in a sentence per
departure, fields that sit in the row beside it. The maintainer's position: return values, let the
skill teach the reading. The worry: the sentence is where _what to change_ lives.

**The two-arm build comparison was not run.** Two reasons, both outside this branch:

1. **Arm A has not landed.** `feat/the-cta-built-with-the-tools` holds no commit against
   `origin/main` and `docs/design-the-cta-built-with-the-tools-2026-12-30.md` does not exist, so
   there is no with-prose record of the CTA section to compare a values-only run against. Half a
   comparison is not a comparison.
2. **Running arm B on this branch would corrupt arm A's store.** The design store is one file per
   plugin for the whole machine — `plugin-runtime.ts:202` puts it under the app state root and
   `host.ts:127` under the plugin id, with no worktree in the path — and every dev server that
   starts runs `carryStoredHintsForward` over it. Starting a server on this branch while arm A is
   live would refile arm A's stored `growth` and `reach` findings and delete its `bleed` ones
   mid-run. That is a finding in itself: **a vocabulary change in one worktree rewrites every other
   worktree's stored findings at startup.** Arm B needs an isolated state root, or arm A finished
   first.

What was measured instead is the thing the arms were to produce a sample of: the characters a check
answer spends on prose, over every answer the store already holds.

## The corpus, and its cutoff

Read from a `sqlite3 .backup` copy of the live store, bounded at **revision ≤ 1030** — the newest
revision the store held when this measurement began. Another run was writing throughout: the store
reached revision 1041 and 15,272 findings within the hour. Every number below reproduces on a fresh
backup at that cutoff.

At the cutoff: **15,183 findings across 280 answers** (one answer is one revision × region),
9 departures on average, 75 at the most, and 13 answers over 40 departures — so the brief's "a check
reporting 40 departures" is a real shape, not a worst case.

A check answer carries each hint three times over: once in `departures[]`, once in
`readings[].cause.states`, and once per place in `readings[].seen[].hint`. The store holds all three,
so the bytes below are what those positions cost. They are a **floor**: `intervals[].hints` repeats
every hint per width interval and the store does not keep it.

|                           | bytes     | share     |
| ------------------------- | --------- | --------- |
| hint bodies in the answer | 8,251,118 |           |
| of which prose (`why`)    | 2,562,857 | **31.1%** |

Per kind, over the same positions:

| kind                        | prose bytes | share of all prose | bytes per sentence |
| --------------------------- | ----------- | ------------------ | ------------------ |
| `escape`                    | 1,700,397   | 66.3%              | 291                |
| `growth`                    | 632,162     | 24.7%              | 386                |
| `reach`                     | 214,096     | 8.4%               | 375                |
| `bleed`                     | 16,202      | 0.6%               | 99                 |
| `square`, `reflow`, `setup` | 0           | —                  | never filed        |

The brief's "~400 characters for one `growth` sentence" is right: 386.

## What was built

`why` is dropped from the five size and layout readings whose sentence is a function of the fields
beside it — `growth`, `reach`, `square`, `reflow`, `bleed` — and from `setup`, whose `need` and `run`
already say what to do. `bleed`'s `edge`, which coarsened four sides into one axis, becomes `sides`,
so the one fact its sentence held that no field did is a value. The verdict still compares the two
axes and is unchanged.

The skill teaches those readings once, in `references/check-answer.md`, in 2,008 characters —
against 386 per `growth` departure. `SKILL.md` and `references/absences.md` already taught the
`discriminates` reading before this change; that prose was already redundant with them.

A stored hint is carried forward past a dropped field: `carriedForward` keeps only what the kind
still reads, and the startup sweep finds rows that still hold one. `bleed` rows filed under `edge`
cannot be carried — an axis does not name its sides — so the sweep refiles them away as it does a
dropped kind. That costs 6 rows in the test corpus and 80 in the live store, all re-derived on the
next check of their regions.

`escape` keeps its `why`. See below.

## What the change actually moves

|                                                                          | hint bytes | prose             | this change cuts |                                              |
| ------------------------------------------------------------------------ | ---------- | ----------------- | ---------------- | -------------------------------------------- |
| all 280 answers                                                          | 8,251,118  | 2,562,857 (31.1%) | 862,460          | **10.5%** of the payload, 33.7% of the prose |
| heaviest answer (rev 510, region `3678:5042`, 72 departures, 180 places) | 146,942    | 65,139 (44.3%)    | 7,347            | **5.0%** of the payload, 11.3% of the prose  |

On the answer the complaint is loudest about, values-only — as far as it can go without `escape` —
moves five percent.

## Where the prose is: `escape`

`escape` is 66.3% of the prose over the whole corpus and 89% of it on the heaviest answer, and its
sentence is **not** a restatement of the row. These facts appear in the sentence and in no field of
the hint:

- **the colour each side states.** `states` and `built` name the _variable_ each side authored, never
  the value. `#f3f4f6` and `oklch(0.97 0 0)` exist only in the sentence; `departure.renders` holds
  the page value, and only when a departure was established.
- **the tolerance the two were compared at.** 3.5 delta E where the design binds a variable, 1
  otherwise. Derivable from a `bound` field that does not exist.
- **the nearest token the project names and how far off it is.** `--secondary at 1.1 delta E` is the
  instruction — the thing to write — and it is prose only.
- **whether the two agreed, departed, or were never weighed.** `agrees` and `unstated` both come back
  as `departure: null`, so the row cannot tell "the same colour within tolerance" from "the page was
  not read".
- **which of the two sides could not be read as a colour at all**, and **the alpha neither side was
  weighed on**.
- **why no length was named**: off the fitted base, off the nearest token, nearest token further than
  one step of its scale, tokens that state no length, or no token of that role at all. Five different
  answers, all `nothing-nameable`.

Converting `escape` means adding roughly nine values first — `agreement`, the two stated values,
`tolerance`, `bound`, `nearest {token, deltaE}`, `alpha`, and a reason code for the length ladder —
across `hint-reader.ts` and `ladder-resolver.ts`. It is a separate change, and it is the one that
would actually move the number.

## What the sentence said that the values now do not carry

Four cases. Three are negligible; one is a real loss.

1. **`reflow`: the child count.** "every one of the 7 children still keeps the smallest width the
   design states for one" — `holds: keeps-it` says the same thing without the 7. The count is not
   actionable; nothing was added for it.
2. **`setup`: the region key and how many design nodes it holds.** The answer already carries
   `region`, and `need` discriminates the two cases. The count of nodes under the region is lost
   here; `design_get`'s `accounted` has it.
3. **`bleed`: how far past each side.** The sentence said "by a measure this finding does not repeat",
   so it never carried it either. The delta's `observed` carries it on an honoured reading and not on
   a violated one — unchanged by this.
4. **`growth` and `reach`: nothing.** Both sentences were functions of `axis`, `states`, `builds`,
   `discriminates`, `pads` and `step` alone. This is the case for the maintainer's position, and the
   repo's own history is the evidence: [#1798](https://github.com/conciv-dev/conciv/pull/1798) and
   [#1814](https://github.com/conciv-dev/conciv/pull/1814) each _added the `discriminates` field_ and
   then had to write the sentence to match, and
   [#1910](https://github.com/conciv-dev/conciv/pull/1910) was the sentence alone being untrue — it
   promised "the reading beside this one says which of those terms differs" when no such reading was
   ever minted. The field was the fix. The sentence was the thing that then needed fixing again, and
   the skill had already said it correctly.

## Recommendation

**Ship it for the size readings. Do not stop here, and do not ship values-only for `escape` without
the values first.**

The three findings this week were all in the kinds where the sentence restated the row, which is
exactly where the sentence cannot be true independently of the fields and is therefore pure
maintenance cost. Removing it there is strictly right and costs nothing an agent could use.

But it buys 5% of the heaviest answer. The 16 KB the brief set out to move is two-thirds `escape`,
and `escape`'s sentence is the only place the tool says which token to write and how far off it is.
Dropping that prose before those values exist would make the tool materially harder to build with —
that is the refutation, and it is a refutation of values-only-everywhere, not of values-not-prose.

## Gates to run

Nothing was run on this branch — no test, typecheck, build, lint or quality.

- `turbo run typecheck --filter=@conciv/plugin-design-experimental`
- `turbo run test --filter=@conciv/plugin-design-experimental`
- `pnpm lint` and `pnpm format`

Expected to move: `test/unit/skill-values.unit.test.ts` (field paths in both directions — 2,032
documented paths before, 2,028 after; 218 choices before, 222 after, both still over their floors,
checked by replaying the markdown side of its index), the hint-kind tests for `growth`, `reach`,
`reflow`, `bleed` and `layout`, `test/unit/tools.unit.test.ts`, `test/it/stored-hint-shapes.it.test.ts`
and `test/unit/stored-answers.unit.test.ts`, whose statement invariant now reads 244 of its 250 rows:
the 6 it cannot read are the corpus's `bleed` findings, filed under the `edge` this change replaced.

No changeset: the package is private.

**Do not start a dev server on this branch while another design run is live.** Its startup sweep
rewrites the shared store.
