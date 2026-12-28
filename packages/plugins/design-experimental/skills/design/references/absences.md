# What each absence means

Every claim here was read off a live call against the playground on `/about-us`.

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
| `pending`                 | page nodes still outstanding. One entry is enough to make `finished` false.                                                                                                                                                                                                                                                                                                                                                 |
| `intervals[].unevaluable` | the design states nothing at that width.                                                                                                                                                                                                                                                                                                                                                                                    |
| `unexpressible`           | carried nothing in any call made while writing this, so it is not described here. Read its own entries if you get any.                                                                                                                                                                                                                                                                                                      |

## The width trap

A single frame is evidence only at the width it was drawn at. Measured on a 1440 frame: 88 hints at
1440, and at 362, 435, 585, 844, 1034 and 1182 zero hints with one `unevaluable` each, reading _"states
no reflow rule anywhere, so the design is evidence at the 1440px it was drawn at and states nothing at
362px… where a design is responsive it says so in a second frame a re-layout cannot read"_.

Pass both frames in the `design` array. Each governs from its own width up to just under the next.

## `finished` is not completeness

`finished` says only that the call completed the work it set out to do — every width it asked for was
measured, every pairing it started answered. It says nothing about how much the design source carried.
Measured: a `design_get` against a design the page does not implement answered `finished: true` with 52
entries in `unpaired`. Read it beside `unread`; neither alone says the answer is whole.

## `unexplained`

The pixel pass's own finding: a region that differs with nothing in the vocabulary to account for it.
It carries no verdict and names no hint, so it never closes or blocks a region on its own.
