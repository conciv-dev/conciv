# The bento grid is built from its design

Sixth acceptance run of the design-pairing instrument, and the first since the nine repairs that
followed the Testimonials run (#1821, #1822, #1823, #1825, #1826, #1827, #1828, #1829 and the
`departure.suspect` work in between). The page is `/bento` in `apps/examples/design-playground`,
built from Figma `OeGlUQ32uOTCQS1uxqMzTL`, frames `3678:5045` (Device=Desktop, Mode=Light,
1440x1200) and `3678:5042` (Device=Mobile, Mode=Light, 375x2256), both passed to
`external_design_get` in one array.

Measured against `origin/main` at **b37e7a86cf** ("a reply fits what it promised and names what it
withheld", #1829), which the branch was rebased onto before anything else was done. Every number
below was read off a live call against `http://localhost:3033/bento`, in two headless authorised
pages at 1440x1000 and 375x900.

The two Dark variants, `3678:5044` (Desktop) and `3678:5043` (Mobile), exist and were not built and
not measured. They are out of this run's scope; the page renders in the light theme only.

## Instrument or page?

**8 of 18 findings are the instrument talking about itself. 10 are about the page or the design.**
So the answer is no longer "mostly instrument", and the ratio moved the right way: the Testimonials
run read 11 / 10, this one reads 8 / 10.

The number that matters more than the ratio is what the instrument found that I had not. **Four of
this run's ten page findings were page faults the check named and I closed**, and none of the four
was visible to me at either width: a `<pre>` that silently swapped the font family, a header bar
built as a row where the design states a column, two paddings built at half what the design states,
and a typeface (Plus Jakarta Sans) the design states for text rendered at 4px. Closing them moved
the desktop GOSPA from 0.8429 to 0.8735 and the seat count from 140 to 150 of 189, with
`invented: 0` throughout.

What is left wrong with the instrument is almost entirely one thing, and it is a counting fault
rather than a reading fault: **43 of this run's 73 departures carry `departure: null`** — the
reading itself says nothing differs — and they set the verdict to `broken` alongside the ones that
do. Strip them and the two frames hold 14 page-suspect departures between them, not 73.

|                                                | FAQ (#1812) | Testimonials | this run             |
| ---------------------------------------------- | ----------- | ------------ | -------------------- |
| findings, instrument / page                    | 13 / 8      | 11 / 10      | **8 / 10**           |
| page faults the instrument found and I closed  | 0           | 3            | **4**                |
| departures at the end, both frames             | 1           | 1            | 73 (30 of them real) |
| departures carrying `departure: null`          | —           | —            | **43**               |
| evidential intervals                           | 1           | 2            | 2                    |
| widths measured below 641                      | 0           | 375 and 360  | 375 and 367, always  |
| `unserved` / `unanswered` on the final `get`   | 24 / 2      | 8 / 2        | **0 / 0**            |
| widths or heights written to close a departure | 0           | 0            | **0**                |

## Verdict, GOSPA and intervals at both widths

Final `external_design_check`, one region each, `limit: 60`:

```
3678:5045  Device=Desktop, Mode=Light   verdict "broken"
  pairing  {read: "stored", revision: "308", age: 14508}
  quality  {score: 0.8735038806044161, distance: 23.90776656576536, nodes: 189,
            seated: 150, kept: 150, localisation: 4.4077665657653595,
            missed: 39, invented: 0, fit: 0.9706148895615647, decided: 0.6639897975241266}
  departures 30   of which departure:null 16, suspect:"design" 8
             kinds {escape: 24, gap: 3, reach: 2, bleed: 1}
  unpaired 39   unexplained 13
  measured [1440,367,381,397,452,536,573,583,594,601,623]   unserved []

3678:5042  Device=Mobile, Mode=Light    verdict "broken"
  pairing  {read: "stored", revision: "309", age: 22388}
  quality  {score: 0.8098792297139956, distance: 34.221738651480784, nodes: 180,
            seated: 116, kept: 116, localisation: 2.2217386514807815,
            missed: 64, invented: 0, fit: 0.9808470805906832, decided: 0.6893225961743773}
  departures 43   of which departure:null 27, suspect:"design" 8
             kinds {escape: 35, gap: 3, reach: 2, paint: 2, bleed: 1}
  unpaired 60   unexplained 17
  measured [375,367,397,452,536,573,583,594,601,623,666,716,753]   unserved []
```

`intervals` is a field of `external_design_get`. The final `get` with `limit: 40` answers:

```
3678:5045  governs 1440-end   width 1440  span 1411-1453  hints 40  unevaluable 0
           {flow: 21, escape: 12, reach: 3, painted-by: 1, pad: 1, fill: 1, gap: 1}
3678:5042  governs 375-1439   width 375   span 375-388    hints 40  unevaluable 0
           {flow: 22, escape: 10, pad: 3, reach: 2, painted-by: 1, fill: 1, gap: 1}
accounted  {on-page: 38, unmatched: 2}   unpaired 39   measured [375,1440]
unserved []   unanswered []
unsent [{field: "intervals.hints", held: 80, left: 218, reach: "limit"}, …]
```

298 hints across two evidential intervals, zero `unevaluable` at either frame's own width, and —
new this run — **`unserved` and `unanswered` are both empty on every `get` of the run**. The
Testimonials run's I2 and I3 are closed.

**What the GOSPA score says.** It tracked every edit monotonically in the right direction, as it did
last time. Desktop 0.8429 → **0.8735** over one round of page fixes; the mobile region was first
read after that round and sits at 0.8099. `invented: 0` on every check of both regions at every
revision — the pairing never made a seat up, and all the distance is in `missed` (39 desktop, 64
mobile), which is the honest failure mode.

The mobile region's lower score is not a worse page. It is the micro-UI: the mobile frame draws the
same two fake dashboard windows at 193x131 with text at 2.8px, and 64 of its 180 nodes are the
4-and-5-pixel bars, dots and avatars inside them. `fit: 0.981` says the seats it did take are
better evidenced than the desktop region's; `decided: 0.689` says it refused more of them.

## What was built

`/bento` renders the section as a badge, a heading and five cards in two rows: a 1-column card and
a 2-column card, then three 1-column cards. One file, `src/routes/bento.tsx`, 240 lines, plus one
font added to `__root.tsx`.

**No width and no height is written anywhere in the file.** Every place the design fixes a
dimension is expressed as a relationship instead:

- the two rows are `grid gap-6 lg:grid-cols-3`, and the wide card is `lg:col-span-2`. At 1440 that
  is 368 and 760 against the design's own 368 and 760 — **exact, with no number written**, because
  three equal tracks and two 24px gaps is what 1152 is made of. The Testimonials run reached 752
  against a stated 760 with flex ratios; a grid is the native feature for a grid and lands on it;
- each card's visual panel is `aspect-[343/240] lg:aspect-[368/270]` — two ratios, no lengths;
- the wide card's panel is `lg:aspect-auto lg:grow`, so at desktop it takes the height its row-mate
  leaves it. That is the design's 270 arrived at from the other card rather than transcribed;
- the two check pills the design draws narrower than their neighbour are `w-[86%]` of a `w-11/12`
  column — at 1440 that is 280.0 against a stated 280;
- the colour wheel is `h-3/5 aspect-square`;
- the heading takes `text-balance`. The design draws it at a fixed 760 of 1152; the page gives it
  the whole 1152 and lets `text-wrap: balance` find the break. It renders 2 lines of 48px at 1440
  and 3 lines of 36px at 375, which is the design's 96 and 108 exactly, from a native CSS rule and
  not from a `max-w`.

The icon bubbles in the wide card take their size from what they hold: `rounded-full … p-2.5 lg:p-4`
around an icon, so a 32px icon makes a 64px bubble where the design draws 70 and a 20px icon makes
52 where it draws 48. Nothing restates another element's size.

Measured against the frames, after the four page fixes below:

|         | design @1440     | page @1440       | design @375      | page @375        |
| ------- | ---------------- | ---------------- | ---------------- | ---------------- |
| section | 1440x1200        | 1440x1205        | 375x2256         | 375x2266         |
| badge   | 151x28 @644.5,80 | 152x30 @644,80   | 151x28 @112,32   | 152x30 @111,32   |
| heading | 760x96 @340,124  | 1152x96 @144,126 | 343x108 @16,76   | 343x108 @16,78   |
| card 1  | 368x414 @144,268 | 368x416 @144,270 | 343x368 @16,216  | 343x370 @16,218  |
| card 2  | 760x414 @536,268 | 760x416 @536,270 | 343x440 @16,608  | 343x442 @16,612  |
| card 3  | 368x414 @144,706 | 368x416 @144,710 | 343x368 @16,1072 | 343x370 @16,1077 |
| card 4  | 368x414 @536,706 | 368x416 @536,710 | 343x368 @16,1464 | 343x370 @16,1471 |
| card 5  | 368x414 @928,706 | 368x416 @928,710 | 343x368 @16,1856 | 343x370 @16,1864 |

Every +2 on a bordered box is the same border-box residual the two previous runs reported: Figma
draws a 1px stroke inside the box, CSS `border` with `border-box` adds it. The cumulative +2 per
card down the mobile column is that residual five times over. The heading's 1152 against 760 is the
one width the design fixes and the page declines to write; it is **not** a departure (see P7).
`scrollWidth` equals `clientWidth` at 375, so nothing overflows.

## Instrument — 8

**I1. Variables are unreadable with the token in use.** `unread`, on every call of the run, in full:

> "a bound variable arrives on a node as a variable id and not as a name, so a design source that
> cannot spell that id reads which property the design binds and never what it binds it to, and no
> rung of the naming ladder can match it against a token the project names; this read carried no
> variables table to spell them with, because it answered the design at
> OeGlUQ32uOTCQS1uxqMzTL/3678:5045: Figma answered 403: Invalid scope(s): … This endpoint requires
> the file_variables:read scope could not be reached, so all 41 of the variables the 104 binding
> nodes of this design state are unnamed here and the design is read as binding nothing at all"

`instead` names `{mcp: "plugin:figma:figma", calls: ["get_metadata", "get_design_context",
"get_variable_defs"], file: "OeGlUQ32uOTCQS1uxqMzTL", node: "3678:5045", pass: "document"}` — six
Figma MCP calls for two frames. Unchanged from both previous runs. Worked around by not needing
them: `external_design_query from: 'stated'` named every colour, radius, type style and auto-layout
rule of both frames against the project's own tokens with its ΔE prose, and **no token was
invented**.

One thing the brief predicted did not happen: `external_design_get` **did** reach the design source
from this server. `served` answered `{readerFormat: 1, readerStatus: "current", designSource: "the
Figma REST API", age: 0, read: "fresh"}` on the first call. Nothing answered `unreached`, so
nothing had to be handed back in `document`, and the whole run needed **two Figma MCP calls**
(`create_session`, then one `get_screenshot` of `3678:5045` for a visual check of the built page) —
neither of them to read the design.

**I2. 43 of 73 departures say in their own payload that nothing differs.** The single biggest number
in this run's answer. Sixteen of the desktop region's 30 departures and 27 of the mobile region's 43
carry `departure: null`. One in full:

```json
{
  "kind": "escape",
  "target": {"model": "dom", "key": "…/NMYRnw/ukU6jw@left-[11%] top-[31%]"},
  "design": {"model": "fom", "key": "3113:9460"},
  "property": "width",
  "states": {"authored": "nothing-nameable"},
  "built": {"authored": "nothing-nameable"},
  "read": null,
  "departure": null,
  "why": "the project names size with --spacing, --spacing, the nearest of them further from the
   70px the design states than one step of the scale it belongs to, so no token of the project
   names it",
  "suspect": "page"
}
```

The reading's content is _the design states a length the project has no token for_. Both sides are
`nothing-nameable`; `read` is null; `departure` is null. There is nothing here for a page to do and
nothing it did wrong — and it is in `departures`, it carries `suspect: "page"`, and it is one of the
reasons both regions answer `broken`. Seven of these are the icon bubbles, three are the "sh"
wordmark's font-size, line-height and letter-spacing, and the rest are percentage widths the reader
says in so many words it cannot classify:

```json
"why": "the design states a width that is a length fixed at the node itself and the rule the
 cascade leaves standing answers width with \"86%\", which this reader cannot read as a fill, a hug
 or a length, so it says nothing about how the page arrives at that width rather than reading a
 rule that lost"
```

A reading that says it says nothing should not be a departure. The fix is one line of bookkeeping
and it would take this run's headline count from 73 to 30.

**I3. A departure the check's own pixels say it cannot see.** The Testimonials run's I6, which the
brief said to expect, and it is here eight times per frame. The `escape` on the panel fill carries:

```json
"weighs": {"weighed": "pixels", "pairs": 8, "pixels": 369820, "differing": 14171}
"pixels": {"saw": "undistinguished", "pixels": 52494, "differing": 1563,
  "reason": "the comparison weighed 52494 pixels of this pair and 1563 of them differ, and no
   difference it reports names this node: what it found here was not dense enough against the
   difference across the whole region it compared to be told from chance, so this reading neither
   reports a difference here nor rules one out"}
```

and the same reading's verdict is `{"answered": "scored", "stands": "confident", "verdict":
"violated"}`. Recorded, not fixed, as the brief instructed. Worth noting that these eight carry
`suspect: "design"`, so they are not what makes the region `broken` — I2 is.

**I4. A gap instruction names a custom property the project does not declare.** Three `gap`
departures per frame. The desktop ones spell the amount:

```json
{"kind": "gap", "design": {"model": "fom", "key": "3113:9439"},
 "amount": {"fitted": "calc(var(--space) * 43)"}, "axis": "row", "suspect": "page"}
{"kind": "gap", "design": {"model": "fom", "key": "3118:5507"},
 "amount": {"fitted": "calc(var(--space) * 37)"}, "axis": "row", "suspect": "page"}
```

The project declares `--spacing: 0.25rem` and declares no `--space`. The mobile region's gaps on the
same nodes spell it correctly:

```json
{
  "kind": "gap",
  "design": {"model": "fom", "key": "3646:2120"},
  "amount": {"token": "--spacing", "as": "calc(var(--spacing) * 25)"},
  "axis": "row"
}
```

So one answer uses two spellings for the same thing, and the `fitted` branch names a property a page
cannot write. If `--space` is the name of a unit the region is owed, no `unit` hint declared it: none
appeared in either frame's `intervals[].hints` at any revision.

**I5. Three traffic-light dots seated one position out, with the colour that disambiguates them in
hand.** Two `paint` departures on the mobile region:

```json
{"kind": "paint", "target": {"key": "…/-Tu-cw/zM7v5w/N5S_8g@bg-[#ffc551]"},
 "design": {"model": "fom", "key": "3646:2161"},
 "stack": [{"layer": "solid", "color": {"utility": "bg-[#f6424e]", "color": "#f6424e"}}],
 "suspect": "page"}
{"kind": "paint", "target": {"key": "…/-Tu-cw/zM7v5w/N5S_8g@bg-[#158348]"},
 "design": {"model": "fom", "key": "3646:2162"},
 "stack": [{"layer": "solid", "color": {"utility": "bg-[#ffc551]", "color": "#ffc551"}}],
 "suspect": "page"}
```

The page's yellow dot is seated on the design's red, and the page's green on the design's yellow.
The design's own rows settle it:

```
3646:2161 Ellipse 227 4x4@59,1108 #f6424e
3646:2162 Ellipse 228 4x4@65,1108 #ffc551
3646:2163 Ellipse 229 4x4@72,1108 #158348
```

Three siblings, same size, same DOM order as the page's three, in the same left-to-right order, and
each one a different colour from the other two. The page renders red, yellow, green in that order
and writes each colour as a literal. The pairing shifted by one anyway, and then reported the shift
as two colour faults of the page. This is the Testimonials run's I9 in a smaller shape: the seat is
wrong, the answer says so in detail, and nothing in the answer says it is a seating problem rather
than a paint problem.

**I6. `bleed` names the page as suspect for an overflow the design itself states.** One per frame:

```json
{"kind": "bleed", "design": {"model": "fom", "key": "3118:6257"},
 "frame": {"model": "dom", "key": "…/YiwTlA"}, "edge": "block", "to": "container",
 "why": "the design runs past the bottom of the frame it sits in, by a measure this finding does
  not repeat", "suspect": "page"}
```

The `why` says _the design_ runs past its frame — and it does: design node `3118:6257` is 15x336
inside a 212-tall body. The page's counterpart is clipped by the same `overflow-hidden` the design's
own frame clips with. The sentence and the `suspect` disagree with each other in one object.

**I7. `measured` is still not reproducible on an unchanged page.** The Testimonials run's I11,
standing. The final desktop check answers
`measured: [1440,367,381,397,452,536,573,583,594,601,623]`; the `get` seconds earlier, same page, no
edit, answers `[375,1440]`. Both evidential widths are always in both. Every other width is drawn
afresh, so no count read off `measured` is a number two calls agree on.

**I8. One reason names the same token twice.** `"the project names size with --spacing, --spacing,
the nearest of them further from the 70px the design states…"`. Small, and it appears on all seven
bubble readings of I2, so a reader meets it seven times.

## Page or design — 10

**P1. A `<pre>` silently changed the typeface (page fault, found by the instrument, closed).** Two
`type` departures on the code-window card:

```json
{
  "kind": "type",
  "design": {"model": "fom", "key": "3118:6257"},
  "typeface": {
    "states": {"family": "Google Sans", "style": "Regular"},
    "asks": {
      "renders": "deferred",
      "to": "ui-monospace",
      "stack": "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, Liberation Mono, Courier New, monospace"
    },
    "draws": {"drew": "family", "family": "Menlo", "absent": ["SFMono-Regular", "Consolas", "Liberation Mono"]}
  },
  "suspect": "page"
}
```

The design states Google Sans for the code sample; `<pre>` defaults to the UA monospace stack, and
the reading names the face that actually drew (Menlo) and the three the machine does not have.
Closed with `font-sans` on both `<pre>` elements. **This is the single best finding of the run**: it
is invisible by eye at 12px, it is a real regression against the design, and it was named with the
rendered face rather than the asked-for one — which is #1818's whole point, and the first time a run
has had anything to fire it on.

**P2. A header bar built as a row where the design states a column (page fault, found, closed).**
Three `flow` departures, one per mini window and one on the code window:

```json
{
  "kind": "flow",
  "design": {"model": "fom", "key": "3118:5485"},
  "axis": "column",
  "wrap": "none",
  "align": "start",
  "justify": "center",
  "suspect": "page"
}
```

Design node `3118:5485` is `column gap=14.98 pad=0/9.18/0/9.18 start/center`. I had built
`flex items-center`. Closed with `flex flex-col justify-center`. Invisible at that size and real.

**P3. Two paddings and two gaps built at half what the design states (page fault, found, closed).**
Six departures over three nodes, each naming the project's own name for the amount:

```json
{"kind": "pad", "design": {"model": "fom", "key": "3118:5491"},
 "top": {"utility": "pt-2"},
 "right": {"token": "--spacing", "as": "calc(var(--spacing) * 2)"},
 "bottom": {"token": "--spacing", "as": "calc(var(--spacing) * 2)"},
 "left": {"token": "--spacing", "as": "calc(var(--spacing) * 2)"}, "suspect": "page"}
{"kind": "reach", "design": {"model": "fom", "key": "3118:5485"}, "axis": "height",
 "pads": {"names": "stated", "amount": {"utility": "py-2"}}, "discriminates": true,
 "why": "the design fixes a height at the node itself that what it holds does not fill, and the
  padding at each end that comes to it is what this project calls py-2, so the length follows from
  what it holds and that padding instead of being pinned at the node"}
```

The design states 7.72px; the project's nearest name for it is `2`. Closed by moving `p-1`/`gap-1`
to `p-2`/`gap-2` and `py-1`/`py-2` to `py-2`/`py-3`. Note what the `reach` did here: it refused to
hand over the height and handed over **the padding that produces it** instead. That is #1814 doing
exactly what it was built for, on a node where a lazier reading would have told me to write `h-20`.

**P4. The micro-dashboard states Plus Jakarta Sans (page fault, found, closed).** Four `type`
departures:

```json
{
  "kind": "type",
  "design": {"model": "fom", "key": "3118:5511"},
  "typeface": {
    "states": {"family": "Plus Jakarta Sans", "style": "SemiBold"},
    "asks": {"renders": "family", "family": "Google Sans"},
    "draws": {"drew": "family", "family": "Google Sans", "absent": ["Google Sans Text"]}
  },
  "suspect": "page"
}
```

The design's fake dashboard sets its own face, at 3.7px, inside a 222x151 mock. Closed by adding
`Plus+Jakarta+Sans:wght@400;600` to the font link in `__root.tsx` and
`[font-family:'Plus_Jakarta_Sans',var(--font-sans)]` on the two lines. Nobody would ever see it; the
design says it; the check found it.

**P5. `#f3f4f6` against `--secondary` — 16 standing departures the design is the suspect side of
(design fault).** Eight per frame, one per card panel and mini-window header, each in full:

```json
{"kind": "escape", "design": {"model": "fom", "key": "3113:9422"},
 "property": "background-color",
 "states": {"authored": "nothing-nameable"},
 "built": {"authored": "token", "token": "--secondary"},
 "read": {"token": "--secondary", "property": "background-color", "declared": "var(--secondary)"},
 "departure": {"renders": "oklch(0.97 0 0)", "suspect": "design"},
 "why": "the design states #f3f4f6 for background-color and the page renders oklch(0.97 0 0), a
  colour the project names --secondary for; the project names no color token within 1 delta E of
  #f3f4f6, the nearest it names being --secondary at 1.1 delta E, so there are two steps that close
  it: a color token of #f3f4f6 the theme does not name yet, or the design taking --secondary, which
  sits within one notation of #f3f4f6 and renames the value rather than repainting it, and the
  design states #f3f4f6 through no variable of its own while the theme does name the colour the
  page renders, so the design is the side more likely wrong",
 "suspect": "design"}
```

**`suspect` is present on every one of this run's 73 departures.** That is the Testimonials run's I5
closed, and it is what makes this paragraph writable: the answer itself says the design is the
suspect side, names the ΔE, names both steps that close it, and names which side has a variable and
which does not. The page is not changed. The token set is closed and `--secondary` is in it; no
colour was invented.

**P6. Figma's space-between gaps do not fit their own frames (design fault, standing).** Three `gap`
departures per frame, the same shape the Testimonials run reported twice (its P4 and P5). Design
node `3113:9439` is a 280-wide pill, `justify: "between"`, padding 16 each side, holding 142 and 20
of content — 178 of 248 usable — and states `gap: 105`. 178 + 105 = 283 against 248 of room. Figma's
space-between ignores the gap; CSS does not. Honouring it squeezes the label. The page uses
`justify-between` with no gap, which is where the design's own drawing puts the two children.
Unclosable without breaking the picture, and reported at every revision.

**P7. Four lengths the design fixes and the page must not write (open, correctly).** The desktop
heading at 760 of 1152, every card panel at 270 (240 at mobile), each mini window at 222, and the
check pills at 280. **None of the four is a `growth` departure, and the page writes none of them.**
What the readings say instead:

- the heading, the panels and the pills answer `escape … departure: null` — the reader sees `86%`
  or `aspect-ratio` and says it cannot classify it (quoted under I2), which is noise but is not an
  instruction to pin anything;
- the mini window answers the one `reach` that still discriminates:

```json
{"kind": "reach", "design": {"model": "fom", "key": "3118:5484"}, "axis": "width",
 "pads": {"names": "holds-more-than-it-fixes"}, "discriminates": true,
 "why": "the design fixes a width at the node itself that what it holds already fills or overruns,
  so no padding comes to it and there is no padding step to answer in: the length to change is the
  length of what it holds, at the child that differs, and never a length written at this node",
 "suspect": "page"}
```

The last clause is the one that matters: **"never a length written at this node"**. The FAQ run had
ten departures of this class, every one closable only by writing a pixel. This run has two, and both
say in their own words that a pixel is not the answer.

**P8. The Dark variants are out of scope (stated, not hidden).** `3678:5044` (Device=Dark,
Desktop) and `3678:5043` (Dark, Mobile) exist in the same component set. The page is built in the
light theme only and was never measured against them. The playground's `styles.css` carries a
`.dark` block, so the work is a theme toggle and a second pair of checks, not a rebuild.

**P9. Border-box against Figma's inside stroke (neither side's fault).** Each bordered box reads +2
on both axes (card 368x416 against 368x414, badge 152x30 against 151x28), and the mobile column
accumulates that five times to 2266 against 2256. Listed so the table above is not misread as drift.
Correctly, nothing reported it.

**P10. The design's "sh" wordmark needs a face the project did not load (page fault, closed).**
`3113:9459` states Space Grotesk Bold at 46.25/46.25 with -1.85 letter-spacing. Added
`Space+Grotesk:wght@700` to the font link. The three `escape … departure: null` readings on that
node (font-size, line-height, letter-spacing) are I2 and not this: they say the project names no
token for 46.25px, which is true and is not a fault.

## The two controls, on this commit

Both were run against `b37e7a86cf`, with the Team Section design
`https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/Shadcn-Space?node-id=2683-1097`, by navigating
the same 1440px tab to each route and calling `external_design_get({design, page: null, region:
null, document: null, limit: 200})`.

**Negative control — Team design against `/about-us`: 0 of 54 on-page. No regression.**

```
route      /about-us
accounted  54
states     {unmatched: 54}
unpaired   66
regions    [{region: {model: "fom", key: "2683:1097"}, verdict: "unsettled"}]
intervals  width 1440 → 1 hint, kind "setup"; 18 further widths → 0 hints each
unsent     []
```

Every one of the 54 accounting units is `unmatched`. The only hint at the evidential width is the
`setup` hint that says the page renders no counterpart. The refusal floor of #1800 and #1810 holds
against a real page of the same project, in the same framework, with the same tokens and the same
component kit — which is the hardest case for it, and the one the Testimonials run could not run.

**Positive control — the same design against `/team`: 54 of 54 on-page.**

```
route      /team
accounted  54
states     {on-page: 54}
unpaired   0
regions    [{region: {model: "fom", key: "2683:1097"}, verdict: "done"}]
intervals  width 1440 → 45 hints
```

`unpaired: 0` and `verdict: "done"` on the first call, with no repair and no second `get`. The pair
of controls together is the strongest statement this instrument has produced: the same design, the
same commit, the same browser, two routes, 54 and 0.

## What was repaired since the Testimonials run, and whether it held

- **`departure.suspect` (its I5) — closed, completely.** Present on all 73 departures of this run,
  and it carries real information: 16 of them say `"design"` and name the ΔE and both closing steps
  (P5).
- **Its I2, widths dropped for transport — closed.** `unserved: []` on every `get` of this run,
  against 24 entries on the first `get` of the Testimonials run. `transportCut` never appeared.
- **Its I3, `unanswered` firing on frames that answered — closed.** `unanswered: []` throughout,
  with both frames answering 40 hints each at their own width.
- **Its I8, `unjoined` for a node that cast ballots — closed.** `from: 'edges'` on 4107 rows holds
  227 orphans, and `refusedWhy` now answers `"unscored"`, `"contested"` and `"crowded"` — words true
  of the row. #1826 landed.
- **Its I7, an orphan row's null `reason` — CLOSED. This entry was wrong and is corrected.** The run
  read `reason` as answering on 0 of 227 and called it unchanged. The maintainer re-queried the same
  rows live on revision 298 and found the key is **absent**, not null: `'reason' in row` is `false`
  on every orphan, and all 227 report `undefined` rather than `null`. That absence _is_ #1826's fix —
  it made an orphan omit `reason` instead of claiming a null fact. `refusedWhy` answers on all 227
  (`unscored` 65, `contested` 115, `unjoined` 39, `crowded` 6, `unseparated` 2) and `reasonDetail`
  carries a measured eccentricity where one was computed, which is the deliberate asymmetry #1826
  documented. A field read through JSON that drops absent keys reads as null; that is how this was
  miscounted, and counting absence as null is a trap for any future run reading these rows.
- **Its I6, undistinguished pixels setting `broken` — standing, as the brief said it would.** See
  I3 above. Not touched.
- **Its I11, `measured` not reproducible — standing.** See I7 above.
- **#1815, the narrow frame measured at its own width — held.** 375 is in `measured` on every call
  of this run including the first against an empty page, and the mobile frame answered an evidential
  interval at 375 every time.
- **#1814 / #1798, `reach` and `growth` saying whether they discriminate — held, strongly.** Five
  `reach` readings over the run; two survive as departures and both say "never a length written at
  this node"; the three that named a padding (`py-2`, `px-2`) were closable at that padding and
  were closed. **Zero `growth` departures at the end.** The page wrote no width and no height and
  was never asked for one.
- **#1813, GOSPA — monotone again.** 0.8429 → 0.8735 on the desktop region under one round of
  edits; no edit moved it the wrong way.
- **#1819, a query says which frame its rows are of — held.** `from: 'edges'` answered
  `design: {file: "OeGlUQ32uOTCQS1uxqMzTL", node: "3678:5045"}` with
  `unasked: [{node: "3678:5042"}]`.
- **#1816, pairs read outward from the design root — held.** `invented: 0` on every check of both
  regions at every revision.
- **#1817, the unit declaration rests on the project's unit — half exercised, and see I4.** No
  `unit` hint appeared. Most of the design's spacings are whole multiples of 4, so most gaps spell
  `calc(var(--spacing) * n)` correctly; the three that do not fit spell `calc(var(--space) * n)`
  against a property the project does not declare.
- **#1797 / `repair: true` — held.** Three repairs over the run, each answering a new revision
  (300 → 302 → 305 → 308/309) after edits that moved geometry without changing paint.
- **#1787, the component catalogue does not depend on the visited route — held.** `seeds` read
  `{mode: "personalized", source: "declared", routes: ["/about-us","/bento","/contact","/faq",
  "/pricing-01","/pricing-02","/team"], unseeded: null}` from a browser that had only been on
  `/bento`, and the new route was already in it.
- **#1810 / #1800, the refusal floor — exercised and passed.** See the negative control.
- **Testimonials I10, `from: 'drawn'` proposing components by layer name — not exercised.** No
  `drawn` call was needed: this design draws no logos and no photographs, only vector icons that
  lucide already carries by the layer name the design uses (`route`, `check`, `circle-play`,
  `diamond`, `chart-column-big`, `presentation`, `wand-sparkles`, `box`, `app-window-mac`,
  `command`, `shield-check`). All eleven resolved against `lucide-react` with no guessing.

## What I would fix first

1. **I2, and nothing else is close.** An `escape` whose `departure` is null, whose `read` is null
   and whose two sides are both `nothing-nameable` is a reading that has said it found nothing. It
   should not be in `departures`, it should not carry `suspect`, and it should not set `broken`. It
   is 43 of this run's 73 departures and it is the whole gap between "this page has 73 problems" and
   "this page has 14 and 16 of those are the design's".
2. **I5.** A pairing that seats three colour-distinct siblings one position out, and then reports
   the shift as two paint faults of the page, is the one fault here that costs a reader their trust
   in the finding rather than their time. The colours were in the answer the whole time.
3. **I4.** One answer spelling the same unit `--spacing` in one row and `--space` in the next, where
   only the first is a property the page can write.
4. **I6** and **I8** together: two one-line wording faults, in a tool whose whole method is that the
   words carry the reason.

## The calls, in order

1. `git fetch` and `git rebase origin/main` onto **b37e7a86cf**.
2. `list_tabs` → no server on this worktree. `TURBO_CONCURRENCY=70% turbo run dev
   --filter=design-playground-example -- --port 3033`; `node packages/cli/dist/bin.js auth link
   http://localhost:3033/ --json` from the host directory; a Playwright persistent profile at
   `/tmp/bento-run/profile` holding two pages at 1440x1000 and 375x900. Authorised first time. The
   two tabs came back from `list_tabs` in the reverse of the order they were opened again, so
   `innerWidth` was read before either was trusted.
3. `external_design_get` with both URLs against an empty `/bento` → both regions `done` with one
   `setup` hint each, 243 `accounted` rows, `measured [375,1440,703,895]`, `unserved []`,
   `unanswered []`, and the one `unread` entry of I1.
4. `external_design_query from: 'stated'` on each frame → 177 and 176 rows, every fill, stroke,
   radius, type style and auto-layout rule with its nearest project token. The page was built from
   these two calls and nothing else. It remains the best part of the instrument.
5. `external_design_components({limit: 30})` → `Badge` and `Card` found in
   `src/components/ui/`, eleven lucide icons in the kit tier, and `rest: 8`.
6. Build, then `external_design_get({repair: true})` and `external_design_check` on each region,
   three rounds.
7. **Two Figma MCP calls in the whole run**: `create_session` and one `get_screenshot` of
   `3678:5045`, used only to look at the built page beside the frame. Neither was needed to read the
   design, because `external_design_get` reached the Figma REST API directly from this server.
8. The two controls: `tanstack_navigate` to `/about-us`, `external_design_get` on `2683:1097`,
   then the same for `/team`.
9. `page_eval` and `page_screenshot` at both widths.
