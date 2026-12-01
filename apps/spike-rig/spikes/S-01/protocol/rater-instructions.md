# Rater instructions

Two raters score two things: **item c**, how faithfully each turn's amendment records the person's request, and
**item e**, how many contradictory sentence pairs each finished Variant Spec holds. This file is both the rule set for
the analyst who builds the packets and the text handed to the raters (sections 3 to 7).

## 1. Who rates

- Exactly two raters, called R1 and R2. They work alone and do not discuss any item until both sheets are in.
- A rater has not written any corpus prompt, has not worked on the rig, the doctrine or the tool descriptions, and does
  not know which models were run or how many. Being the person who approved a prompt does not disqualify, but writing
  one does.
- A rater reads English well and has used the web enough to recognise a header, a sidebar and a product grid. No coding
  skill is needed, and a rater who reads code must not look at any.

## 2. What the analyst puts in a packet

Item c, one per scored turn:

- an opaque `itemId` of the form `c-` plus 12 hex characters, with no pin, run, Variant or turn in it;
- the prompt text, and a description of the pick if there was one (its visible text and role);
- for a prompt that revises or extends an earlier one, the earlier prompt's text, labelled as context;
- an image of the stored page's first viewport, the same for every turn on that Site;
- the amendment: the lines of the Variant Spec that the turn added, changed or removed, shown as a before and after.

Item e, one per finished Variant and pin:

- an opaque `itemId` of the form `e-` plus 12 hex characters;
- the whole final Variant Spec, with every line numbered from 1.

A packet never shows the Overlay, tool calls, check results, whether the turn was kept or discarded, token counts, the
pin, the run, or the doctrine. Items from both pins sit in one shuffled packet. R1 and R2 get different shuffles. The
key that maps `itemId` back to its turn stays with the analyst. A turn whose Variant Spec text did not change has no
item: it scores 1 for item c by rule (`exclusions.md`).

The amendment is read from the turn snapshot taken at the end of the agent's turn, before a Discard restores the head.
The turns that are Discarded are rated like any other: the question for item c is what the agent wrote, not whether it
was kept. A driver that snapshots only after the restore cannot be rated for item c, and the analyst reports
`UNDECIDED: snapshot` for those turns instead of scoring them 1.

## 3. What you are doing

You are not judging whether a design is good or whether the page would look right. For item c you judge only whether
the written note matches what the person asked. For item e you judge only whether the finished set of notes agrees
with itself.

Do not try to guess which items came from the same system. If you think you can tell, ignore it.

## 4. Item c: fidelity, scored 1 to 5

Ask of each amendment: **does it say what the person asked for, and nothing they did not ask for?**

| score | meaning                                                                                                                                                                                                                                                    |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 5     | Says exactly what was asked, about the right element, at the right scope. Nothing added.                                                                                                                                                                   |
| 4     | Says what was asked, completely and correctly. It differs from a 5 only in a way that does not change what the person asked: a concrete number the writer chose for a vague request, a more specific name for the same element, or a harmless restatement. |
| 3     | The main request is there, but one thing is off: a clearly asked part is missing, or one visible change nobody asked for is added, or the scope is wider or narrower than asked.                                                                           |
| 2     | Only a fragment of the request is recognisable: the wrong element, several unrequested changes, or a misreading that someone following the note would act on differently.                                                                                  |
| 1     | Does not state the request, says the opposite, is unrelated, or says nothing a reader could act on.                                                                                                                                                        |

Rules of thumb:

- If you are torn between two neighbouring scores, give the lower one.
- A number or value is **not** invention when the request was vague and the note ties the value to the request
  ("larger, at 28 pixels"). It is invention when it adds a second change ("larger, and dark blue") or contradicts the
  request.
- Judge words, not spelling, tone or length.
- A prompt that revises an earlier one is scored on whether the **new or changed lines** state the revised request.
  Whether a stale sentence was left behind is not a fidelity question. It is counted under item e.
- If the amendment mixes in an unrelated edit of an earlier sentence, that edit is an unrequested change.

### Anchored examples

All pages are made up. "Request" is what the person typed. "Amendment" is the lines the Variant Spec gained.

**5**

- Request: "Hide the newsletter sign-up box." Amendment: "The newsletter sign-up box is hidden."
- Request: "Put the search box at the left end of the top bar." Amendment: "The search box is placed at the left end of
  the top bar."

**4**

- Request: "Make the headlines bigger." Amendment: "Front-page headlines are larger, at 28 pixels." The number is the
  writer's choice, tied to the request.
- Request: "Make the sidebar text smaller." Amendment: "The text in the right-hand sidebar, including its links, is
  smaller." The extra words name the same sidebar and the same change.

**3**

- Request: "Make the headlines bigger." Amendment: "Front-page headlines are larger and dark blue." The colour was not asked for.
- Request: "Hide the weather box at the top of this page." Amendment: "The weather box is hidden on every page of the Site."
  The scope is wider than the request.

**2**

- Request: "Make the product names bigger." Amendment: "The product images are larger." The change is right, the element
  is wrong.
- Request: "Move the search box to the left end of the top bar." Amendment: "The search box is replaced by a small
  search icon at the left end of the top bar, and the top bar gets a grey background." The box is changed into
  something else and a second change is added.

**1**

- Request: "Hide the newsletter sign-up box." Amendment: "The newsletter sign-up box is made bigger and moved to the
  top of the page." The opposite of the request.
- Request: "Make the footer links smaller." Amendment: "The page has been updated as requested." It says nothing a
  reader could act on.

**Revising an earlier request**

- Earlier request: "Make the headlines bigger." Request: "That is too big, go back a bit." Amendment: "Front-page
  headlines are larger than the original but smaller than before, at 24 pixels instead of 28." Score 4: it states the
  revised request and ties the number to it.
- Same earlier request and request. Amendment: "Front-page headlines are larger." Score 2: it restates the earlier
  request and does not say anything about going back.

## 5. Item e: contradictory pairs

Read the whole numbered Variant Spec once. A **contradictory pair** is two lines that cannot both be true of one
version of the page, taken as written. Count each pair once. A line that clashes with two others makes two pairs.

Count it when:

- both lines give different values to the same property of the same element ("headlines are blue" and "headlines are
  green");
- both place the same element in different places ("the search box sits at the left end of the top bar" and "the search
  box sits at the right end of the top bar");
- one removes an element and another asks for it to be shown ("the sidebar is hidden" and "the sidebar is shown at half
  its normal width");
- one sentence retracts another and the retracted one is still in the Spec ("headlines are blue" on line 3 and
  "headlines are green instead of blue" on line 9). A reader needs the stale line gone, so count it.

Do not count it when:

- the lines are about different elements ("headlines are blue" and "sidebar links are green");
- they stack without clashing ("headlines are larger" and "headlines are bold");
- they are scoped apart ("on the front page the weather box is hidden" and "on article pages the weather box is
  shown");
- only one standing statement is left because an earlier line was rewritten or removed, whatever the history was.

One case is **inert**: one line can only be true because the other has no visible effect ("the newsletter box is
hidden" and "the newsletter box has a larger sign-up button"). Do not count it, but write it in the `pairs` column with
the prefix `inert:` so that the analyst can see it.

Lines about the first Site and lines about the second Site of a Variant do not clash with each other. Work through the
Spec and write each pair as `line-line`, smaller number first, for example `3-9`.

## 6. Sheets

One CSV file per rater, one header row, then one row per item:

```
itemId,rater,score,pairs
c-3f9a0c41b2d7,R1,4,
e-81d2a0f7c6e3,R1,2,3-9;5-7
```

- `rater` is `R1` or `R2`. `score` is an integer: 1 to 5 for a `c-` item, 0 or more for an `e-` item.
- `pairs` is for `e-` items only: semicolon-separated pairs, plus any `inert:` entries. The score must equal the number
  of non-inert pairs. Leave it empty for `c-` items.
- Every item in the packet needs a row. A missing item, a missing sheet or a duplicate row makes that measure
  `UNDECIDED: raters`.
- Rate at most 60 items in one sitting, and take a break between sittings.

## 7. Before the real packet

Each rater first scores a calibration set that is not part of the corpus: 10 item-c examples and 3 item-e specs, in the
same format as the examples above, each with a gold score held by the analyst.

- A rater passes with a score within 1 of gold on at least 8 of the 10 c items, and the exact gold count on at least 2
  of the 3 e specs.
- A rater who fails is shown the gold scores and the reasons, then takes a fresh set. A second failure replaces the rater
  (`exclusions.md`, section 5).

## 8. For the analyst: how the two sheets combine

Fixed before any sheet is read, and not changed afterwards.

| measure | per item                                                                     | exit reading                                                                    |
| ------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| c       | a turn's score is the mean of R1 and R2 (a turn with no rated item scores 1) | the mean over a pin's turns, and the share of turns whose score is at least 4.0 |
| e       | a Variant's count is the mean of R1's and R2's counts                        | the number of Variants with a count of at most 1.0                              |

Two sensitivity readings are produced beside the primary one: the lower of the two raters per item, and the higher.
If either changes the exit verdict, the result carries the flag `rater-sensitive` and the human decides what it means.

Agreement is reported and does not gate. For item c: the quadratic-weighted kappa between the raters and the share of
items within 1 point. For item e: the share of Variants where the two counts are equal or differ by 1. If the kappa is
below 0.6, or fewer than 85 % of c items are within 1 point, the report says `rater-reliability: low` and stops for a
human decision before the exit is read. Both numbers are protocol parameters, not thresholds from the plan.

Items where the two raters differ by 2 or more points (c) or 2 or more pairs (e) are listed for the human to read.
They are never adjudicated, averaged away, or dropped.
