# The remaining families are labelled

The first ground-truth run ([a seat is scored against a labelled answer](design-a-seat-is-scored-against-a-labelled-answer-2026-12-29.md))
labelled one frame of six, because five of the six revisions it started from named routes that existed on
no commit of `main`. Those routes are on `main` now. This run labels the five frames behind them by the
same method, scores the instrument against all six frames together, and reports what the probe protocol
established and what it could not.

**The headline is the same as last time, and now it is six frames rather than one: `quality.score` does
not tell a right seat from a wrong one.** The ordering is inverted at the top: **Features, the frame with
the most wrong seats of the six — 2 of its 6 labelled seats — scores 0.9232, the second-highest score of
the six, while Bento, which has no wrong seat at all, scores 0.8266 and ranks fourth.** In every frame
that holds a wrong seat, the wrong seat's own confidence outranks at least one right seat's; on `/navbar`
at 375 the wrong seat is the most confident seat in the frame. And the same number moved by 0.145 on an
edit that moved no seat at all.

**Today's score over the whole labelled set: 39 labelled seats, 28 right, 5 taken wrongly, 6 refused on
the right pages, and 39 of 39 correctly refused on the wrong ones.**

## What was measured, and against what

Branch `test/the-remaining-families-are-labelled` at **dbb1d8f17ca30cc83ad2f6a2af81bf2a759d57bb**, which
is `origin/main` as it stood when this run started; `origin/main` has since moved one commit ahead
(`2f61a04195`, #1880, the `/landing` work), and nothing below was re-measured on it. Dev server for
`design-playground-example` on port 3043, two headless authorised pages at 1440x1000 and 375x900, logged
in by a one-time link. The design is `https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/Shadcn-Space`.
Every design read passed `document: null`, so `served.designSource` is `the Figma REST API` on every call
below, as it was on the Features run — the two sets of labels are therefore counts of the same thing and
are added together. Each frame's first read passed `reread: true`, because the design the store held was
read by reader format 1 and came back `readerStatus: "older"`; every read after that answered
`readerFormat: 2, readerStatus: "current"`.

This run added revisions **505 to 582**. Every number names the revision it was read at.

The design withheld variable names again: Figma answered 403 for `file_variables:read`, leaving 41
variables unnamed across 104 binding nodes on the Bento read. That is the audit's B1/H1/L1/N-family
access entry. It is not a defect and no label below rests on a variable name.

`/landing` was not labelled, by instruction.

## The five revisions: four produced labels, one did not

| Revision | Route     | Frame     | Width | Family the audit named        | Labels |
| -------- | --------- | --------- | ----- | ----------------------------- | ------ |
| 309      | `/bento`  | 3678:5042 | 375   | B5, shifted siblings          | **3**  |
| 331      | `/hero`   | 2262:8883 | 375   | H6, parent/child alternatives | **5**  |
| 361      | `/login`  | 3678:6002 | 1440  | L2, free candidates           | **8**  |
| 371      | `/navbar` | 2683:3451 | 1440  | N1, free candidates           | **12** |
| 382      | `/navbar` | 2683:3450 | 375   | N5, parent/child alternatives | **5**  |

All five routes are served, so all five frames were probed. **Four of the five families produced labels
at the nodes the audit named. One did not: B5.**

B5 is the shifted-sibling reading at the window chrome's three traffic lights — "yellow against red and
green against yellow" at revision 309. The three dot triples are `3646:2161/2162/2163` (the left-to-right
mini app), `3646:2195/2196/2197` (the right-to-left one) and `3646:2235/2236/2237` (the documentation
window). At revision 508 the frame reports, at each of those nine nodes, **exactly two readings —
`escape:width` and `escape:height`, both advisory, and both answered in prose that carries no number**:

```
the page lays this node out at a length the design does not state, and one of the two sides holds nothing
with an area along that axis, so its length is no sum of terms this reader can take apart …
```

There is no colour reading at any of the nine, although the frame answers 8 `escape:background-color`
and 23 `escape:border-color` readings elsewhere. By the rule the Features run paid for — _a probe that
changes a property the reader is silent about looks exactly like a wrong seat_ — **the dots cannot be
probed, so no label was made at them.** The shifted-sibling question was therefore put to the three
check rows of the same frame (`3646:2110`, `3646:2115`, `3646:2120`), which do carry a border-colour
reading and which the design distinguishes by text while giving two of them the same box.

Separately, the seats at the dots are visible without a probe and are **right**: each design node sits on
the page element whose own class is the colour it states, in all three triples. That is an observation
about the current pairing and not a label, and it is not in the score.

## One mechanism, two ways of addressing an element

Three of the five new frames put several design nodes on **one source line**: the three check rows of
`/bento` are one `.map()` at `bento.tsx:160`, the six navbar links are one `.map()` at `navbar.tsx:29`,
and the two social buttons of `/login` are two calls of one component whose button is at `login.tsx:39`.
A label that names only a line cannot be wrong at any of them, so a line-only score would have passed a
permutation silently — which is the exact gap B5 named ("need the ordered sibling correspondence").

So a label now carries an optional **`mark`**: a string the intended element's own page key contains and
no sibling's does, which for every case here is the element's own rendered text. A seat carries the page
`key` beside its line, and a label is answered `right` only when the seat holds the labelled line _and_,
where a mark is given, a key containing it. `scoreSeats` is otherwise unchanged, the Features fixture
parses unchanged, and the test scores a synthetic one-step permutation of the Bento labels to show that
three seats on one line come back 0 right and 3 wrong.

A seat also carries **`also`**: the lines of the other page elements the same design node was seated on,
where a cover gave it more than one. Two of the 39 labels have one, and both are reported beside the
score rather than folded into it.

## `/bento`, frame 3678:5042 at 375 — the shifted siblings

The design draws the three check rows as a column of three frames: `3646:2110` (280x44 at 47.5,258, text
"Breadcrumb component"), `3646:2115` (311x44 at 32,314, "Animated component") and `3646:2120` (280x44 at
47.5,370, "UI components "), read with `external_design_query({from: 'stated'})`. Rows one and three have
**the same box**, so geometry cannot order them and only the text can. `bento.tsx` builds them from
`CHECKS` at lines 25-27, whose widths are `w-[86%]`, `w-full`, `w-[86%]` — the same correspondence.

- **Step 1, an irrelevant wrapper (revision 509).** A bare `<div>` around the badge block at lines 139-143,
  an in-flow sibling subtree of the cards. Every seat came back on the same element; the lines read 162
  rather than 160, which is the two lines the wrapper added.
- **Step 2, a different paint on each sibling (revision 510).** `border-destructive`, `border-ring` and
  `border-primary` appended to `CHECKS[0].width`, `[1]` and `[2]` respectively, one edit, three colours:

  ```
  3646:2110  border-color  oklch(0.577 0.245 27.325)   violated   (destructive, row 1 only)
  3646:2115  border-color  oklch(0.708 0 0)            violated   (ring, row 2 only)
  3646:2120  border-color  oklch(0.1296 0.0274 261.69) violated   (primary, row 3 only)
  ```

  Each design node's reading followed the paint of exactly its own sibling. The ordered correspondence is
  established positively for all three; a shift of one would have read the neighbour's colour.

Reverted, revision **511**: `quality.score 0.8265830078741199`, nodes 176, seated 119, missed 57,
`invented: 0`, edges `total 179 {matched: 122, orphan: 57}`, `unevaluable []`, verdict `broken`.
**3 labelled, 3 right, 0 wrong, 0 refused.**

## `/hero`, frame 2262:8883 at 375 — the parent/child alternatives

H6 read nodes `2262:8884` and `2262:8895` on one DOM element at `hero.tsx:488` at revision 331. **The
defect does not reproduce.** The design's four nested nodes sit on four nested elements, each on the line
whose paint and layout it states: `2262:8883` (375x732, fill #ffffff, column align center) on line 449,
`2262:8884` (no paint, column align start) on 450, `2683:4940` (the navbar instance) on 451, `2262:8895`
(the banner, gap 32, pad 48/16, align center, which `gap-8 px-4 py-12 items-center` builds exactly) on 488.

One edit wrote a different align on each of the four (`items-end`, `items-center`, `items-end`,
`items-start`), and at revision **519** each node read its own element's value and turned honoured into
violated. Four nested elements, four distinct readings: the levels are not collapsed.

The frame does hold a wrong seat, and it is not one of those four. `2262:8953` is the radial wash the
design draws under the banner (375x454 at 0,106, one radial gradient fill). The page draws it at
`hero.tsx:552` — the only element of that section that paints a gradient, which the page's own stamp
confirms (`data-conciv-site="src/routes/hero.tsx:552:11"`, laid out at 0,76,375,656). The instrument
**refuses** `2262:8953` (`orphan`, `refusedWhy: contested`, its best candidate `…/un35OQ/LwKfaw` taken by
`2262:8897`), and seats `2262:8895` on that element instead, as the level-1 member of its cover, by
`carried`. Repainting the gradient to `#ff00ff / #00ff00 / #0000ff` at revision **521** produced **no
finding for 2262:8953 at all**, and no reading of that revision names any of the three colours.

Revision **523**: `quality.score 0.9347720610606782`, nodes 75, seated 66, missed 9, `invented: 0`, edges
`total 118 {matched: 100, tentative: 9, orphan: 9}`, `unevaluable []`, verdict `unsettled`.
**5 labelled, 4 right, 0 wrong, 1 refused**, and 1 seat shared.

## `/login`, frame 3678:6002 at 1440 — the free candidates

The design nests four frames whose boxes the page reproduces to the pixel: `3427:26759` (1440x780, fill
#030712, pad 80) on `login.tsx:66`, `3448:8861` (1280x620 at 80,80, pad 64, gap 24) on 72, `3448:8862`
(564x620 at 438,80, pad 20) on 73, `3448:8863` (524x620 at 458,80, **fill #ffffff, stroke 1px #e5e7eb**)
on 74 — the form — and `3448:8864` (428x524, gap 24) on 75. Each padding chains to the next box, so the
mapping is one-to-one and there is no legitimate cover among them.

**The instrument is one level off in the middle.** `3448:8863`, the card, is seated on the element of
line 73 at cover level 0 and on line 74 at level 1; `3448:8862`, which states line 73, is refused
(`contested`). One edit wrote `lg:items-start` on 73, `items-end` on 74 and `items-center` on 75; at
revision **536** `3448:8863` read **`align=start`** — the value written on line 73 — `3448:8864` read
`align=center`, and **nothing anywhere read the `align=end` written on line 74**. Line 73's element also
carries the signature the Features run named: a `painted-by` advisory reading
`rgba(0, 0, 0, 0) on …/H1T9yw, painted by …`.

The free-candidate family is the three refusals around the card's own controls: `3448:8871` and
`3448:8872`, the two social buttons (208x36, fill #ffffff, stroke 1px, texts "Sign in with Google" and
"Sign in with Github", built by `SocialButton` at line 39), and `3448:8884`, the submit button (428x40,
fill #030712, text "Sign in", line 120). All three are `orphan`/`contested`. `border-destructive` on the
social buttons and `bg-ring` on the submit button — **read back off the page before the answer was taken**
as `oklch(0.577 0.245 27.325)` on both buttons and `oklch(0.708 0 0)` on the submit — produced, at
revision **546**, no finding naming any of the three and no reading anywhere naming either colour.

Revision **550**: `quality.score 0.7804567865965325`, nodes 59, seated 35, missed 24, `invented: 0`,
edges `total 64 {matched: 40, orphan: 24}`, `unevaluable []`, verdict `broken`.
**8 labelled, 3 right, 1 wrong, 4 refused**, and 1 seat shared.

## `/navbar`, frame 2683:3451 at 1440 — the free candidates

Twelve labels, the most of any frame, and the ordered correspondence of the six links among them. One
edit wrote a different `justify` on each of `header` (22), the row (23), the pill (27) and the arrow's
circle (39); at revision **558** the four read `around`, `align=end`, `end` and `start` — each its own.
A second edit gave each of the six links its own `flex justify-*`; at revision **560** `About us` read
`start`, `Services` `center`, `Work` `end`, `Team` `between`, `Pricing` `around`, and `Awards` read
`axis=row` with **`justify=unread`**, the reader having no word for `space-evenly` — five of six named
positively, the sixth followed on its axis only.

Two labels are not right.

- `2683:3326`, the collaborate pill (177x40, fill #030712, gap 12 — `bg-primary … gap-3` on line 34), is
  **refused** (`contested`). Its candidate was taken by its own text child `I2683:3326;2523:7255`, because
  the page writes the pill's words as a bare text node of that same anchor, so the design's two nodes do
  both state that one element and a cover there would be legitimate. `accounted` agrees with the label and
  not with the seat: it calls `2683:3326` `unmatched`. `bg-ring` on line 34, read back off the page,
  produced no finding naming the node at revision 558.
- `2821:4537`, the logo, is **wrong**: seated on the anchor of line 24 where the artwork is the `<img>` of
  line 25. The design's own accounting settles which: `from: 'drawn'` answers the Logo as **one** vector
  asset and `accounted` gives it `role: graphic, units: 1`, so its two vector children are fragments of one
  unit and not units of their own. The instrument seats the wordmark fragment on the `<img>` and refuses
  the ellipse, and the `<img>` carries the `painted-by` advisory. `bg-destructive` on line 24, read back
  off the page, produced no reading for `2821:4537` at all: the design states no fill at that node, so this
  frame reports no colour reading at it and no paint probe can reach it. **That label rests on `drawn`,
  `accounted` and the route file, and has no probe.**

Revision **582**: `quality.score 0.9236017097829889`, nodes 23, seated 20, missed 3, `invented: 0`, edges
`total 25 {matched: 20, tentative: 2, orphan: 3}`, `unevaluable []`, verdict `disputed`.
**12 labelled, 10 right, 1 wrong, 1 refused.**

## `/navbar`, frame 2683:3450 at 375 — the parent/child alternatives

N5 read the bar and the row both on the logo link at revision 382. **At the baseline it does not
reproduce**: `2683:3450` (375x76, fill #ffffff) sits on the `header` of line 22 and `2683:3428` (343x40 at
16,16) on the row of line 23, which the page lays out at exactly that box. `2683:4525`, the menu button
(36x36 at 323,18, fill #ffffff, stroke 1px), sits on the button of line 43 and its icon on the svg of 44.
`2821:4511`, the logo, is **wrong** the same way as on the desktop frame: seated on the anchor of 24 where
`drawn`/`accounted` put the one graphic unit on the `<img>` of 25.

**It reproduces one page edit away.** This frame holds eight design nodes and five elements and it is
fragile: `justify-between` to `justify-around` on line 23 (revision 573), or `items-center` to
`items-baseline` on the same line (revision 569), **loses every seat of the frame**, and the menu button's
design node and its icon land on the logo link — N5's reading exactly — while `quality.score` falls from
0.7673 to 0.6091 and 0.6120. Probes that change one property at a time do hold: `justify-around` on the
header alone (revision **571**) moved `2683:3450`'s reading to `justify=around` with every seat in place,
and `justify-start` on the button alone (revision **575**) moved `2683:4525`'s to `justify=start` — but
cost `I2683:4525;2523:10789` its seat on the svg. So two of the five labels have a positive probe, two rest
on staying put, and one is the unprobeable logo.

Revision **579**: `quality.score 0.7672881061075048`, nodes 8, seated 7, missed 1, edges
`total 9 {matched: 7, lost: 1, orphan: 1}`, `unevaluable []`, verdict `broken`.
**5 labelled, 4 right, 1 wrong, 0 refused.**

## Today's score, per frame and in total

| Frame               | Route       | Width | `quality.score` | Labelled | Right  | Wrong | Refused |
| ------------------- | ----------- | ----- | --------------- | -------- | ------ | ----- | ------- |
| 2570:1747, Features | `/features` | 1440  | 0.9232          | 6        | 4      | 2     | 0       |
| 3678:5042, Bento    | `/bento`    | 375   | 0.8266          | 3        | 3      | 0     | 0       |
| 2262:8883, Hero     | `/hero`     | 375   | 0.9348          | 5        | 4      | 0     | 1       |
| 3678:6002, Login    | `/login`    | 1440  | 0.7805          | 8        | 3      | 1     | 4       |
| 2683:3451, Navbar   | `/navbar`   | 1440  | 0.9236          | 12       | 10     | 1     | 1       |
| 2683:3450, Navbar   | `/navbar`   | 375   | 0.7673          | 5        | 4      | 1     | 0       |
| **total**           |             |       |                 | **39**   | **28** | **5** | **6**   |

The Features row is the first run's, re-read from its fixture and not re-measured.

## The headline: `quality.score` still does not see a wrong seat

**The frame with the most wrong seats has the second-highest score, and the frame with no wrong seats at
all ranks fourth.** Features holds 2 wrong seats of 6 and scores 0.9232; Bento holds none of 3 and scores
0.8266. Order the six frames by score and the wrongness does not follow:

```
0.9348  hero      0 wrong of 5
0.9236  navbar/d  1 wrong of 12
0.9232  features  2 wrong of 6      <- the most wrong seats, at the second-highest score
0.8266  bento     0 wrong of 3      <- no wrong seats, fourth
0.7805  login     1 wrong of 8
0.7673  navbar/m  1 wrong of 5
```

Per seat it is no better. The confidence of each wrong seat, against the right seats of its own frame:

| Frame    | Wrong seat             | Its confidence | Right seats of that frame                                                          |
| -------- | ---------------------- | -------------- | ---------------------------------------------------------------------------------- |
| features | 2071:11929, 2071:11939 | 0.973, 0.981   | (the first run's record)                                                           |
| login    | 3448:8863              | **0.9841**     | 0.9859, 0.9855, **0.9769**                                                         |
| navbar/d | 2821:4537              | **0.9844**     | 0.9943, 0.9944, 0.9944, 0.9944, 0.9943, 0.9943, 0.9910, 0.9882, 0.9880, **0.9785** |
| navbar/m | 2821:4511              | **0.9369**     | **0.9214, 0.9046, 0.9031, 0.8959** — every one of them lower                       |

In all three frames the wrong seat is more confident than at least one right seat, and on `/navbar` at 375
**the wrong seat is the most confident seat in the frame**. A threshold on confidence would drop right
seats before it dropped a wrong one.

**The two halves of the argument belong in one sentence, and this is it: the score moves on an edit that
changes nothing about correctness, and does not move on the edits that do.** At revision **517** a bare
`<div>` wrapped around a sibling subtree of `/hero` — the step-1 control, which by construction asks the
instrument nothing — moved **no seat at all**, and moved `quality.score` from 0.9348 to **0.7894**, a fall
of 0.145. Against that, the whole spread between Features at 0.9232 with 2 wrong seats of 6 and Bento at
0.8266 with none is 0.097, and it runs the wrong way. A reader watching the number would have been told
loudly about a wrapper that changed nothing, and told nothing at all about two wrong seats — because the
score reads the evidence the pairing carries for its seats, not whether those seats are the right ones,
which is what this labelled set is for and what no field of the answer says.

## The wrong-page control

Each frame's design was read against `/about-us` in the same tab at the same width, by
`external_tanstack_navigate` then `external_design_get({document: null, repair: true})`, and counted with
`external_design_query({from: 'edges', where: 'kind == "fom-dom"'})`.

| Frame     | Revision | Edges on `/about-us`            | Labelled seats refused |
| --------- | -------- | ------------------------------- | ---------------------- |
| 3678:5042 | 513      | 176 `{matched: 1, orphan: 175}` | 3 of 3                 |
| 2262:8883 | 527      | 76 `{matched: 2, orphan: 74}`   | 5 of 5                 |
| 3678:6002 | 552      | 59 `{orphan: 59}`               | 8 of 8                 |
| 2683:3451 | 580      | 23 `{matched: 1, orphan: 22}`   | 12 of 12               |
| 2683:3450 | 581      | 8 `{orphan: 8}`                 | 5 of 5                 |

`unevaluable` is empty on all five, so each count establishes itself. **Every one of the 33 new labelled
seats is refused on the wrong page, and with the first run's six that is 39 of 39.** The four residual
matches are `3646:2249`, a star-rating instance twice, and `2683:3325` ("Awards"), each by `residue` or
`vote`, and none of them is a labelled node.

## What the protocol learned this time

Three things cost a measurement each, and the next run should not pay again.

- **Read the page back before reading the answer.** Two file writes in a row raced HMR: at revision 542 the
  element at `login.tsx:72` still carried the old class while line 66 carried the new one, and the answer
  read exactly that — a node that "did not follow". The page said so plainly
  (`getComputedStyle(...).justifyContent === 'center'` with the old class string still on the element).
  Every probe after that one reads the property back off the page, by `data-conciv-site`, before any design
  call. As a bonus, that attribute is the cheapest key-to-line route there is: `places` carried only 13 to
  86 entries per route and never the element a label needed.
- **A wrapper is irrelevant only if the layout does not move.** The first wrapper on `/login` (revision 532)
  went around the backdrop `<img>`, which is `absolute` — so a static `<div>` around it added an **in-flow**
  child to a `gap-8` column, changed the geometry, and moved a seat. Wrapping an already-in-flow subtree
  (revision 534) moved nothing. The instrument was not at fault; the probe was.
- **Some frames have nowhere to stand.** `/navbar` at 375 renders five elements, every one of them labelled,
  so there is no subtree outside the labelled set to wrap and **step 1 cannot be run on that frame at all**;
  wrapping the menu icon (revision 565) moved its own seat, as a wrapper on a labelled element's own parent
  chain must be allowed to.

And the rule the first run paid for held again: of the nodes this run looked at, the nine `/bento` dots,
`2821:4537`, `2821:4511` and `3448:8871/8872/8884` are **unprobeable** on their frames — no reading of the
property the probe changes exists at them, and on `2821:4537` and `2821:4511` none exists at all, because
the design states no fill at an instance whose children carry the paint. Six labels of the 33 rest on the
negative half of the protocol, three on staying put through a neighbour's probe, and one (`2821:4537`) on
`drawn` and `accounted` alone.

## What this does not establish

- **Six frames, 39 seats.** Nothing here estimates the rate of wrong seats on a frame nobody labelled, and
  the audit's argument that the defect set is open is untouched by 39 labels.
- **No label at B5's own nodes.** The shifted-sibling family was answered at the check rows of the same
  frame, not at the dots the audit named, because the dots report no property a probe can move. That the
  nine dot seats are currently right is an observation, not a label, and is not in the score.
- **Two of the five new frames reproduce no defect at the nodes the audit named** (H6 on `/hero`, N5 on
  `/navbar` at 375). Both answers are of this commit and say nothing about revision 331 or 382, whose own
  rows the store still holds and which this run did not re-derive.
- **The 5 wrong seats are 3 distinct mistakes.** `2821:4537` and `2821:4511` are the same logo, the same
  design component and the same two lines at two widths; counting them twice counts one fault twice, which
  is what a per-frame score does.
- **`also` is reported, not scored.** Two labels have a seat that also covers another element — `2262:8895`
  over `/hero` line 552, which is `2262:8953`'s own element, and `3448:8863` over `/login` line 74, which is
  its own labelled line. Both frames map one-to-one, so neither cover is legitimate, and neither changes a
  right/wrong answer as the scorer is written.
- **Probes that break the pairing prove nothing.** Seven probes (revisions 532, 536, 544, 565, 569, 573 and 575) lost or moved a seat they were aimed at instead of moving its reading, four of them taking every seat
  of the `/navbar` mobile frame with them. A lost seat is not a wrong seat and none of them is counted as one.

## What is in the repo

- `packages/plugins/design-experimental/test/fixtures/labelled-seats/bento-3678-5042.json`,
  `hero-2262-8883.json`, `login-3678-6002.json`, `navbar-2683-3451.json`, `navbar-2683-3450.json` — the
  33 new labels, each with what the design states, what the page builds, the probe that was run and what
  followed, beside the existing `features-2570-1747.json`.
- `…/<frame>.answered.json` for each — what the instrument answered at the revision named and on
  `/about-us`, so the score reproduces without a live page. The labels were not read off these files.
- `packages/plugins/design-experimental/test/utils/seat-score.ts` — `scoreSeats`, now addressing an element
  by line and, where a line holds siblings, by `mark`, and carrying `also` and `shared`.
- `packages/plugins/design-experimental/test/unit/labelled-seats.unit.test.ts` — scores all six frames and
  both controls, asserts the total, asserts per frame that **the seats not answered `right` are exactly the
  labels whose probe never followed**, and scores a synthetic one-step permutation of the Bento labels to
  show the mark catches what the line cannot.

## Reproducing the live score

With a tab on the route at the frame's width on a server for this worktree, per frame:

```ts
const DESIGN = ['<desktop frame url>', '<mobile frame url>']
const LABELS = {'<design key>': {line: 0, mark: null}}
await external_design_get({design: DESIGN, page: null, region: null, document: null, repair: true, limit: 1000})
const checked = await external_design_check({
  region: {model: 'fom', key: '<frame>'},
  page: null,
  document: null,
  limit: 4,
})
const edges = await external_design_query({
  from: 'edges',
  route: '<route>',
  revision: checked.pairing.revision,
  where: 'kind == "fom-dom"',
  limit: 1000,
})
const seen = await external_page_eval({
  code: `(() => Array.from(document.querySelectorAll('[data-conciv-site]')).map((e) => e.getAttribute('data-conciv-site')).join(';;'))()`,
})
return {score: checked.quality.score, edges: edges.total, rows: edges.results.filter((r) => LABELS[r.leftKey]), seen}
```

The wrong-page control is the same program after `external_tanstack_navigate({to: '/about-us'})`, with
`/about-us` as the route, where every labelled node must come back `orphan`.
