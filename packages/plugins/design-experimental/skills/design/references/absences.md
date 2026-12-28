# What each absence means

Every claim here was read off a live call against the playground on `/about-us`.

## The four `accounted` states

`accounted` is what the page owes, read off the design alone and informative before a page exists. `state`
is what is owed at that node and `identity` is what the matcher established; they are kept apart so that a
picture discharging an obligation never erases the record of a failed match.

One row per design node that is an accounting unit or holds one, naming the FOM node key to pass back as
`region`, the parent, the layer name, the role — `text`, `graphic` for an image or a drawing counted as one
however many paths it holds, `surface` for a node that paints of its own, `group` for one that paints
nothing and only holds — and `units`, the accounting units at or under that node including itself, so the
region root carries the total.

| state       | what it says                                                                                                                                                                                                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `on-page`   | a stored pairing names the node.                                                                                                                                                                                                                                                                                    |
| `covered`   | an ancestor's page crop and design crop are the same bytes, which discharges every unit beneath it that is not itself `on-page`. Those appear as a count in `covers` on the ancestor's row rather than as rows of their own. A covered unit still counts in `units`, so deleting work never improves a number here. |
| `unmatched` | the matcher found no counterpart. That is what it says — not that the thing is missing from the page. This is the only state that is work.                                                                                                                                                                          |
| `unchecked` | nothing was established at all. It claims nothing whatever: an inventory full of `unchecked` is a statement about this tool and never evidence that a page is empty. Its `at` is empty, because a width beside it would read as a claim it does not make.                                                           |

`at` names the widths the state was established at, and `covers` the units a picture discharged with the
width run that discharge governs and the width the picture was taken at — so a card that matches at one
width claims nothing at another.

Measured on `/about-us`: 44 rows over 22 units, `role` spread `group` 22, `text` 10, `graphic` 8,
`surface` 4, and the `unmatched` keys equal to `unpaired` exactly. Rows outnumber units because a node
that merely holds a unit gets a row too.

**`accounted` can be empty.** Measured against a design this page does not implement, served from a
stored read 58 hours old with `served.designSource: 'unknown'`: zero rows, beside 60 entries in
`unpaired`. So an empty inventory is not a page that owes nothing — check `served` first, and fall back
to `unpaired`. Whether a successful `reread` repopulates it is **not established**: the re-read this was
tested with was refused by Figma with a 429, and the answer said _"nothing the store held was dropped"_,
so a refused `reread` at least costs nothing.

## Yours to act on

| field                     | what it says                                                                                                                                                                                 |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unpaired`                | design nodes with no page partner. Build them, or find why the match failed.                                                                                                                 |
| `hints`                   | what the design states and the page does not honour. Emitted only for a design node the pairing already paired, and only where the page departs — which is why an unbuilt page answers zero. |
| `departures` (check only) | the hints the check answered violated. The field to count a page's faults in; a page that matches empties it.                                                                                |

## Facts about the instrument, not about your page

| field                     | what it says                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unreached`               | a design source could not be reached at all. Measured: `"the design at OeGlUQ32uOTCQS1uxqMzTL/2547:18347: Figma answered 429: Rate limit exceeded could not be reached"`. A frame that does not arrive is named here rather than silently dropped, so read it before concluding a frame states nothing.                                                                                                                     |
| `unread`                  | the design source answered and does not carry a fact, one entry per reason, each naming the facts it covers. Measured: `facts: ['tokens'], how: 'uncarried'`, because Figma refused `/v1/files/:key/variables/local` with a 403 missing-scope error, so every bound variable in that design reads as unnamed. An empty list means it carried everything it is asked for — silence and agreement are different answers here. |
| `unserved`                | a width no measurement came back for. Empty in every call made while writing this.                                                                                                                                                                                                                                                                                                                                          |
| `pending`                 | page nodes still outstanding. Empty wherever `measured` names a width, `unserved` is empty and `unanswered` is empty.                                                                                                                                                                                                                                                                                                       |
| `intervals[].unevaluable` | the design states nothing at that width.                                                                                                                                                                                                                                                                                                                                                                                    |
| `unexpressible`           | carried nothing in any call made while writing this, so it is not described here. Read its own entries if you get any.                                                                                                                                                                                                                                                                                                      |

## The three `served.read` states

`served` says where the design itself came from, and `read` is the one field that says whether
anything checked it.

| read        | what it says                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `fresh`     | the design source was read on this call, and `age` is 0.                                                                                                                                                                                                                                                                                                                                                                             |
| `stored`    | the design came from the store and the version call confirmed the store holds the version the file stands at. `age` is how old that read is and not how stale it is: a checked stored read is as current as a fresh one.                                                                                                                                                                                                             |
| `unchecked` | the design came from the store and nothing confirmed it, either because the version call did not answer or because it answered and named no version. `why` says which, and quotes what answered. The design may have moved on by anything at all, and `age` is still worth reading, because 14 hours unchecked and 20 seconds unchecked are different facts. Pass `reread` to drop the held design and read the design source again. |

A read nothing verified is never shaped like one that was verified, so a reader that handles `served`
is made to handle this one rather than finding it by joining `read: 'stored'` to an entry of
`unreached` by hand. The fact has exactly one home for the same reason: `unreached` no longer names
the version call, because `read` and `why` say the whole of it.

The check is `/v1/files/:key/versions`, which answers one id, and not `/v1/files/:key`, which answers
a whole document to read one field off it. That matters because the two are refused separately.
Measured on a starter plan: `/v1/files/:key` and `/v1/files/:key/nodes` both answer
`429 {"err": "Rate limit exceeded"}` with `retry-after: 346394` (96 hours), `x-figma-plan-tier:
starter` and `x-figma-rate-limit-type: low` — a plan quota, not a missing scope — while
`/v1/files/:key/versions` answers 200 through the same refusal. So a design can be confirmed current
while it cannot be read again: expect `read: 'stored'` beside a `reread` that is refused and costs
nothing. `unchecked` is what is left when even that one call does not answer, or answers without naming a
version. Either way the held design is served: a version this call could not establish never forces a
reread, because one dead call would otherwise re-read every design on every call for as long as it
stays dead, and the measured refusal lasts 96 hours.

`supplement` always reads `unchecked`: it is the store filling in facts a fresh read came back
without, and no version call is made of the design those facts are taken from.

## What `unread.how` says

One entry of `unread` names the facts it covers and how the design source came to not carry them:

- `bounded` when the call was cut short by the deadline it states.
- `refused` when the design source said no.
- `unreadable` when it answered with no content at all.
- `unshaped` when it answered in a shape this design source does not read that fact from, naming that shape
  in `shape`.
- `unparsed` when it answered code the parser refused, naming the first thing it refused in `detail`.
- `unasked` when this design source did not make the call because the design names a node that call cannot
  be asked about, which is the document root a Figma link that names no node resolves to.
- `unspoken` when the call answered and carried that fact for some nodes of the design and not for others,
  naming those others in `nodes`.
- `uncarried` when the call answered in full and its answer does not carry that fact at all, which is how
  the Figma desktop server reports the clip, stroke, effect, opacity, reflow, growth and constraint facts
  the REST API reads.

## What `declared` says

`declared` is what the page itself says about which design node an element was built from, and whether the
evidence agrees. Each entry says which of four it is.

- `corroborated` names the design node and the page node the pairing joined them at, with the confidence and margin of that pair, because a declaration that held is worth saying and not only a silence.
- `contradicted` names the same two and does not substitute what the solve preferred for what the page claimed: paired is the design node the solve put on that element, elsewhere the page node it put that design node on, and either is null where the solve named none, which is the pair being refused rather than reassigned.
- `absent` is a claim naming a key the design the call read holds no node under, which is an id that named nothing or no longer does.
- `unrendered` is a design node a settled pairing named at a source place whose element carries no stamp on this page, so what was written there was swallowed before it reached the DOM, which is this plugin’s own bug and is reported rather than resolved by falling back to matching.

An empty list means the page carried no claim and no settled pairing had written one, which is what every page answered before this existed. It names no version: the design a key names can have moved on since the pairing that earned it, and nothing here detects that.

## The width trap

A single frame is evidence only at the width it was drawn at. Measured on a 1440 frame: every hint of
the answer fell in the one interval covering 1440, and every other interval answered zero hints and one
`unevaluable`, reading _"states no reflow rule anywhere, so the design is evidence at the 1440px it was
drawn at and states nothing at 362px… where a design is responsive it says so in a second frame a
re-layout cannot read"_.

The intervals themselves come from the page's own declared breakpoints, so both their count and their
widths move when the page's CSS does — two readings a day apart gave seven intervals and then six, at
different widths. Read `intervals[].width`, never a list from a document.

Pass both frames in the `design` array. Each governs from its own width up to just under the next.

## No field says the answer is whole

Both tools state what they measured and leave the conclusion to you. `measured` names the widths a
measurement came back at, and it is the positive of `unserved`, which names each width none came back
for, and in a get the widths every frame of the target left ungoverned too, each with its own reason.
`external_design_get` also carries `unanswered`, one entry per design frame whose pairing did not
answer, with the band it governs and why: the page measured nothing in that band, the pairing ran past
the time the call had, the page was read at fewer widths than the call asked for, a design source
answered for part of the nodes, or the pairing answered for part of the design nodes it was given.
`external_design_check` starts no pairing of its own, so it carries no `unanswered`; `pairing` says
which stored one it read back.

None of them says how much the design source carried. Measured: an `external_design_get` against a
design the page does not implement answered every width in `measured`, nothing in `unanswered` and
every node of the design in `unpaired`. A region is yours to judge from `departures`, `unpaired`,
`unexplained` and `unread` together, which is why no field here is a verdict.

## `unexplained`

The pixel pass's own finding: a region that differs with nothing in the vocabulary to account for it.
It carries no verdict and names no hint, so it never closes or blocks a region on its own.

`says: 'honoured'` is the one of the four to read first: every statement the vocabulary makes about
that node was honoured and the pixels differ anyway. That combination is not a departure and scores
nothing worse — it says the channels are blind at that node, not that the page is wrong there.
Measured: a pill row 750px wide against the design's 674px, with the type channel answering
`honoured` because the page's font stack names the face it never drew. `contradicts` names those
honoured statements, in the same `cause` shape `readings` groups by, so the claim the pixels
contradict is in the entry and the places it was read at are one lookup away in `readings`. The other
three `says` carry an empty `contradicts`, and a node with no region over it says nothing at all.

## `unsent`

`unsent` is what the answer left out and how to reach it, one row per list it carries a page of:
`field` names that list in the answer's own spelling, `held` how many entries the answer holds, `left`
how many of its entries the answer does not carry, and `reach` which route reaches the rest, stated as
the route rather than as a sentence per row because one route answers many lists. Every row of this
answer reaches by `limit`, which is this call again with a higher one: no `external_design_query`
source answers hints, places or the accounting an `accounted` row states, so there is no second route
to name and a row that claimed one would be naming a query that answers something else. A list nothing
was cut from carries no row, so an empty `unsent` says the answer carries every list of it whole.

The cap belongs to whatever serves the answer rather than to this tool, so a reader after one list in
full raises `limit` until `unsent` names it no longer. `limit` governs every list at once, so a reader
after a long one raises it on a call narrowed by `region` rather than on the whole frame. The lists it
cuts are `hints`, `unexpressible`, `intervals`, the `hints`, `unexpressible` and `unevaluable` of each
interval it holds, `places`, `accounted`, `declared` and `unpaired`. `intervals.hints`,
`intervals.unexpressible` and `intervals.unevaluable` count over the intervals the answer holds, not
over the ones it cut, whose entries are counted by the `intervals` row above them.

What the answer says about itself is never cut: `measured`, `unserved`, `unanswered`, `pending`,
`unreached`, `unread`, `served` and `regions` come back whole at every `limit`, because they are what a
reader judges the answer's wholeness by and a page of them would make the answer lie about how much of
the work it did. `accounted` is cut from the bottom: its first row is the region's own, carrying in
`units` the total of the accounting units at and under it, so the total is in the answer at every
`limit` and a cut inventory never reads as a smaller design. The verdict in `regions` is read off
everything the pairing read rather than off the page of it that came back, so narrowing the answer
never moves it. Nothing is left out without a row of its own.
