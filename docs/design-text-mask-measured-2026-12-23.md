# The text mask, measured

What leaving text out of the pixel comparison buys, and what it does not. Every number here comes
from a live run against the real playground page and a real Figma design, not from a fixture.

Read the last section before quoting any of this. One thing that looks settled is not.

## Why the comparison leaves text out at all

Figma hints glyphs its own way and the browser the operating system's, so type stated identically on
both sides still differs at every glyph edge. A pixel comparison that counts those differences
reports a departure at every piece of text on the page, and what each side states about its type is
compared in the type channel instead.

So the pass leaves the boxes of text out of what it weighs, on the page side and the design side
alike, and states how many pixels it left out.

## The narrowing: glyph boxes instead of element boxes

The first version left out the whole box of every element that draws its own text. That takes the
background behind the text with it, and a paragraph whose text sits in a child loses the whole
paragraph.

`readDom` now states the boxes the glyphs themselves occupy, from `Range.getClientRects()` over each
node's own text nodes, and the pass leaves out those and nothing more of the node that holds them.

Both maskings, measured over the same two pictures and the same reading, region 1024x476:

|                                    | element boxes                   | glyph boxes     |
| ---------------------------------- | ------------------------------- | --------------- |
| boxes left out                     | 52                              | 56              |
| pixels left out                    | 86,557 (17.76% of frame)        | 75,585 (15.51%) |
| differing inside what was left out | 19,845 — 89.2% of all differing | 17,182 — 77.3%  |
| weighed                            | 400,867                         | 411,839         |
| differing after the mask           | 2,397 — 0.60%                   | 5,060 — 1.23%   |

The whole frame differs in 22,242 of 487,424 pixels either way: 4.56%.

**The narrowing hands back 10,972 pixels, 12.7% of what element boxes left out, and 2,663 of them
are differing pixels.**

## Read that table the right way

The share after the mask goes **up**, 0.60% to 1.23%, and that is the narrowing working rather than
failing. Element boxes looked better precisely because they were hiding more: on this page they
concealed 89.2% of every differing pixel in the frame behind the boxes of 52 elements covering
17.76% of it.

The value of the narrowing is not a lower number. It is 2,663 differing pixels returned to the
comparison that the element-box rule was concealing behind text it had no business claiming.

Two honest qualifications, both measured rather than estimated:

- `clipToMask` rounds every rect outward, which inflates 52 element boxes by 4.45% and 56 glyph
  boxes by 5.29% before overlap — a 0.84 point gap, not the lopsided effect a reader might expect
  from "many small rects". `getClientRects()` returns one rect per line and these are mostly
  single-line labels. The direction is conservative, so the 10,972 handed back is a slight
  understatement.
- The recomputation reproduces the run's own `compared.differing` exactly, 22,242, so it is
  measuring the run's mask. Its glyph totals sit within 1% of the run's reported figures because the
  stored reading is `design_get`'s and `design_check` measured again in its own call. Both sides of
  the comparison come from the same reading, so the difference between the two maskings — the
  quantity this document is about — is unaffected.

## What is NOT settled: whether what the mask removes is mostly hinting

The premise behind masking text at all is that the differing pixels inside text are glyph hinting
and antialiasing rather than real departures. **This is not demonstrated.** A run with a real type
departure would conceal it in exactly the same pixels.

An earlier version of this document claimed the premise was settled by comparing a pair carrying a
`--text-5xl` departure against a pair carrying none. That comparison was wrong and is withdrawn: the
pixel figures came from a run with **zero** type causes, and the type finding came from a different
run — a different door, a different scale, before the glyph fix. Both runs being compared had the
type channel silent, so the contrast said nothing.

Worse, zero type causes does not mean the type agreed. An earlier version of this paragraph said
five hint kinds cannot fire through the door the playground uses. That was measured and it is wrong:
`type`, `align` and `bleed` are not blocked by that door at all — typography size is populated for 15
of 21 text nodes at 1440 and 18 of 21 at 375, `autoLayout` for 43 of 76 nodes, and `clips` is never
null. Those three were silent on these pages because this page and this width do not state them, not
because the door cannot carry them.

What the door genuinely cannot carry is `fill` and `size`, and both already say so: `readGrowthWord`
needs `sizing` or `constraints`, which `readMcpDesign` hard-codes null, and both are reported
`uncarried`.

The real loss beside them is narrower and was undeclared until it was fixed: `readText` discarded a
node's typography whenever it could not read that node's words, so a font size sitting in the same
class list died with the content — six of 21 text nodes at 1440, three of 21 at 375. That one did
report the same as a fact that was read and agreed, which is why it was worth finding.

**The run that would settle it has not been taken.** It needs the REST door, which reads type, and
the glyph boxes, which work. No run has had both: every REST run predates the glyph fix and every
glyph run has been served by the desktop door. Until that run exists, the share of the mask that is
hinting is bounded, not known.

## What this document does claim

- The mask engages, states what it left out, and never reports zero where it could not read.
- The narrowing from element boxes to glyph boxes is justified on its own terms, by the 2,663
  differing pixels it returns to the comparison.
- The division of labour holds: where a type departure exists, the pixel pass masks it and the type
  channel reports it separately, with what the page was observed to render.

Nothing here settles why the remaining pixels differ.
