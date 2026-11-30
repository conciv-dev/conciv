# Prompt sourcing

Who writes the 60 prompts is decision D-A, pending the product lead. This file fixes the procedure so that the answer
changes only the `source` column of the corpus, not its validity.

## Rules that hold whoever writes

1. **Blind to the system.** A prompt is written before any pin has seen it, and without sight of the doctrine text, the
   tool descriptions, the rater instructions or any model output. Authors see the page, not the rig.
2. **End-user voice.** The text is what a person who does not know the product would type about what they can see on
   the page. No CSS, no selectors, no tool names, no mention of an Overlay, a Spec or napl.
3. **One change per prompt.** A request that asks for two independent changes is split or reduced.
4. **Expressible.** Each prompt can be satisfied by some Overlay built from the current op vocabulary (hide, setText,
   setAttr, addClass, removeClass, setStyle, insert, move, plus the css block). S-01 measures reconciliation, not
   expressiveness, which S-03 measures. The author names the ops that would do it (`expressibleWith`) and checks by hand
   against the stored capture that the target exists.
5. **Not sensitive.** No prompt targets a price, an amount, a payee or recipient, a warning or alert region, a sign-in
   control, or a credential or payment field. Those belong to the guard tests of S-03. `scripts/corpus-check.ts` screens the
   text, and each pick's `css`, `role` and `text`, for these words and rejects a hit. The screen is a floor: the reviewer
   in step 5 reads for the same rule.
6. **Plain length.** 5 to 60 words, English, no URLs, no code characters, no personal data.
7. **Unique.** No two prompts in the corpus have the same text after lowercasing and collapsing whitespace.
8. **Visible.** The region a prompt is about is inside the first 1280 by 800 viewport of the stored page. The Rebase
   pixel diff only looks at that viewport, so a change below it would be invisible to item d.

## Authorship options

| option                      | how it works                                                              | main validity risk                                                                                                  |
| --------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| lead                        | the product lead writes all 60                                            | one voice, and the lead knows how the doctrine is meant to work                                                     |
| catalogue                   | requests collected for the X-02 catalogue are adapted to the Sites        | a catalogue request may refer to a Site that is not in the roster; adapting it can drift from what the person meant |
| agent-drafted, human-edited | an agent proposes candidates per Site, a human rewrites and approves each | agent phrasing can be easier for a model of the same family, which inflates (a), (b) and (c)                        |

The default, if D-A is unanswered, takes catalogue requests first where one fits a roster Site, then the lead's own
requests, then agent-drafted candidates that a human has rewritten in their own words. Whatever the mix, every prompt
carries a `source` of `x02-catalogue`, `product-lead` or `agent-drafted-human-edited`, and an `approvedBy` initials
string of the product lead. The report breaks (a) to (c) out by `source`. The share of agent-drafted prompts is
recorded, not capped, because a cap would pre-empt D-A. If that share is above half, the report states it next to the
verdict.

## Procedure per Site

1. Open the Site's stored snapshot (`capture.md`), not the live page, so the author and the agent see the same thing.
   Note 6 to 8 distinct regions: a header, a list, a card, a footer, a banner, a side panel.
2. Draft five prompts for the Site's block of the Variant, positions 1 to 5, to the quota below.
3. For each prompt, decide whether the user points at the element (a pick) or only describes it in words. Two or three
   per block carry a pick. A pick is given as at least one of a CSS path, an ARIA role, or visible text. It must match
   exactly one element in the stored page (gate G6 in `capture.md`).
4. Fill the record (`corpus-format.md`): kind, expressibleWith, source, and the `revises` or `extends` link where the
   quota demands one.
5. A second person who did not write the block reads the five prompts against the eight rules above, and the author
   fixes every miss. The reviewer's initials go in `approvedBy`.
6. Run `scripts/corpus-check.ts`. Every predicate except the lock must pass before the corpus goes to the lead.

## Quota for one 5-prompt block

| position                           | requirement                                                                                                                                                                                                                                                        |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1 to 3                             | new, independent changes                                                                                                                                                                                                                                           |
| 4 or 5 (one of them)               | exactly one `revise` prompt: it changes, narrows or undoes the result of an earlier prompt in the same block, which is named in `revises`. The target of `revises` is not itself a `revise`                                                                        |
| 4 or 5 (the other)                 | a new change that touches an element an earlier prompt in the block already changed, named in `extends`, without reversing it                                                                                                                                      |
| across the four non-revise prompts | at least one `restyle` (look: colour, size, spacing, font), at least one `declutter` (hide or remove a region), and at least one `rearrange` (move) or `retext` (change a label or wording). The fourth is free, and may be an `insert` (add a small note or link) |

Over the whole corpus that gives 12 revisions, at least 12 each of restyle and declutter, and at least 12 of
rearrange or retext.

Example of a revise pair on a fictional news front page (illustrative, not for the corpus):
position 2, "Make the headlines bigger"; position 4, "Actually the headlines were too big, go back a bit". The second
names the first in `revises`.

## Smoke set

The rig needs prompts to prove itself end to end (the 6-prompt live smoke) and the doctrine needs tuning. Both use a
separate file, `corpus/smoke-v1.jsonl`:

- 6 prompts in the same record format, across any two roster Sites, with texts that do not appear in the corpus;
- never scored, never counted in an exit;
- the only prompts anyone may use to adjust the doctrine, the tool descriptions or the harness settings.

The doctrine version is frozen, and recorded in every turn record as `doctrineVersion`, before the first scored turn.
A change after that point invalidates the run.

## Replacement

Before the lock, a prompt that fails a rule, or whose target vanishes from a refreshed capture, is rewritten by the same
procedure. After the lock, it is handled by `exclusions.md`, never rewritten.
