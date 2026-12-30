# An answer is values, not prose — measured

Branch `feat/an-answer-is-values-not-prose`, from `origin/main` at `9e8a0814c4`.

## What this answers, and what it does not

The claim under test was that `design_check` spends an agent's context restating, in a sentence per
departure, fields that sit in the row beside it. The maintainer's position: return values, let the
skill teach the reading. The worry: the sentence is where _what to change_ lives.

**The two-arm build comparison is held, not missing.** The maintainer runs the live controls
serially once the branches land, because the store makes concurrent runs impossible; the status of
this branch against them is reasoned-unchanged, not unknown. Two reasons it is not this branch's to
run:

1. **Arm A has not landed.** `feat/the-cta-built-with-the-tools` holds no commit against
   `origin/main` and `docs/design-the-cta-built-with-the-tools-2026-12-30.md` does not exist, so
   there is no with-prose record of the CTA section to compare a values-only run against. Half a
   comparison is not a comparison.
2. **Running arm B on this branch would corrupt arm A's store.** The design store is one file per
   plugin for the whole machine — `plugin-runtime.ts:202` puts it under the app state root and
   `host.ts:127` under the plugin id, with no worktree in the path — and every dev server that
   starts runs `carryStoredHintsForward` over it. Starting a server on this branch while arm A is
   live would refile arm A's stored `growth` and `reach` findings and delete its `bleed` ones
   mid-run, and this branch now refiles every stored `escape` away as well. That is a finding in
   itself: **a vocabulary change in one worktree rewrites every other worktree's stored findings at
   startup.** A live run needs an isolated state root, or the lanes run one at a time — which is how
   the maintainer is running them.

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

`escape` keeps its `why` in that first commit; the second one converts it.

## What the size readings alone moved

|                                                                          | hint bytes | prose             | this change cuts |                                              |
| ------------------------------------------------------------------------ | ---------- | ----------------- | ---------------- | -------------------------------------------- |
| all 280 answers                                                          | 8,251,118  | 2,562,857 (31.1%) | 862,460          | **10.5%** of the payload, 33.7% of the prose |
| heaviest answer (rev 510, region `3678:5042`, 72 departures, 180 places) | 146,942    | 65,139 (44.3%)    | 7,347            | **5.0%** of the payload, 11.3% of the prose  |

On the answer the complaint is loudest about, values-only — as far as it can go without `escape` —
moves five percent.

## Where the prose was: `escape`, now converted

`escape` was 66.3% of the prose over the whole corpus and 89% of it on the heaviest answer, and its
sentence was **not** a restatement of the row. These nine facts appeared in the sentence and in no
field, and each is now a value on `refused`:

| the sentence said                                              | the value                                         |
| -------------------------------------------------------------- | ------------------------------------------------- |
| the colour each side states                                    | `states`, `renders`                               |
| the delta E the two were compared at                           | `tolerance`                                       |
| the nearest token and how far off it is                        | `nearest {token, deltaE}`                         |
| the token the project names for what the page renders          | `rendered {token, deltaE}`                        |
| whether they agreed, departed, or were never weighed           | `agreement`                                       |
| which side could not be read as a colour                       | `unread`                                          |
| whether the theme has a palette at all                         | `tokens`                                          |
| the alpha the weighing did not read                            | `alpha`                                           |
| the token both sides name and how far apart they state it      | `bound {token, deltaE}`                           |
| why no length was named — five answers, all `nothing-nameable` | `px`, `roles`, `named`, `nearest`, `step`, `base` |

Twelve shorter readings carry what the reader met instead of a name: `word`, `spelled`, `unit`,
`unanswered`, `otherwise`, `unsized`, `two-axes`, `padding`, `unreadable`, `unread`, `unmeasured`,
`unstatable` and `other-layer`. The skill teaches all of it once in `references/check-answer.md`.

## What the whole change moves

The size readings carry no replacement; `bleed` gains `sides` and the escape gains `refused`. The
refusal bytes below are **modelled**: each is the JSON of the refusal rebuilt from the very values
the sentence it replaces was generated from, parsed back out of that sentence, with `tokens` and the
nearest distances filled at their typical width. Everything else is measured.

|                                                                          | hint bytes | prose             | values that replace it | net removed                                               |
| ------------------------------------------------------------------------ | ---------- | ----------------- | ---------------------- | --------------------------------------------------------- |
| all 280 answers                                                          | 8,251,118  | 2,562,857 (31.1%) | ~784,000               | **~1,778,800 — 21.6%** of the payload, 69.4% of the prose |
| heaviest answer (rev 510, region `3678:5042`, 72 departures, 180 places) | 146,942    | 65,139 (44.3%)    | 25,050                 | **40,089 — 27.3%** of the payload, 61.5% of the prose     |

7,504 sentences go: 5,087 `escape`, 1,663 `growth`, 591 `reach`, 163 `bleed`. The escape answer alone
loses 54% of its weight, 1,700,397 prose bytes against 779,186 of values.

Against the 5.0% the size readings moved on that answer by themselves, converting `escape` is where
the change earns its keep — which is what the first measurement predicted and why it recommended
against stopping there.

## What the sentence said that the values still do not carry

Four from the size readings, four from the escape.

1. **`reflow`: the child count.** `holds: keeps-it` says the same thing without the number, which is
   not actionable. Nothing was added for it.
2. **`setup`: how many design nodes the region holds.** `need` discriminates the two cases and the
   answer carries `region`; the count lives in `design_get`'s `accounted`.
3. **`bleed`: how far past each side.** The sentence said "by a measure this finding does not repeat",
   so it never carried it either.
4. **`growth` and `reach`: nothing.** Both sentences were functions of their own fields.
5. **The escape now carries numbers, deliberately.** The length refusal carries `px` and the colour
   refusal `states`. The escape hint held no number at any depth before, and `hint.unit.test.ts`
   asserted that; the maintainer settled it — the sentence stated the same numbers, a caller should
   not have to parse a clause for a value it can paste, and the old assertion described the old shape
   rather than a property anything relied on. The test now asserts what the row carries, the hints
   vocabulary admits a number in `painted-by.ts` and `refused.ts` rather than in one file, and
   `references/check-answer.md` says the escape is the one hint that carries a measure, which is the
   value to put behind a name and never one to write at the node.
6. **The measured difference moved.** The answer used to prepend "The design states border-width: 2px
   and the page computes 0px" to an unnameable escape's sentence. `says.observed` already carried the
   page side; the design side is now `statedPx` on the `unexpressible` row.
7. **`rendered` is a nearness, not a name.** The sentence said "a colour the project names X for",
   which meant within one delta E. The value names the nearest token within ten and carries its
   `deltaE`, so the reader applies `tolerance` rather than being told. Strictly more information,
   differently framed.
8. **The rung suffix is gone.** `refusesTheLength` appended "and the design binds this to X". Where a
   binding exists `resolveLength` answers the `bound` tier, which carries it as a value, and
   `resolveWord` already carried it in `states` — so on the escape tier that clause was reachable
   only in a degenerate form, with a blank name.

What stays prose, deliberately: the message a zod issue raises when the vocabulary cannot express a
hint at all, which is a validation failure and not a reading; the four fixed reasons a `gap` is
declined, which could be an enum and are not worth one at four; `setup.run`, which is an instruction
rather than a reading; and the two sentences a typeface answers when the probe could not read which
face drew.

## The original finding, kept for the record

Before the escape conversion, this record argued against values-only-everywhere on the ground that
the escape sentence carried facts no field held, and measured the size readings alone at 5.0% of the
heaviest answer. That argument was accepted and the conversion asked for; the facts it named are the
table above, and each is now a value. The refutation stands as a refutation of converting prose
before the values exist, not of the conversion.

## Recommendation

**Ship both.** The size readings lose a sentence that restated their own row, which is pure
maintenance cost — the three findings this week were all in that family, and the skill had already
said it correctly. The escape conversion is where the bytes are: it takes the answer's prose from
31.1% of the hint payload to under 10, and 21.6% of the whole payload goes with it.

The one judgement in it is settled: the escape refusal keeps the design's stated colour and length.
A caller closing an escape has to add a token or write a literal, and both need the number that token
would hold, so making it parse a clause for a value it can paste was the old shape's accident rather
than a property worth keeping.

## Rebases, and the one reading that was a judgement

Rebased twice. The first, onto [#1906](https://github.com/conciv-dev/conciv/pull/1906)
(`d03fd98725`), was mechanical: every conflict was an import block, resolved to main's ordering with
this branch's import deltas re-applied and `oxlint --fix` run over the result. That resolution
silently dropped one import `oxlint` cannot see — `readPaintTolerance`, which `fallow audit` caught
as an unused export on the other end — so afterwards every import main held was diffed against this
branch's: 20 specifiers are absent and all 20 are a deletion or a relocation recorded here, the
relocations being `GROWTH_WORDS` and `GrowthWord` to `hints/refused.ts` and `readRoles` and
`TokenRole` to `model/roles.ts`.

The second, onto [#1916](https://github.com/conciv-dev/conciv/pull/1916) and
[#1917](https://github.com/conciv-dev/conciv/pull/1917) (`70f83ee296`), conflicted in one hunk:
`references/rows.md`, where #1917 also rewrote the paragraph that describes a stated row's `named`
ladder.

**The reading taken: both edits stand, because they are about different clauses of one paragraph and
contend for no claim.** #1917's is the tail — an unbuilt page is a page the matcher looked over, so
every design node it states is in `unpaired` and every `accounted` row reads `unmatched`, and
`unpaired` is empty only where no pairing ran at all. This branch's is the middle — `named` answers
`unnamed` with a `refused`, the same reading `design_check` carries on an escape, read once in
`references/check-answer.md`, and the `nearest` clause says a colour past ten delta E answers a
`refused` that names no nearest colour token rather than a sentence saying so. One is about naming a
value and the other about pairing a node; they share no field and no verdict. Main's paragraph was
taken whole and the two clauses re-applied onto it, with an assertion in the resolution that #1917's
sentence survived.

## Gates to run

Nothing was run on this branch but `oxlint` and `fallow audit`. No test, typecheck or build.

- `turbo run typecheck --filter=@conciv/plugin-design-experimental`
- `turbo run test --filter=@conciv/plugin-design-experimental`

`pnpm exec oxlint .` exits 0 and `pnpm exec oxfmt .` is clean, after the rebase onto
[#1906](https://github.com/conciv-dev/conciv/pull/1906) (`d03fd98725`) and a full `oxlint --fix`,
which regenerated the import order for every file this branch touches and for the two it adds.
`fallow audit` passes with no dead code introduced.

Expected to move: `test/unit/skill-values.unit.test.ts` (field paths in both directions — 2,032
documented paths before this branch, 2,452 after; 218 choices before, 270 after, both over their
floors, checked by replaying the markdown side of its index); the hint-kind tests for `growth`,
`reach`, `reflow`, `bleed` and `layout`; `paint-hints`, `stroke-hints`, `ladder-resolver`,
`role-of-a-property`, `bound-variable`, `pad-hints`, `hint`, `check`, `verdict` and `tools`, each
converted from asserting a sentence to asserting the values it was generated from;
`test/it/design-sources.it.test.ts`, `test/it/stored-hint-shapes.it.test.ts` (which now files an
escape with a sentence and proves the sweep refiles it away) and `test/unit/stored-answers.unit.test.ts`,
whose statement invariant reads 244 of its 250 corpus rows, the 6 it cannot read being the `bleed`
findings filed under the `edge` this branch replaced; and `test/e2e/pricing-journeys.e2e.test.ts`.

The numeric assertions in `ladder-resolver.unit.test.ts` were derived by reading
`nearestToken` and `stepOfTheScale` rather than by running them — `off`, `step` and `px` are the
values most likely to need a correction on the first green run.

No changeset: the package is private.

**Do not start a dev server on this branch.** Its startup sweep rewrites the store every lane shares,
and this branch refiles every stored `escape` and `bleed` finding away.
