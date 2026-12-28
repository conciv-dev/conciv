# What each absence means

Every claim here was read off a live call against the playground on `/about-us`.

## The four `accounted` states

`accounted` is what the page owes, read off the design alone. `state` is what is owed at that node and
`identity` is what the matcher established; they are kept apart so that a picture discharging an
obligation never erases the record of a failed match.

| state       | what it says                                                                                                                                                                                                                                                                                                        |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `on-page`   | a stored pairing names the node.                                                                                                                                                                                                                                                                                    |
| `covered`   | an ancestor's page crop and design crop are the same bytes, which discharges every unit beneath it that is not itself `on-page`. Those appear as a count in `covers` on the ancestor's row rather than as rows of their own. A covered unit still counts in `units`, so deleting work never improves a number here. |
| `unmatched` | the matcher found no counterpart. That is what it says — not that the thing is missing from the page. This is the only state that is work.                                                                                                                                                                          |
| `unchecked` | nothing was established at all. It claims nothing whatever: an inventory full of `unchecked` is a statement about this tool and never evidence that a page is empty. Its `at` is empty, because a width beside it would read as a claim it does not make.                                                           |

`at` names the widths the state was established at, and `covers` the units a picture discharged with the
width run that discharge governs — so a card that matches at one width claims nothing at another.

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
