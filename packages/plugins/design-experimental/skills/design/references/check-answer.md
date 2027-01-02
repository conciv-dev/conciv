# What external_design_check's answer states, field by field

One section per field of the answer. Read the section of the field you are holding; this file is not read
end to end.

The tool description explains the order of `readings` and which call comes before this one.
`weighs` below is what that order rests on.

## `region`

The `model` is `fom`. The `key` identifies the design node this check covers.
Use the same region when comparing two checks.

## `served`

Pass the same `document` you gave `external_design_get` on every check, including one with `pin: true`, or
`recall: true` in its place to read the document the run already holds for that frame.
The pairing does not store it. A repair uses the frames the check just read.

`served` is a list, one entry per design ref the call read, each naming in `frame` the file and node
it describes. A check takes one `region` and so answers one entry; `external_design_get` over several
refs answers one per ref, and that is the same shape at one entry as at three, so a reader never has
two shapes to handle.

- For verbatim Figma MCP answers such as `document: [metadata, context, variables]`, expect
  `served[].designSource` to be `the Figma MCP the agent holds`.
- For a Figma nodes document, expect `the pasted design`. Both kinds of input report
  `served[].read: 'fresh'` and `served[].age: 0`, even if you collected the answers earlier.
- With `recall: true`, expect the designSource of the document the run holds, which is the one the paste
  that filled it answered with.
- With `document` and `recall` both omitted or null, `served` names the configured source or its cached read.
  If no design arrived, `served` is empty. Check `unreached` for the reason.

`served` describes the selected frame. Read `unread` for missing facts and `pairing` for the revision.
MCP answers carry no screenshot. The pixel comparison still requests the picture separately.

## `measured`, `sampling`, `transportCut` and `unserved`

`measured` lists the sampled widths whose readings reached the check. As `sampling` explains, get and
check select the same widths when the page layout, viewport and design frame widths are unchanged.
Both request each known frame’s own width, even after a get names just one frame of that target.
The check compares only readings in the selected frame’s
band, so a width in `measured` can belong to a sibling frame. A layout change can move the sample
even when the stored pairing revision stays the same.

`transportCut` lists readings omitted by the page reply size limit. Each entry names the width,
the live width in `instead` when known, and the reason. The tool never received those readings,
so raising `limit` cannot retrieve them. `unserved` gives other reasons a width or interval
could not be served, including a timeout. It also names measured widths no frame governs.
The check returns all three lists in full. Compare the widths themselves before comparing counts.

## `pending`, `unreached` and `unread`

Look in `pending` for outstanding references, `unreached` for sources that could not answer in full
and `unread` for facts missing from a source that answered. See [Absences](absences.md) for recovery.

`pending` holds the work this answer still owes, and not every entry is a design node: a width the
page has yet to be read at is keyed `width:` before the width, and the pixel pass of the region is
keyed `pixels:` before the region key. The pass is named there whenever `pixels.compared` is null,
which is the one case where `pixels.pairs` and `unexplained` are empty for want of the measurement
rather than because the pass compared the region and found nothing: read `pixels.unread` for the
reason it never compared, and read those two lists as unmeasured until a later check of the same
revision answers with a `compared` and drops the entry.

## `intervals`

Each entry ties the frame and its governing band to a run of widths. Read `width` for the actual
sample, `hints` for candidates, `unexpressible` for declined statements and `unevaluable` for nodes
whose design says too little at this width.

## `places`

Look up a page target here for its source location and component. Check the entry’s `unread` for
a reason when the lookup failed.

## `honoured`

Each entry identifies a distinct design node with at least one honoured statement. Another statement
on the same node can still appear in `departures`.

## `verdict`

The check scores the whole region before applying `limit`. Read the first condition that applies.

1. `not-yet` means the check compared no width or had no pairs.
2. `broken` means at least one departure names `page` or `undecided` in `suspect`, including a
   violated `escape` with no attribution.
3. `disputed` means there are departures and every one names `design` in `suspect`.
4. `unsettled` means `outscored`, `unpaired`, `tentative` or `lost` has entries.
5. `done` means the check found no departures, seated no design node on an element another candidate
   fits better, and every standing was matched.

The verdict covers what the check could compare. Review `unexplained`, `unread` and `unserved` against
the intended result before deciding whether the work is complete.

## `unpaired`

Each entry names a design node with no current match. When measurement was incomplete, these
are the nodes the scorer counts as unrendered. A missing match alone cannot establish whether
the page rendered the node.

## `tentative`

Each entry names the `design` and `page` nodes of a pair the stabiliser has yet to confirm. This lists
pairs even when the check read no hint through them. A reading's `stands` separately says whether
the pairing casts doubt on that particular observation.

## `lost`

Each entry names the `design` node and its previous `page` partner. A design node with a replacement
drops out of `unpaired`. Its old pair still prevents `done` for as long as the stabiliser retains it
in `lost`.

## `pairing`

pairing says which stored pairing this call read back, because that pairing and not this call is what the pictures of this answer are filed under: stored with the revision it was read back from and age, the milliseconds since the run that wrote that pairing, so a reader cannot take served, which names the document’s designSource, readerFormat and readerStatus relative to this reader, plus any cached supplement, as a word about the pictures too; unaged with that revision and the reason where no run row names it, since a revision whose age could not be read must not be shaped like one that was read as new; unvouched with that revision, its age and why, where the code that settled the pairing is not the code this call runs, or cannot be shown to be: another version of this plugin settled it, another commit of this plugin’s own files settled it, or it was settled or is being read by a working copy of this plugin carrying uncommitted changes, which names no code any commit holds. It is served rather than refused, because a person editing a page is the common case and an answer withheld mid-edit helps nobody, and it is named rather than served as stored, because a pairing the running code did not make must not be shaped like one it did; repaired with the revision this call made, the revision it replaced in from, what had moved and why, where the pairing the store held was settled against a page or a design that has moved since and this call paired the region again rather than refusing it, which is the one answer of the five that names a pairing this call wrote instead of one it only read; and unpaired with the reason no pairing was read back at all, which is what every picture field of this answer then rests on. A revision is the identity of a pairing and not of a call, and a later call on an unchanged page reads the same revision back, so two runs a day apart file their pictures under one revision and only the at of a row and the took of the query that reaches it tell them apart. It is not a reading’s pairing, which says how sure the pair behind that one finding was.

repaired is the one of them this call brought about, so read what it does and does not claim. A pairing that names page nodes the page no longer has, or a node either side now states different content at, or one that names no page node at all while the page renders nodes the run that settled it never saw, is one no call can judge the named revision through: the choice there is not between judging that revision and judging another, it is between an answer at a revision this call names and no answer at all, and the second is a deterministic step left to the caller. So the check takes it, and says it took it: the revision in from is named rather than dropped, moved says which of the five moved, and nothing else in this answer rests on that older revision. What it does not claim is that a departure closed. Every delta of the older revision is reset by the repair, and a departure read at it is a departure of a pairing no call reads any more, so an edit is shown to have closed a departure only by this answer no longer stating it at the revision this answer names, never by the departure going missing across two revisions. A caller whose question is the revision itself — whether one edit closed one departure at a pairing it names — passes pin, which refuses to re-pair, answers unpaired saying it was pinned, and leaves the stored pairing standing for a later call to repair.

## `quality`

**This field measures coverage and confidence, never correctness, and `quality.measures` says so in
the answer itself.** Score, `fit` and `decided` are every one of them read off the same ballots that
chose the seats, so no arithmetic over them can say whether a seat is on the element the design
states, and a seat on the wrong element scores as a seat on the right one does. Measured over the 39
labelled seats of `test/fixtures/labelled-seats` (28 right, 5 wrong, 6 refused): `score` separates
the right seats from the wrong ones no better than chance, and `decided` reads its maximum of 1.000
on three of the five wrong seats, because `margin` compares the winner against the best rival
outside its own ancestor and descendant chain, and a wrong seat is most often the ancestor, the
descendant or the sibling of the right one, so it has no such rival and the comparison uses zero.
Judge a seat through `outscored`, `tentative`, the departures and the readings, which name the
element they describe; judge how much of the design is seated through these counts.

**It does not rank two builds of one region either, and `quality.measures` says that in the answer too.**
Measured over three sections of one design built two ways, `score` ordered the two builds the other way
round from `pixels.compared.differing` on one of the three. Rank two builds by `pixels.compared.differing`,
which `measures.closeness` names; `measures` states what each of the other counts a reader reaches for does
and does not measure.

**Compare counts only for the same region read from the same design source.** `quality.comparison`
names the source from `served.designSource` and warns when a comparison would mislead. REST can
show the children of an instance that MCP metadata gives as a single node. Even with identical node
keys, MCP metadata alone can omit text and paint that design context supplies. Pass the same
`document` on each call and check `unread` and the widths compared.

Older checks counted each matched or tentative cover member separately. Even with the same source
and document, that could inflate `nodes` and change the score. Recompute those readings from the
stored pairing before comparing them with current checks.

- `seated` counts distinct design nodes with a matched or tentative seat. A design node paired to four
  page elements counts once. Four design nodes sharing one page element count four times. For each
  node, `quality` uses the cover anchor’s confidence and margin when that node has an anchor, or the
  joined edge’s evidence when that is its only seat. This keeps extra page elements from changing
  the weight of a node in the score, `fit` or `decided`.
- `unpaired` lists distinct orphaned or lost design nodes with no current seat. `nodes` adds those
  refusals to `seated`. `missed` adds seats with zero fit to the refusals. Use the full counts before
  pagination (see `unsent`). For individual cover members, query `edges` with `kind == "fom-dom"`.
- The same source restriction applies to `departures` (distinct violated hints across widths),
  `readings` (statements grouped by cause) and `unexplained` (differing regions checked against
  pairs and violations at the pictured width). Even the same pictures can yield different findings.
- For `external_design_get`, compare the region root’s `accounted` **units** across sources only
  after verifying both designs expose the same units. A drawing can count once however many paths
  it contains. Missing children, words, paint or render bounds can change the inventory. Equal totals
  alone cannot establish that the units match. Row counts also include groups and can shrink when
  matching crops cover descendants.

`quality.score` measures how well the pairing supports its decisions. It is GOSPA — Rahmathullah, Garcia-Fernandez and Svensson, _Generalized optimal sub-pattern assignment metric_, arXiv 1601.05585 — at p 1, alpha 2 and cut-off 1, read over the standings of the region: the design nodes the pairing stood on are the truth side, the seats it took are the estimate side, and the metric decomposes, as Proposition 1 of that paper has it, into a localisation error over the seats it kept plus half a cut-off for every design node left unseated and half a cut-off for every seat it should not have taken. distance is that sum and score is `1 - distance / nodes`, so the three readings a person would give are three numbers: a pairing that seats every node on evidence beyond doubt is 1, a pairing that refuses every node is 0.5, and a pairing that seats every node on evidence at the floor is 0, because GOSPA charges a wrong seat twice — once for the node it missed and once for the element it took — and a refusal once. That is the whole of what this field adds over a count: a count cannot say that seating a node wrongly is worse than leaving it alone, and this says it in the only place it can be said, which is the arithmetic.

The localisation error of a kept seat is read off the confidence the pairing already carries for it against the confidence floor it already refuses below, and off nothing else: fit is how far that confidence stands above the floor as a share of the distance from the floor to certainty, and the error is one minus it. A seat at the floor has fit 0, which is the cut-off, so it is no part of the assignment and is charged as a miss and a false seat together. The margin of a seat — how far it beat the runner-up — is reported as decided and is not charged, for two reasons. The pairer already refuses a seat whose margin is under its own margin floor, so a margin is a hard decision taken before this field is read and the seats left are the ones that passed it, which is where a false accept belongs: counted after the decision, not before it, so a refusal is credited rather than counted as a miss. And a near-tie is ambiguity in the assignment and not distance between a node and the element it was seated on, which GOSPA answers by optimising over assignments rather than by charging the localisation term twice for it.

fit and decided are both reported as their means over every seat, because they answer the two different questions a count mixes — whether a design node found a partner at all and how close that partner is, against whether it beat an independent rival rather than beating one by nothing — and a pairing can be strong on one and poor on the other. Neither of them answers whether the partner is the element the design states, and decided answers least of all where that question is hardest: the rival it is measured against is the best candidate outside the seated element's own ancestor and descendant chain, so a contest every rival of which is kin to the winner leaves no rival at all and reads 1. They are the whole of the detection-and-association split this field carries: HOTA's own split (arXiv 2009.07736) needs identities held across frames, and a check pairs one page once, so every association set there is a singleton, HOTA reduces to the plain Jaccard of its single-object case (its Eq. 31), and that is the count again. Read decided on its own: a pairing of high fit and low decided is one whose seats sit where the design says and whose rivals were nearly as good, which is the pairing most likely to move between two runs of an unchanged page, and the score will not show that because the score does not charge for it. What a low decided says is that the assignment was close, which is a claim about stability between runs and not a claim about correctness: over the 39 labelled seats, decided reads 1.000 on three of the five wrong seats and separates right from wrong no better than chance.

What quality does not say is whether the pairing is right. Nothing in this answer establishes a correct pairing to measure against, so the localisation error is read off the pairing's own evidence about itself and a pairing confidently wrong throughout scores as a pairing confidently right. It says how well evidenced the pairing is and never how true, and the way to read a high score is that the seats are well separated from their rivals and well clear of the floors, not that a person looking at the page would seat them the same way.

Where the correct pairing is empty — a page that implements none of this design — quality answers how much of this design the page carried and how much the pairing invented, and never whether this is the right page for this design. A design of n nodes against a page carrying none of it scores 0.5 at best, by refusing all n, and every seat the pairing takes there on weak evidence drives it below 0.5, so 0.5 is the line an honest refusal sits on and a reading below it is a pairing seating what it should not. Nothing is divided by a count of correct pairs anywhere, which is why that case is a number at all: where the region has no design node the pairing stood on, nodes is 0 and the score is 1, because the distance between two empty sets is 0 and not a division by zero, and a 1 read there is a statement about nothing rather than a good pairing. nodes is the design nodes this pairing stood on and not every node of the region: a node the pairing never considered leaves no standing and is counted in neither the seats nor the refusals, and may still appear in `accounted` on `external_design_get`.

quality does not measure the page, and a movement in it is never a measure of page repair. Closing a real fault the check reported — a fill, a font, a glyph the design knocks out in white and the page paints black — is a change to what the page draws, and this field reads the evidence the pairing carries for its seats, not what those seats draw. So a repair of that kind is free to leave the score where it stood, or to move it in the fourth decimal, or to move it the wrong way, and none of the three says the repair failed: the fields a repair closes are departures, readings and unexplained, and a region is done by those and by unpaired. A reading that cites a quality movement as evidence that a page fault was fixed is citing the wrong number. What does move this field is the pairing: a seat taken or refused, or the confidence of a seat that stayed.

Two readings of it compare only where they read the same pairing. The score is a function of the pairing's own evidence, so a call that re-pairs — which is every call that finds the stored pairing stale — measures the page again, and a page measured twice can differ with nothing edited between: an element present in one measurement and absent from the next is a candidate present in one pairing and absent from the next, which moves the confidence and the margin of many seats by a fraction and the score with them. So a score that moves on an unedited page is a statement about what was measured, and the record says which: the runs row of each revision carries the seats, the refusals, the settings and the code it ran, and the stored edges carry the confidence and margin of every standing. Read the coarse facts first — if the seats and the refusals match across two revisions and the score still moved, the evidence under them moved and the pairings are not the same pairing. A difference in the far decimals is that evidence speaking and never noise to be rounded off; rounding it away hides the only record that two runs saw different pages.

quality reports and decides nothing. No verdict rests on it, no pairing behaves differently because of it, and it is null where no pairing was read back.

## `measures`

`measures` states, once for the whole answer, what the counts a reader reaches for to rank two builds of
one region measure and what they do not. It is prose and carries no number of its own: every figure it
speaks about is elsewhere in this answer.

`closeness` names the one figure of this answer that says how far the page is from the design, which is
`pixels.compared.differing` read together with `pixels.compared.text.differing` and
`pixels.compared.artwork.differing`, and the conditions two readings of it rank each other under — among them
that it ranks edits of one page and not two builds of one design, for which the artwork deduction is added
back, as `pixels.compared.artwork` states. `verdict`, `departures` and `unpaired` each say in their own entry
what that count is and that it ranks nothing; `quality` carries the same statement about itself in
`quality.measures`, because it has a record of its own to carry it in.

Measured over four sections of one design built two ways — the same instrument, one run per pair —
`quality.score` ordered the two builds the other way round from `pixels.compared.differing` on one of the
three sections it answered, `unpaired` on one of three, and `departures` on one of four while tying on a
second. No count of this answer ranked the four sections correctly, which is why the entries say so where
a reader holding one of them can read it, and not in documentation alone.

## `addressed`

addressed names every finding whose page address is not the node the pairing happened to pick: a finding on a node the pairing absorbed into a canonical unit names the unit and lists the page nodes that unit holds, because the member is arbitrary and the unit is the identity, and a finding whose unit could not be read says unread rather than naming the node as itself.

## `departures`

Each entry is a violated hint with a `suspect` field. Read `departures[].suspect` for every hint kind.

- `page` applies to violations of hint kinds other than `escape` and `bleed`, and to a `text` whose
  `otherwise` is empty or holds nothing the page renders.
- `design` on a `bleed` identifies the side that extends past its own clipping frame. The check
  compares box geometry. It cannot tell whether the overflow is intentional or how the page clips it.
  On an `escape`, `design` means the project names the page colour and the design states its colour
  without a variable of its own. On a `text`, it means another design frame this call read
  seats a node on the same page element whose words are the ones the page renders: `otherwise` holds
  them, two frames of a responsive pair govern no width in common, and no one string satisfies both,
  so the design disagrees with itself and the page is not the side to change.
- `undecided` means the escape could not establish which side was wrong. This includes
  `departure: null`. The design remains the reference for the verdict.

A `text` reading's `otherwise` holds the words every other design frame of this call states at the node
it seats on this same page element, and nothing else: it is empty on a call over one frame, and empty
where those frames state the same words this one does. It is read from the pairings the store holds for
them at this route, so a frame no pairing was ever made for says nothing here. The frames of a
responsive pair are the ordinary case; where two different designs claim one element, `overclaimed` in
`external_design_get` names the double claim itself.

An escape's `read` records a token reference from the winning declaration. Both `read` and
`departure` can be null when the check measures a difference. For example, a design radius
of 12px and a resolved page radius of 14px still differ. Likewise, the check can compare
box widths even when it cannot interpret the sizing rule. See `readings[].seen[].says.observed`
for the observation and `readings[].seen[].hint.refused` for what the reader could not name.

When a violated escape says `nothing-nameable` in both `states.authored` and `built.authored`,
the check found a difference but could name neither value. For example, a design stroke of 2px
aligned outside against a page border of 0px still departs even if a box shadow paints an outer ring.

`refused` is the reading itself and carries no sentence, so it is read here once rather than at every
escape. `reads` says which refusal it is.

An escape is the one hint that carries a measure: `px` on a `length` and `states` on a `colour` are
the value the project has no name for. Every other hint names an amount and never measures one, so
only here does a reader get a number, and only because closing it means adding a token or writing a
literal and both need the number that token would hold. It is the value to put behind a name, not a
value to write at the node: where the length belongs to a size the design fixed, the `growth` and
`reach` readings beside it still hand over no length at all.

`colour` is a paint the ladder named nothing for. `states` is the colour the design states and
`renders` the colour the page renders, `null` where the page was never read for it. `agreement` says
what weighing them found — `agrees` within `tolerance`, `differs` past it, or `unstated` where a side
could not be read as a colour at all, which `unread` then names as `design`, `page` or `both`.
`tolerance` is the delta E the two were compared at, which is the flat or text floor where the design
binds nothing and the wider notation floor where it binds a variable of its own, so a reader can tell
a binding was read without being told. `bound` is the token the project names for that same variable,
with how far apart the two state it, and is how a design and a theme that name one token and state two
colours is told from a design that names nothing. `rendered` is the token the project names for what
the page renders, which is the remedy to leave in place, and `nearest` the token it names closest to
what the design states — each with its `deltaE`, with `authored` naming how that token is written in
this project, which is the text to put in the code rather than another name to look up, and `null`
past the distance beyond which two colours are not one colour to a reader. `tokens` counts the colour
tokens the project names at all, so a theme with no palette is told from one whose palette is far
off. A `nearest` within one notation is a second way to close it, the design taking that token and
renaming the value rather than the theme repainting it; further off, or absent, and the step that
closes it is a token of `states` the theme does not name yet. `alpha` is the transparency each side
states where the two differ, which the weighing does not read, so nothing there rules a difference in
transparency in or out.

`length` is a number no token of the project names. `px` is the length the design states, `roles` the
token roles that property takes, and `named` every token the project has in those roles. `nearest` is
the nearest of them that states a length, with its own `px` and how far `off` it is, and `step` is one
step of the scale that token belongs to: an `off` at or under `step` is the design stating a length
beside a token the project has, and above it the project names nothing near this number at all.
`base` is the base the design's own spacings fit, where this property counts spacings, and a length
that is no whole multiple of it is named by no count of that base. An empty `named` with a `nearest`
of `null` is a project that names no token of that role to use.

The rest name what the reader met instead: `word` with the `said` the design gave, which is neither a
relation nor a length; `spelled` with the name the project writes, which spells a length rather than
naming one; `unit` with the `base` the design's own spacings fit, how many spacings it `stated`,
how many it `explained`, how many `residuals` it did not, and whether a pad or a gap of this width
`counted` from it; `unanswered` where the project answered with no name at all; `otherwise` with the
`answers` it gave instead of a token; `unsized` for the square nothing inside it sizes, with the
`answers` the project gave for its one axis or `null` where it gave none; `two-axes` with the names
the project states `across` and `along` that square, which size one axis each and neither the square;
`padding` with the `axis` whose fixed length a padding reaches and the `answers` the project has for
that padding; `unreadable` with the growth the design `states` and the `built` value the cascade left
standing, which reads as no fill, hug or length; `unread` with the `properties` the page was never
read for, so neither a departure nor an agreement is established; `unmeasured` with what the page
`answers` instead, from which no measured offset could be read; `unstatable` with the `layer` the
project writes no token or utility for; and `other-layer` with the `layer` the design paints and the
flat colour the page `painted` on the edge, which depart in kind and which no colour comparison
stands in for.

For an inside-aligned stroke on a non-vector element with all four border widths at zero,
the check also reads the first visible inset `box-shadow` layer with zero offsets, zero blur
and positive spread. It compares the spread and colour against each side of the stroke.
The effect check skips that layer so it can read a separate shadow on the same element.
A ring does not take its token attribution from an unused border declaration.
A real border takes precedence. A matching stroke says nothing about the space a border
adds to a content-sized box.

An escape with colour evidence also carries the original `departure.renders` and
`departure.suspect` inside the hint. Its suspect agrees with the one on the list entry.

For an unnamed solid stroke, look for a `border-color` escape in `readings[].seen[].hint`.
The check compares the colours of sides with positive stroke widths. If one differs, the
reading shows that side’s colour. An agreement has `departure: null` and stays out of
`departures`. The `refused` carries the comparison and the token choices.
A `design_query` row from `stated` describes the design alone and has no page reading.

Pixel evidence alone never changes a verdict. In `readings[].seen[].pixels`, `undistinguished`
means the pass weighed differing pixels but could not tell the difference from chance. A real
layout fault can give that result. `nothing` means all the pixels weighed at the pair agreed.
When the pass weighed no pixels, `excluded` means text boxes covered them all and `unweighed`
gives the reason in other cases. Read the observation alongside this evidence.

A size reading carries the two ways the sides arrive and no sentence of its own, so it is read here once
rather than at every departure. `growth` names in `states` and `builds` how each side arrives at its
`axis` — `fill` takes what its parent leaves it, `hug` is as big as what it holds, `fixed` is a length
written at the node itself — and a `fixed` the design states is a length no page is asked to transcribe:
what closes it is the padding, the gap or the children that length is a sum of, each read at the node it is
written on and reported as a departure of its own where it differs, so a term no departure names was read as
differing nowhere. `reach` is that same design statement read through the padding it comes to, and `pads`
says which: `stated` with the `amount` this project names for the padding at each end, so the length follows
from what it holds and that padding instead of being pinned at the node; `holds-more-than-it-fixes` where
what it holds already fills or overruns that length, so no padding comes to it and the length to change is
the length of what it holds, at the child that differs; or `unread` where the design source carried nothing
inside the node with an area, so neither what it holds along that axis nor the padding that would come to it
was read. A text node whose design fixes an axis reads `unread` for that reason too — it holds words and no
element with an area — and what the design fixed there is the measure those words are set in, so what closes
it is the measure and never a padding this reading could name. Every kind the design states a fixed axis on
is read this way: the axis is the design's statement and the layer kind it is written on is not. `square` is that reading where the design draws a square holding no text, which is the one shape
nothing inside it sizes, and `step` is the single name this project states for both of its axes. `reflow`
says in `holds` what the width this run read establishes: `under-it` where a child would go under the
smallest width the design states for one, so `becomes` is the arrangement the design states and `arranges`
the one the page laid out; `keeps-it` where every child still keeps that width, so the width read is
consistent with `becomes` and does not establish it; and `states-no-smallest-child` where the design states
the rule without the width it holds from, so no measured width tells the arrangements apart at all.

## `outscored`

Each entry names a seat the pairing made and the answer does not stand behind: `design` is the design
node, `page` is the element it was seated on, and `candidate` is an element the pairing did not take
that agrees with the box the design states better than the seated one does — `fits` against `seated`,
the two scores of that one term, both read off the ballots of this seat. A seat is listed when the
candidate scores more than twice the seated element there and the seated element leads on neither of
the two terms that say which element it is, the words it draws and the name it carries: a seat won on
`family` or on tree position alone, against the box, is the shape of a design node seated on a
neighbour, a child or an ancestor of the element it states.

`why` says it in one sentence, and it is the whole of what this answer claims. It does not say the
page is wrong: the page is often the proximate cause, a subtree one level shallower than the design
states it, and that is a fair thing for a matcher to struggle with. What it says is that nothing read
through this seat describes the element the design states, so a reading taken at it is not a statement
about the page. Every reading at such a seat answers `stands: "outscored"` and is held to `advisory`,
so it is no departure, and the verdict is never `done` while one stands. Read `candidate` first: its
own `places` entry names the file and line of the element the pairing passed over, and the seated
element's does the same for the one it took, so which two elements these are is in this answer rather
than in a query behind it. Fix the seat — by expanding the design's instances so the pairing reads
every level the design states, or by giving the page the levels the design states — and read the
region again; the readings at that seat say nothing until you do.

## `unexpressible`

Each entry names a hint kind, design node, page target and reason. A violated `escape` with no
authored name on either side appears here with its `refused` and the length the design states in
`statedPx`, and `reason` says that both sides authored nothing the project names. It still counts
once in `departures`. An unread property or an agreement alone produces no such entry. A `gap` the
vocabulary declined carries `refused: null` and `statedPx: null`, because nothing was read for it.

For a paired auto-layout node with at least two design children, a `gap` entry says whether the design omitted the gap,
fewer than two children paired, the page gap could not be compared, or the project had no name for a
differing gap. These entries do not affect the verdict. If a child failed to pair, check `unpaired` and
the corresponding edge before changing spacing. A gap within tolerance and a design with fewer than
two children stay silent.
See `intervals[].unexpressible` for each width.

With `justify: "between"`, a stored gap can exceed the smallest distance the design draws between
children along the main axis. If it exceeds that distance by more than the measurement tolerance,
the check compares the drawn gaps on both sides. Otherwise it still compares the stored gap with
the page's declared gap when available. Extra space from distribution can vary even when the
declarations agree. The `stated` row keeps the stored `layout.gap`, and `flow` still checks `justify`.

## `readings`

readings is everything the check read instead, an agreement as much as a departure, so a page that matches earns more entries there and not fewer, and a reader after the faults alone reads departures or keeps the readings whose answer says violated. readings is the join over the signals the other fields carry raw, grouped by the cause behind them: one entry per cause, which is the hint kind, what the design states in it and what the check answered about that statement, because one family in the theme is one fix however many nodes it reaches, and a reader that counts nodes cannot see that.

A cause read at one node is a group of one, reported no differently. A setup hint names no design node and no verdict is reached on one, so it is no departure and no reading either, and design_get is where it is read.

## `readings[].weighs`

weighs is what that order rests on and the only thing it rests on, and it names which kind of weight it is, so a number read off pixels the pass compared is never taken for one read off area it left out: pixels and differing, how many pixels the pixel pass weighed at the pairs this cause was read at and how many of them differ, over pairs of them, each pair counted once however many widths the cause was read at; excluded with that same pairs, where the pass weighed no pixel at any pair of it because the boxes of text-bearing nodes covered every pixel of them, which is the area the comparison left out of itself at those pairs and a measure of how much of the picture the cause covers, never a count of anything the pass compared, with the reason saying so; or none with the reason, where the pass weighed no pixel at any pair of it and left no pixel of one out either, which is a cause whose place in the order rests on nothing the pass saw and never a cause the pass found nothing wrong with. The counts are the pairs’ own and not a share of the region apportioned between the causes read at them: two causes read at one pair each weigh the same pixels, so the entries do not sum to the differing of pixels.compared, and a cause whose nodes carry only text weighs little in pixels whatever it states, and is weighed by excluded rather than by pixels where the glyphs or the artwork cover its pairs whole, because the comparison leaves the glyph pixels of every text node out of itself on both sides, and the interiors of artwork the two sides agree over away from its contours, and says so in compared.text and compared.artwork.

## `readings[].cause`

cause names that identity, with states carrying the design statement without the nodes it names and answer carrying the verdict and what the page was observed to render, or absent with why no verdict was reached.

For `flow`, both `cause.answer.observed` and `seen[].says.observed` name all four parts in design
terms. For example, `axis=row, wrap=none, align=start, justify=center` violates a statement that
asks for `justify=between` even when the other three parts agree. An honoured `flow` covers
only these four properties. It makes no claim about the resulting width or height.

| Page layout                   | Axis             | Wrap        | Align         | Justify           |
| ----------------------------- | ---------------- | ----------- | ------------- | ----------------- |
| Flex or inline flex           | `flex-direction` | `flex-wrap` | `align-items` | `justify-content` |
| Grid or inline grid           | unread           | unread      | unread        | unread            |
| Block, flow-root or list-item | column           | unread      | unread        | unread            |

The check looks for a flow declaration on the element and reads the computed values. A missing
or unsupported value reads `unread`. Grid track placement supplies no flex axis. On flex containers,
reverse directions keep their axis, `nowrap` reads `none` and either wrapping direction reads
`at-child-min`. The flex defaults for `normal` are `stretch` for alignment and `start` for justification.
`space-between` and `space-around` read `between` and `around`.

On a confident pair, any readable difference yields `violated`. Four agreements yield `honoured`.
If only some parts agree and the rest are unread, or all four are unread, the answer is `advisory`.
Unread parts add no evidence. The check combines the alternatives for the differing parts when
reporting a violation and for the readable parts otherwise.

## `readings[].seen`

For a scored reading on a cover, `says.cover.id` identifies the cover and `says.cover.level` gives
the pair’s level. Level 0 is the anchor. `says.cover.scope` is `member` when the check read the
statement on `says.page`. This applies to the anchor too. Every current scorer reads a specific
page element. Neither cover membership nor a canonical unit in `says.address` establishes a
verdict for the whole cover.

seen lists every place that cause was read at, so nothing a node-by-node answer reported stops being reported and a reader can confirm a fix landed at each of them: naming the design node, the run of widths that reading holds over in interval and the widths it was actually read at in widths, the hint itself, what the check said about it (scored with the page node, the address, stands saying whether the pair the reading was taken against is one a verdict can rest on at all, and where it is not, which of five it is, because they are five different doubts and not one word. A doubt only qualifies a reading where it bears on that reading, which the two boxes of the pair are what decides: confident; unconfident for a pair whose confidence sits under the floor and for a box reading on a pair the cover joined to a page node another design node already anchors; covered for a design node the cover joined as a part of its partner, where the page node holds several design nodes, the margin separated none of them, and the two boxes are not the same box, so this design node is a part being read against the whole, which disqualifies any reading of it and not only a reading of its box, since a part shares neither the geometry nor the paint of the thing that holds it, and never for the node that anchors that cover, which carries the same relation and the same boxes and is nonetheless the pair the assignment decided rather than a part joined to it, so it keeps its verdict as it did before anything was joined to it;; outscored for a seat a candidate the pairing passed over agrees with the stated box more than a fifth better than the seated element does, where the seated element led on neither the words it draws nor the name it carries, which the outscored list of this answer states in full and which disqualifies every reading taken through that seat, since what the reading describes is the element the pairing chose and the question it was asked about is the one the design states; and tentative for a reading taken against a pair the stabiliser never settled whose two boxes are different sizes of thing, which is one box holding the other on both axes in either direction: the page box holding the design box is the signature of a node the assignment gave an ancestor of its own, and the design box holding the page box the signature of one it gave a descendant, and the two are one defect seen from two sides. That doubt reaches every reading taken through the pair and not only a reading of the element’s box, because whether the hint reads a box and whether the pair is the right element are two questions: a paint reading compares what the design node states to what the element the pairing chose renders, so an element four times the size of the node it was paired to makes that comparison the wrong one whatever is being read off it. A doubt whose boxes say it does not bear is not raised at all: a cover join sitting on its page node’s own box states the paint and the words of that element as much as the pair the assignment decided does, and a near-tie against a page node of its own size is reading the right box, so both keep their verdicts. Each of the four doubts reaches no verdict beyond advisory, because a design node the assignment put on a page node it does not correspond to makes a departure and an agreement equally unfounded, and a pair the tool was itself unsure of is not the same claim as a pair it scored too low. The reading is reported either way and is never dropped: a real departure can sit on a doubted pair too, and hiding it would buy a quieter false count with a true finding, the verdict and what was observed, or absent with why no verdict was reached: unpaired when no pair names the design node and the page node together, untargeted when the hint names no page node, unscored when a pair names both and no width could be read), where it lives in source (source with the file, line, column and the component the import line names, unresolved when the page node carries no stamp although the run read stamps elsewhere on the page, unread with the reason when the run read no stamp anywhere on the page, so that a page the stamping step never ran over says that once per finding instead of reporting every node as one that carries no stamp, unsought when no place was looked up because the hint was not violated, untargeted when the hint names no page node), what the pixel pass saw at that node (differences; nothing when the pass compared and found none there, which a node part of whose pixels were left out of the comparison still answers, since what was weighed there agreed and the count it was weighed on is the pixels and excluded of that pair in pixels.pairs; excluded with excluded, how many pixels of that pair the comparison left out, pixels, which is then none, and reason, where the boxes of text-bearing nodes covered every pixel of the pair, so the pass weighed none of it and neither reports a difference there nor rules one out, which is a different fact from nothing and was read as it before this case existed; or unread with the reason it never compared) together with pictures, the crops of that one node the pass kept whatever it saw there: crops naming the digest of the page crop, the design crop and the crop of the difference between them, which design_query reaches in assets, together with alike, which says whether the two crops are the same bytes, since content addressing gives two identical crops one digest and a departure whose two sides picture the same is evidence against itself, or sides naming the digest of the page crop and of the design crop alone, each cut at its own box in its own picture and grown the same way, with its own grew, which is what a finding carries when the two pictures could not be compared at one scale, with the reason they were not, or unread with the reason no crop was taken at all, because a reader looking at one finding should be able to look at the node it is about rather than at a picture of the whole region, how sure the pairing behind it was in pairing, which says for the fom-dom pair the verdict was read through in page and the fom-src pair its design node was named through in source what the confidence and margin of that pair were and whether it was scored, naming the test that decided it, or carried, naming the node it passed through and bounding the confidence at that hop, with null where no such pair names the design node at all, so a reader can sort the findings resting on a weak pair from the ones resting on a strong one without re-deriving them from edges, and in assets whether the crops of this one finding are there to ask for at all: asked where a pair names a page node for it, with took saying which run the rows behind it are of, in the words served uses of the design — fresh where this call cut the crops of that node itself and wrote them, and stored where it cut none there, so every row the query answers was kept by an earlier run of the same pairing and the at of each row says when, which is the one thing a picture read back and a picture taken now do not otherwise differ in — or none where no pair names a page node for the finding, so a reader is never sent after pictures no run cut. The queries those rows are read by are one fact about this run rather than a fact about any one place, so they are stated once in behind and no longer copied into every place a cause was read at.

## `pictures`

pictures says, once for the whole answer, where the bytes those digests name are kept: folder with the folder they are in and the suffix each file carries, so a reader opens the page crop of one finding at folder, then its digest, then that suffix, and needs no rule it had to infer and no query over the store; or unread with the reason this run can name no folder, which is what a run that kept no picture at all answers rather than naming a folder nobody can open.

## `pixels`

Read `compared` for the region, scale, the two exclusions, text and artwork, and what a displacement of less than one pixel accounts for in what was weighed. If it is null, see `unread` for the
reason and `sides` for available crops, and `pending`, which names this pass as outstanding work
so that no count of it is read as a measurement. Otherwise, inspect `pairs` and `unweighed`
alongside `differences` and `unattributed`.

## `pixels.compared.outside`

outside says what the comparison did not compare. The two pictures are overlapped at the corner they share, so where one is shorter or narrower than the other the rows below that shared region and the columns beside it are weighed by nothing at all: left reads nothing where the two pictures are of one size and there is no such remainder to account for, and out where there is one, carrying it for each side on its own, page for the picture of the page and design for the picture of the design, as pixels, how many fell outside the comparison on that side, with rows and columns giving the direction they lie in from the shared corner, rows below it and columns beside it, and the reason saying that no count of the answer weighs them. Wherever outside.left reads out, every count of this answer is a floor on the difference between the two pictures and not the whole of it: the differing of compared, the pixels and differing of every entry in pixels.pairs, and the boxes of differences and unattributed all cover the shared region alone, so a page that drops a whole footer loses rows that are never compared, and its differing can fall while the page moves further from the design. Read what was weighed and what was left out together, and never one of the two on its own: a desktop region weighing 345748 pixels with 42765 differing, against a design picture 40 rows taller whose 57600 pixels outside the comparison nothing weighed, differs over 12.4% of what was compared and somewhere between 4.4% and 10.4% of the 961920 pixels the two pictures cover between them, because the pixels nobody weighed differ between none of them and all of them, and any single whole-frame percentage would be invented. Nothing is padded to close that gap, since a padded row weighed against real ink is a fabricated difference and a worse answer than a named omission.

## `pixels.compared.artwork`

artwork says what the comparison left out of itself where the page draws a box from an asset, on the same terms as compared.text and in the same shape: left reads out with the pixels it left out, the differing ones among them and a reason, or unread with the reason the design side could not be read at all. A node counts as artwork here only where both sides state it: the page draws that element from an asset — an image, an inline svg or a video mark that the element carries itself, or that a descendant sharing the box it paints into carries, since a page commonly wraps the one picture it draws — and the design states a node whose subtree paints nothing but vectors, images or image fills. The box a page draws an asset into is that element's own box narrowed to every ancestor box it sits in, not the box the element reports: an unsized image inside a container that clips it reports the picture's own size and paints the container's, and it is the painted box the design states. Where a page paints an asset outside an ancestor instead of being clipped by it, the narrowed box is the smaller of the two, so less of that artwork is left out and never more. A design node holding type is therefore not artwork, however much of it is drawn: a chart group with its labels inside it is weighed whole, and its glyphs are left out by compared.text alone. A node the page paints with a fill of its own is not artwork either and every pixel of it is weighed, because a wrong colour on a rectangle is exactly what the pixel pass is for; and a page that draws no asset where the design states artwork has nothing left out, so an element that never loaded its picture is weighed whole.

What leaves the comparison is a band and not a box. Of the interior of each such box — the painted box inset by any stroke the design states inside it, so the edge it draws is still weighed, and nothing more of the node that holds it, so whatever is painted behind the artwork is weighed as before — the pass leaves out the pixels that sit on or beside a contour the design crop itself states and that compared.text has not already left out, and weighs every pixel of it that sits anywhere else. The two channels therefore partition what the comparison left out of itself, and no pixel is counted by both. Two rasterisers of one picture disagree along its ink and agree in its flat interiors, so what leaves the picture is the ink the two of them draw differently and what stays is every flat area, where a difference is a page drawing another picture, the same picture at another scale, or a wrong colour; the difference such a page makes in those flat areas stays in compared.differing, pixel for pixel, which is how a wrong asset still reads as one. Nothing at all leaves the comparison for a box the two sides state apart, or for one no pixel of the comparison falls in.

seen is one entry per box the page draws from an asset here, so the channel compares rather than merely subtracts. Each names the page node and the design node, what the page drew in drawn — the kind of asset, its source and the natural size it was drawn from, which against box.page is the scale the page drew it at — what the design states in stated — its kind, the image fill's source and the fit it states — the two boxes in box.page and box.design, the interior the channel read, and agrees with what it read of that interior. agrees reads contours with five counts of it: onTheContours, the pixels it left out, differing, how many of those differ, weighed, the pixels of the interior it kept in the comparison, apartFromTheContours, how many of those differ, which is the difference this channel refused to explain away and the figure to read an entry by, and leftOutAsText, the pixels of the interior the type channel had already left out, which this channel ceded to it and counts on neither side of its own. The three of them sum to the interior, and differing and apartFromTheContours sum to everything the two sides differ in over the part of it this channel read, the rest of that difference being counted in compared.text. It reads unread with a reason where there was nothing to read, which is either that the two sides state two boxes or that the interior holds no pixel of the comparison, and in both cases every pixel of that artwork was weighed. Entries nest where the design nests artwork inside artwork, and a pixel inside two interiors is counted by both of them, so the counts of seen do not sum to the pixels and differing of the channel, which are read off the picture once.

**This channel's deduction is not comparable between two builds of one design.** It leaves pixels out only where the page states the design node's own box for the asset it draws there, so how much it leaves out is a fact about how a page marks its artwork, not about how close that page is to the design: measured over two builds of one screen, it left 3,580 differing pixels out of one and 105 out of the other, moving the ratio between them from 3.5 to 8.6 with neither page edited. A build authored to the design's node boxes — which is what a build made with these tools does — has more of its artwork recognised than one that draws the same pictures into boxes of its own, and three causes of that are markup and pairing rather than fidelity: an element whose box the page states differently from the design node it is paired to, a design node the pairing seats on a frame where the other build seats it on the group inside it, and a page that displaces its artwork, which is a real departure and must keep being weighed. Where it IS sound: as a reporter, which is what seen is for, and for ranking edits of one page, whose markup is the same on both readings, which is most of what a builder does. To rank two builds of one design, read differing with this deduction added back — differing plus artwork.differing — and read both builds the same way.

The channel states the two sources and does not claim they name one asset: Figma states an image fill as an imageRef and a page states a URL, so no comparison of the two strings says whether the same picture was drawn, and what stands in its place is the flat interiors agreeing. A picture that differs from the one the design states only along that design's own contours is a blind spot this channel names rather than closes; the asset level is where a picture Figma holds would be fetched and compared against the one the page loaded.

## `pixels.compared.subpixel`

subpixel says how much of the difference the comparison weighed is a displacement of less than one pixel, which `registered` cannot reach: that sweep scores whole-pixel offsets of two histograms of marked edges, one entry per row and per column, and a half-pixel displacement does not shift such a histogram but splits one entry into two at halved contrast, so the best whole-pixel offset stays at zero and says nothing about it. This channel resamples instead. It displaces one of the two pictures by half a pixel — across, down, or both, in either direction, on each side in turn — at the pixels the comparison found to differ, compares again at the same delta E the comparison used, and keeps the one displacement that stops the most of them differing. `read` is `displaced` with `accounted`, how many of those pixels stop differing, `by`, the displacement in pixels, and `resampled`, which of the two pictures was displaced; `still` where there were differing pixels and no half-pixel displacement of either picture stops any of them; and `unread` where the comparison found nothing differing in what it weighed, so no difference stood to be accounted for, or where no reading of the levels was taken at all.

Nothing is left out of the comparison for this and no count of this answer is reduced by it. `accounted` names a part of `compared.differing` and is never taken out of it, and it is read off the weighed difference alone — the mask after both exclusions — so neither the glyph pixels `compared.text` accounts for nor the contour pixels `compared.artwork` accounts for are among them, and this statement counts no pixel either of those two channels counts. That is deliberate and not an omission: a page that truly draws a rule half a pixel from where the design states it renders the same difference as a renderer that spreads a hairline the other snaps, and nothing in two pictures tells those two apart, so removing the pixels would remove the only evidence of the error along with the artefact. Which of the two it is is decided where the geometry is read and not here: a length the page declares is held to half a pixel, where a departure names it, and a length only the rendered box states is held to two, where an authored error of half a pixel escapes that reading as well as this one.

`accounted` ranks nothing, and it is not a figure to compare two builds of one region by. It is the part of one build's difference that one resample of one picture accounts for; it moves with how each renderer rasterises what that build draws rather than with how close the build is to the design; and one resample carries one displacement, so a region whose rules are displaced on both axes is understated by it. Read `compared.differing` for how far the page is from the design, and read this beside it for how much of that distance is two renderers disagreeing about which device row one edge falls on. Measured on one 658x171 plot area of a dashboard screen, all 1082 of its differing pixels were four 1px gridlines whose centres fall on a half-pixel boundary, where the colour agrees and the ink agrees to between 0.1 and 3.3 per cent.

## `pixels.compared.differing` and `pixels.compared.unattributed`

compared.differing counts the differing pixels the comparison weighed, and never the pixels it left out of itself: the glyph pixels of every text node are left out on both sides and the differing ones among them are counted in compared.text.differing alone, and the contour pixels of every box the page draws from an asset are left out where the type channel has not already left them out, and the differing ones among those are counted in compared.artwork.differing alone. The two exclusions partition what the comparison left out of itself, so a reader adds the three to get every pixel of the shared region the two pictures differ in, once each, and reads none of the three for another. The third of them is not comparable between two builds of one design, for the reason its own section gives. compared.subpixel is not a fourth term of that sum and adds nothing to it: it accounts for a part of differing itself, and what it names stays inside differing. That sum is a floor on the difference between the two pictures wherever outside.left reads out, for the reason the section above gives: the glyph channel, the artwork channel and the rows and columns nobody weighed are three separate remainders, and a count is short of the whole by all of them. Every pixel in differing has an address. compared.unattributed says how many of them fall outside the box of every pair this region was read through, so differing less unattributed is what the pairs account for, which is the sum of the differing of pixels.pairs, each pixel counted once because a pixel inside two boxes is owned by the smaller of them. A differing pixel is therefore either inside the box of a pair the answer reports or counted in unattributed, and the differences and unattributed lists are the places of them that stand out from the picture they sit in rather than a second count of them: a region those lists do not name is one chance explains, never one the answer forgot.

That sum is also the one figure of this answer that says how far the page is from the design, and the one to
rank two builds of one region by, which `measures.closeness` states in the answer itself. It is a
measurement of the two pictures and of nothing else, so it cannot be inverted by a seat the pairing took or
refused, by a statement the check declined to weigh, or by a design node the pairing never reached — which
is what `verdict`, `departures`, `unpaired` and `quality.score` are each read off, and why each of those
ranked two builds of one section the other way round from this figure at least once. Two readings of it rank
each other only where both cover the same region at the same scale and read the same design through the same
design source and document, which is the restriction `quality.comparison` states for the counts and which
holds here for the same reason: a source that reports different nodes pictures a different region. Where
`outside.left` reads `out` it is a floor, which is the case the section above sets out, and a floor ranks two
builds only where both readings left nothing outside; where `pixels.compared` is null no comparison was made
and this answer carries no closeness figure at all, which `pending` names rather than a zero. It ranks and it
names nothing to fix: what to edit is `departures`, `readings` and `unexplained`.

## `pixels.pairs`

Each pair in pixels.pairs also says cut, the two boxes its crops were cut at rather than the one box the pair names: inPage in the page picture and inDesign in the design picture, each grown past the node’s own box by what the design states paints outside it, which is the reach of its drop-shadows (offset, blur and spread), of a layer blur and of a stroke drawn outside or centred, and nothing at all for a node that paints only inside itself, because a crop cut at the box cannot show a shadow that falls under it and a reader who looks at one believes they have seen the thing the finding is about; grew says which of four that was, nothing with the reason, whole with outside, the reach in the design’s own units, short with outside, held, as much of that reach as both crops could keep, and the reason the edge of one of the two pictures cut into it, or unstated with outside, the reach the design does state and the crops hold whole, and unstated, what the design never stated to reach by, which is a shadow it states no spread for, whose spread could pull the shadow in or push it past that blur, so a crop that shows the whole of its subject cannot be mistaken for one cut at a picture’s edge nor for one holding only the part of the reach the design put a number on; both crops grow by the same reach, each scaled in its own picture, so the two still name one region; or the page box alone with the reason the design side states none; and registered, what the two crops say about one another, which is measured with dx and dy, the offset at which the edges of the two agree best, searched sixteen pixels either way, together with atZero and atOffset, the agreement at no offset and at that one, so a reader of one pair can tell a comparison that is in register (dx and dy zero, and nothing better off it) from one whose two crops are merely the same size, and tell both from a pair whose crops carry nothing to register, where atZero and atOffset are equal. A better offset is not on its own a claim that the two crops picture one drawing, so where the best offset is past the displacement floor and beats no offset, the two crops are compared again shifted by it: unlike carries that offset with agreeing, the share of the marked edges of the busier crop that land on a marked edge of the other once shifted, apart, the share of the pixels the two then share that still differ, and the reason, where shifting it does not bring them into agreement, which is a node drawing something other than what the design states and never a node that merely moved; or unread with the reason none of that could be read, which is a weaker claim than a pair that kept no crop at all and says so in pictures.

## `readings[].seen[].stated`, `readings[].seen[].design` and `readings[].seen[].displaced`

A reading names two nodes, and they answer two questions. stated is the node the design states the hint of, which never moves. design is the node the finding is reported at, and it is the same node unless the pass read the node that was stated as merely displaced: where the two crops of that node agree better at an offset than where each sits, it draws what the design states and sits elsewhere, so the fault is in whatever moved it rather than in it, and the finding is reported at the nearest node above it that holds it and did not shift with it. displaced says that, with by naming how far the two crops agree better, and it is null where nothing of the sort was read. Where every node that holds it shifted with it, displaced answers unattributed and the finding stays where it was stated: a pass that cannot say what moved something does not move the finding to a guess.

## `unexplained`

`unexplained` lists differing regions that no violated statement explains at the pictured width. A statement read on one cover member applies only to that member.

The comparison reports differences beyond what chance explains. For each region, match both
`design` and `target` to the reading’s `stated` and `says.page` at that width. For an unscored
hint without a `says.page`, use `hint.target`. For example, if a
`div` and an `svg` share a design node, a radius honoured on the `div` contributes nothing to
`contradicts` on the `svg`. A violation on the `div` cannot remove the `svg` from this list either.

Read `says` to see what the check established.

- `unstated` means no statement names this pair at this width.
- `honoured` means every statement about this pair held and the pixels still differ.
  For a group that hugs its children, check the child boxes, borders
  and padding. The measurements alone cannot identify the cause or justify a fixed size.
- `unscored` means at least one statement about this pair was advisory or never scored.
  `why` gives the counts for each.
- `unnamed` means the pixels fall outside every node’s box on both sides.
- `moved` means the crops agree better after a shift. The check reports this before considering
  violations, so look for what moved the node.

For both `honoured` and `unscored`, `contradicts` lists the honoured statements using the same
cause identity as `readings[].cause`. It is empty if none held. These findings do not change the verdict.

Each entry carries the box, pixels weighed and differing, `expectedByChance`, source location and
crops where available. `why` states which width the check could compare. `registered` repeats the
offset and agreement measurements from `pixels.pairs`, or explains why they were unread. A small
offset can fall below the threshold for `moved`; `why` then says so with the offset it measured,
because no statement the check weighs compares where a node sits, so a node a pixel or two from
where the design puts it is a difference `departures` cannot carry at any count. Where both layout
boxes are available at the pictured width, `why` reports any difference in their dimensions, under
every `says` and not only `honoured`: a region whose statements reached no verdict is the one a
reader has least other evidence about. Open the crops to inspect their colours.

What an entry does not say is which of two things made its pixels differ, and nothing this pass keeps says it either. Two rasterisers drawing one shape disagree along the edge of its ink, at no offset, in a band one pixel deep, and a page that draws a corner at the wrong radius, a stroke one pixel wide where the design states two, or a node one pixel across from where the design puts it disagrees in the same place, at the same offset, in a band of the same depth. Measured against the crops this answer keeps, those are one reading: neither the shape of the difference in the diff mask, nor registered, nor how much of that difference falls on a marked edge of either crop tells them apart. So no entry is named as probably-noise and none is held back for looking like it, because a heuristic that hid one of them would hide the other, and fourteen icon edges listed beside one divider that is really wrong is a worse answer than fourteen icon edges listed beside one divider that is not listed at all.

The one thing that ranks them is pixels and differing read together, and it ranks rather than decides. A rasteriser disagrees at the edge of ink and agrees in its interior and in the ground around it, so it never makes the whole of a node’s own compared area differ; an entry whose differing is its pixels is a node nothing inside its box agreed about, which is what a page painting a flat area the wrong colour looks like and what two rasterisers of one shape do not. The converse is not true and must not be read into it: a node the page paints the wrong colour inside an outline differs over no more of its box than two rasterisers of that same outline differ over, so a small differing against a large pixels says only that the disagreement is confined to the ink, never that a rasteriser is what confined it. expectedByChance answers none of this, because what it asks is whether this region differs more than the picture it sits in differs, which an edge two rasterisers disagree along answers as readily as a defect does, and which a small defect in a picture that also holds a large one answers no to; it is a test of whether a region stands out from its picture and never a test of which side drew the wrong thing.

Telling the two apart would take something this pass does not keep: the shapes rather than their pixels. Where the design states an image fill and the page paints an image, the two name sources that are comparable, and one source named on both sides settles it, because one asset drawn twice can differ only in how it was drawn. Where the design states a vector and the page draws an outline of its own, nothing kept here names what either of them drew, and settling it would mean exporting the design node’s geometry and comparing it to the page’s, which is a second export and a second comparison rather than a reading of the pictures this answer already holds.

## The widths a reading holds over

The pixel pass pictures the region at the one width the design states, so a reading at any other width carries no crop and no displacement of its own and says unread, naming the width the pass did picture at, rather than carrying the crops of that width as its own. A statement the check reads again at the next interval and answers identically at is one fact and is reported once, carrying the run of widths it holds over rather than one entry per interval, because the page is read at as many widths as its structure changes at and a reader counting entries would otherwise read one theme as ten. Only an identical statement is joined that way — two readings that differ in anything a reader would act on stay two entries, and so do two runs of widths a reading holds over with a gap between them, since a width nothing was read at is not a width the statement holds at. widths names each reading behind the entry, so the run it claims can be checked against the widths that stated it.

## `behind`

behind states, once for the whole answer, the four design_query calls this answer rests on, because each of them is one fact about this run and two of them were copied into every place a cause was read at, which cost a reader more than the readings themselves. Each names the from, the route and the revision, and carries a where a reader runs as it stands or narrows further. ballots reaches the ballots behind the pair a reading was taken through, which are not inlined because they are long; assets reaches the crops kept at one finding; findings reaches one row per place a cause was read at, which is the whole of readings and of the seen under them a page at a time; and unexplained reaches one row per region the comparison found differing. The where of findings and of unexplained names the region this answer states in region and nothing else, because a route and a revision retain the rows of every region ever checked under them, so a query of those two alone answers the rows of all of them rather than of the region in hand. behind is null where no pairing was read back, which is the one case in which there is no reading to ask anything about, so a reader is never handed a query that would match nothing.

The where of ballots and of assets is spelled over the design node the design states the hint at, which the reading names in stated, and a reader substitutes that key and never the one in design: the two differ exactly where the pass read the stated node as displaced and the finding was reported at whatever moved it, and the ballots, the pixel evidence and the crops all stay at the node the statement was made at, because the mover is where the fault is and not where the evidence was taken. A crop is filed under the design node the pass cut it at, which is the node assets names in picturedNode.

What a row of assets opens is that row’s own answer and never a promise this field makes: file carries the path to open it at, reclaimed says when the sweep took the bytes and carries no path, because a digest whose file is gone must not be shaped like one a reader can open, and unread carries the reason the folder those bytes are kept in could not be read at all. So a reader opens a crop by the rows that answer file and reads the other two as the two different ways there is nothing there to open.

## `unsent`

Each list cut by the limit has an `unsent` row. `field` names the list, `total` counts its entries before
the cut, `held` counts the entries returned, and `left` counts the rest. `reach` tells you how to get more.
For `unexpressible`, `unpaired`, `tentative` and `lost`, raise `limit` up to the maximum. A complete list has no row.

findings is the findings call behind states, one row per place a cause was read at, in a total order, paged by limit and cursor, so a list it names is read whole a page at a time under any cap; it is the route for departures, readings, readings.seen, places and honoured, each of which is a column of those rows or a grouping of them — cause is the identity readings groups by, the place columns are what places carries, and verdict is what tells the honoured causes from the rest. unexplained is the unexplained call behind states, for the list of the same name. limit is this call again with a higher limit, which is the route for the lists the check writes no rows of: the crops cut at a pair are reachable as rows in assets through behind, and what the pass measured there is not. unreachable is that same route run out — the list holds more entries than the highest limit this call takes, so a higher limit carries more of it and no call of this tool carries the whole of it, and a reader is told so here rather than left to find it out at the cap. It is named only for a list no row table carries, because a list findings or unexplained reaches is reached whole however long it is.

A list nothing was cut from carries no row, so an empty unsent says this answer carries every list of it whole. The cap belongs to whatever serves the answer rather than to this tool, so a reader after one list in full raises limit until unsent names it no longer, or follows reach. readings is cut as whole causes in the queue order, never by taking the places of a cause apart from it before the causes behind it, so the causes it holds are still the ones to edit first; readings.seen counts the places left over every cause, the ones under a cause this answer holds and the ones under a cause it does not. Nothing is left out without a row of its own, and the verdict and tallies cover the full run even when the answer carries only one page.

## Field index for external_design_check

Start with **Check**. Square brackets list possible words for a field. A bold record includes its fields.
Parentheses point to the fields of a nested object or one list entry.
Each record lists the fields you can encounter across cases. Some are optional or mutually exclusive.
For the inventory and declarations see the [get field index](absences.md#field-index-for-external_design_get).

- **Check** — `region` (Ref), `verdict`, `pairing` (Revision), `quality` (Quality), `measures` (Measures), `behind` (Queries), `unsent` (Cut), `departures` (Departure), `outscored` (Outscored), `tentative` (Pair), `lost` (Pair), `addressed` (Addressed), `readings` (Reading), `unexplained` (Difference), `unexpressible` (Declined), `intervals` (Interval), `places` (Target), `honoured` (Ref), `pixels` (Pixels), `pictures` (Folder), `unpaired` (Ref), `measured`, `sampling`, `transportCut` (Gap), `unserved` (Gap), `pending` (Ref), `unreached` (Failure), `unread` (Missing), `served` (Document)
- **Ref** — `model`, `key`
- **Revision** — `read` [stored | repaired | unaged | unvouched | unpaired], `revision`, `age`, `from`, `moved` [keys | page | design | content | unseen], `why`, `reason`
- **Measures** — `closeness`, `verdict`, `departures`, `unpaired`
- **Quality** — `comparison`, `measures`, `score`, `distance`, `nodes`, `seated`, `kept`, `localisation`, `missed`, `invented`, `fit`, `decided`
- **Queries** — `ballots` (Query), `assets` (Query), `findings` (Query), `unexplained` (Query)
- **Query** — `from`, `route`, `revision`, `where`
- **Cut** — `field` [departures | outscored | tentative | lost | addressed | readings | readings.seen | unexplained | unexpressible | unpaired | intervals | intervals.hints | intervals.unexpressible | intervals.unevaluable | places | honoured | pixels.differences | pixels.unattributed | pixels.pairs | pixels.sides | pixels.unweighed], `total`, `held`, `left`, `reach` [findings | unexplained | limit | unreachable]
- **Pair** — `design` (Ref), `page` (Ref)
- **Addressed** — `design` (Ref), `address` (Address)
- **Outscored** — `design` (Ref), `page` (Ref), `candidate` (Ref), `seated`, `fits`, `why`
- **Address** — `names` [node | unit | unread], `node` (Ref), `unit` (Ref), `members` (Ref)

### Widths and design sources

- **Interval** — `design` (Frame), `governs` (Band), `interval` (Run), `width`, `hints` (Hint), `unexpressible` (Declined), `unevaluable` (Skipped)
- **Frame** — `file`, `node`
- **Band** — `from`, `to`
- **Run** — `from`, `to`, `fromEdge` [range | declared | declared-unproved | bisected | unestablished], `toEdge` [range | declared | declared-unproved | bisected | unestablished]
- **Declined** — `kind`, `target` (Ref), `design` (Ref), `refused` (Refused), `statedPx`, `reason`
- **Skipped** — `key`, `reason`
- **Gap** — `width`, `instead`, `reason`
- **Failure** — `designSource`, `reason`
- **Missing** — `frame` (Frame), `facts` [text | fills | autoLayout | clips | stroke | effects | opacity | reflow | sizing | constraints | tokens | ink | children], `reason`, `designSource`, `call`, `instead` (Retry), `how`, `deadline`, `shape`, `detail`, `nodes`
- **Retry** — `mcp`, `calls`, `file`, `node`, `pass`, `tools`
- **Document** — **Supplement**, `frame` (Frame), `supplement` (Supplement)
- **Supplement** — `readerFormat`, `readerStatus` [current | older | newer | unknown], `designSource`, `age`, `read`, `why`

### Readings and source locations

- **Reading** — `cause` (Cause), `weighs` (Weight), `seen` (Observation)
- **Cause** — `kind`, `states`, `answer` (Answer)
- **Answer** — `answered` [scored | absent], `verdict` [honoured | violated | advisory], `observed`, `because` [untargeted | unpaired | unscored]
- **Weight** — `weighed` [pixels | excluded | none], `pairs`, `pixels`, `differing`, `excluded`, `reason`
- **Observation** — `design` (Ref), `stated` (Ref), `displaced` (Shift), `interval` (Run), `widths`, `hint` (Hint), `says` (Finding), `place` (Place), `pixels` (Evidence), `pairing` (Pairing), `assets` (Assets)
- **Shift** — `moved` [by | unattributed], `shifted` (Ref), `mover` (Pair), `by` (Offset), `why`, `unread` (UnreadShift)
- **Offset** — `dx`, `dy`
- **UnreadShift** — `node` (Ref), `reason`
- **Finding** — **Answer**, `page` (Ref), `cover` (Cover), `address` (Address), `stands` [confident | unconfident | tentative | covered | outscored]
- **Cover** — `id`, `level`, `scope` [member]
- **Pairing** — `page` (Match), `source` (Match)
- **Match** — `read` [scored | carried], `by` [stamp | cascade | vote | name | declared | residue], `confidence`, `margin`, `through` (Ref)
- **Assets** — `kept` [asked | none], `took` [fresh | stored]
- **Place** — `placed` [source | unresolved | unread | unsought | untargeted], `target` (Ref), `source` (Source), `component` (Component), `reason`
- **Target** — `target` (Ref), `source` (Source), `component` (Component), `unread`
- **Source** — `file`, `line`, `column`, `component`, `props` (Prop)
- **Prop** — `name`, `kind` [token | text | enum | boolean | node], `values`
- **Component** — `state` [named | stale], `name`, `importLine`, `specifier`, `exported`, `relation` [equivalent | contains | part-of | related], `confidence`, `rank` (Rank), `renders`, `key`
- **Rank** — `score`, `usedBy`, `routes`

### Pictures and comparisons

- **Pixels** — `page`, `design`, `compared` (Comparison), `differences` (Area), `unattributed` (Area), `pairs` (Crops), `sides` (Sides), `unweighed` (Sides), `unread` (UnreadPicture)
- **Comparison** — `region` (Box), `outside` (Outside), `scale`, `differing`, `unattributed`, `text` (Exclusion), `artwork` (Artwork), `subpixel` (Subpixel)
- **Box** — `x`, `y`, `w`, `h`
- **Outside** — `left` [nothing | out], `page` (Uncompared), `design` (Uncompared), `reason`
- **Uncompared** — `pixels`, `rows`, `columns`
- **Exclusion** — `left` [out | unread], `pixels`, `differing`, `reason`
- **Artwork** — `left` [out | unread], `pixels`, `differing`, `reason`, `seen` (ArtworkSeen)
- **ArtworkSeen** — `target` (Ref), `design` (Ref), `drawn` (Asset), `stated` (StatedArtwork), `box` (ArtworkBoxes), `interior` (Box), `agrees` (Agreement)
- **Asset** — `kind` [image | svg | video], `source`, `natural` (Natural)
- **StatedArtwork** — `kind` [frame | group | text | vector | image | instance | component], `source`, `fit` [cover | contain | none]
- **Natural** — `w`, `h`
- **ArtworkBoxes** — `page` (Box), `design` (Box)
- **Agreement** — `read` [contours | unread], `onTheContours`, `differing`, `weighed`, `apartFromTheContours`, `leftOutAsText`, `reason`
- **Subpixel** — `read` [displaced | still | unread], `accounted`, `by` (Displacement), `resampled` [page | design], `reason`
- **Displacement** — `dx`, `dy`
- **Area** — `level` [asset | shot | screen], `target` (Ref), `design` (Ref), `box` (Box), `expectedByChance`
- **Crops** — `level`, `target` (Ref), `design` (Ref), `box` (Box), `cut` (Bounds), `pixels`, `differing`, `excluded`, `pictures` (Pictures), `registered` (Registration)
- **Sides** — `target` (Ref), `design` (Ref), `box` (Box), `grew` (Extension), `pictures` (Pictures)
- **Bounds** — `sides` [both | page], `inPage` (Box), `inDesign` (Box), `grew` (Extension), `reason`
- **Extension** — `grew` [nothing | whole | short | unstated], `reason`, `outside` (Insets), `held` (Insets), `unstated`
- **Insets** — `top`, `right`, `bottom`, `left`
- **Registration** — `put` [measured | unlike | unread], `dx`, `dy`, `atZero`, `atOffset`, `agreeing`, `apart`, `reason`
- **Folder** — `held` [folder | unread], `folder`, `suffix`, `reason`
- **Pictures** — `pictured` [crops | sides | unread], `page`, `design`, `difference`, `alike`, `reason`
- **UnreadPicture** — `level`, `at` (Ref), `reason`
- **Evidence** — `saw` [differences | nothing | undistinguished | unweighed | excluded | unread], `differences` (Area), `pictures` (Pictures), `pixels`, `differing`, `reason`, `excluded`, `unread` (UnreadPicture)
- **Difference** — `design` (Ref), `target` (Ref), `box` (Box), `pixels`, `differing`, `registered` (Registration), `expectedByChance`, `says`, `why`, `contradicts` (Cause), `place` (Place), `pictures` (Pictures)

### Hints by kind

Look up a hint’s `kind` below.
All kinds except `setup` carry `target` and `design`. A name in parentheses applies
when the value is an object, even if another case accepts a string.

- **Departure** — **Hint**, `suspect`
- **Hint** — `kind`, `target` (Ref), `design` (Ref)
- **Hint** (`flow`) — `axis`, `wrap`, `align`, `justify`
- **Hint** (`gap`) — `axis`, `amount` (Spacing)
- **Hint** (`pad`) — `top` (Spacing), `right` (Spacing), `bottom` (Spacing), `left` (Spacing)
- **Hint** (`fill`) — `share`, `basis`
- **Hint** (`align`) — `push`
- **Hint** (`bleed`) — `frame` (Ref), `sides` [top | right | bottom | left], `to`
- **Hint** (`reflow`) — `on`, `holds`, `becomes`, `arranges`, `order` (Ref)
- **Hint** (`media`) — `as`, `ratio`, `size`, `fit`, `decorative`
- **Hint** (`type`) — `token` (Token), `leading` (Token), `tracking` (Token), `typeface` (Typeface), `slant`, `weight`, `measure`, `lines` (Lines), `trim`
- **Hint** (`text`) — `says`, `renders`, `difference`, `otherwise`
- **Hint** (`paint`) — `stack` (Paint)
- **Hint** (`stroke`) — `align`, `weight` (Token), `color` (Token), `sides` (Stroke)
- **Hint** (`radius`) — `corners` (Corner)
- **Hint** (`reach`) — `axis`, `pads` (Padding), `discriminates`
- **Hint** (`square`) — `step` (Token)
- **Hint** (`growth`) — `axis`, `states`, `builds`, `discriminates`, `authored` (Name)
- **Hint** (`effect`) — `layers` (Effect)
- **Hint** (`control`) — `role`, `behaviours`
- **Hint** (`painted-by`) — `parent` (Ref), `layer`
- **Hint** (`setup`) — `kind`, `need`, `run`
- **Hint** (`escape`) — `property`, `states` (Name), `built` (Name), `read` (Declaration), `departure` (Attribution), `refused` (Refused)

### Values inside hints

- **Token** — `token`, `as`, `binds` (Binding), `utility`, `color`
- **Binding** — `rung` [variable | style], `name`
- **Spacing** — **Token**, `fitted`
- **Typeface** — `states` (Face), `asks` (Request), `draws` (Drawn)
- **Face** — `family`, `style`
- **Request** — `renders` [family | deferred], `family`, `to`, `stack`
- **Drawn** — `drew` [family | deferred | default | unread], `family`, `absent`, `to`, `why`
- **Lines** — `lines`, `at`
- **Paint** — `layer` [solid | gradient | image | shadow], `color` (Token), `angle`, `stops` (Stop), `source` (Ref), `fit` [cover | contain | none], `repeat`, `token` (Token), `inset`
- **Stop** — `color` (Token), `at`
- **Stroke** — `side` [top | end | bottom | start], `weight` (Token)
- **Corner** — **Token**, `corner` [top-left | top-right | bottom-right | bottom-left], `radius` (Token)
- **Padding** — `names` [stated | holds-more-than-it-fixes | unread], `amount` (Token)
- **Name** — `authored` [token | utility | variable | style | nothing-nameable], `token`, `utility`, `variable`, `style`
- **Effect** — `layer` [inner-shadow | drop-shadow | layer-blur | background-blur], `x` (Token), `y` (Token), `blur` (Token), `spread` (Token), `color` (Token), `radius` (Token)
- **Declaration** — `token`, `property`, `declared`
- **Attribution** — `renders`, `suspect` [design | undecided]
- **Refused** — `reads` [colour | length | word | spelled | unit | unanswered | otherwise | unsized | two-axes | padding | unreadable | unread | unmeasured | unstatable | other-layer]
- **Refused** — `agreement` [agrees | differs | unstated], `states`, `renders`, `tolerance`, `bound` (Nearness), `rendered` (Nearness), `nearest` (Nearness), `tokens`, `alpha` (Alpha), `unread` [design | page | both]
- **Refused** — `px`, `roles` [spacing | color | font-size | line-height | letter-spacing | radius | size | border | shadow], `named`, `nearest` (Span), `step`, `base`
- **Refused** — `said`, `names`, `answers` (Spacing), `across`, `along`, `axis` [width | height], `built`, `properties`, `layer`, `painted`
- **Refused** — `stated`, `explained`, `residuals`, `counted`
- **Nearness** — `token`, `authored`, `deltaE`
- **Span** — `token`, `px`, `off`
- **Alpha** — `design`, `page`
