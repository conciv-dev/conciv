# The footer is built from its design

Seventh acceptance run of the design-pairing instrument, and the first since the six repairs that
followed the Bento run (#1830, #1831, #1832, #1833, #1834, #1835). The page is `/footer` in
`apps/examples/design-playground`, built from Figma `OeGlUQ32uOTCQS1uxqMzTL`, frames `2683:5670`
(Device=Desktop, Mode=Light, 1440x516) and `2683:5668` (Device=Mobile, Mode=Light, 375x904), both
passed to `external_design_get` in one array.

Measured against `origin/main` at **83207e284d** ("a bleed suspects the side its sentence names",
#1835), which the branch was rebased onto before anything else was done. Every number below was read
off a live call against `http://localhost:3043/footer`, in two headless authorised pages at
1440x1000 and 375x900.

The two Dark variants, `2683:5669` (Desktop) and `2683:5667` (Mobile), exist in the same component
set and were not built and not measured. They are out of this run's scope; the page renders in the
light theme only.

## Re-measured on current main, after all 27 fixes

> This page ended its own run at **zero departures on both frames**. Re-measured against
> `1e69b07c53` with nothing edited, it reads **11 departures on each frame, 22 in all — every one a
> `flow`**, and every one a real alignment difference the instrument could not previously see:
>
> ```
> states:   align=start   axis=column  justify=start    wrap=none
> observed: axis=column, wrap=none, align=stretch, justify=start
>
> states:   align=start   axis=row     justify=between  wrap=none
> observed: axis=row, wrap=none, align=stretch, justify=center
> ```
>
> That is #1838 working: a `flow` verdict weighed the axis alone and now weighs all four properties
> it names. The zero this run reported was in part the instrument not looking.
>
> What held: `unserved: 0`, `unanswered: 0`, `invented: 0` on both frames, and **375 present in
> `measured`** — #1836's dropped-sibling fix. `departure: null` on all 22 is structural rather than a
> defect: `departure` is a field of `escape` readings and a `flow` reading carries none.
>
> Desktop GOSPA 0.9275353221862623 over 49 nodes with 48 seated; mobile 0.8866873836970427 over 45
> with 37.

## Instrument or page?

> **I6 is now a proved negative, established after this run was written.** A third investigation
> settled the question three runs have carried. The genuine `flow` fault at revision 286 and the
> noisy desktop gap at revision 296 carry the **same** pixel evidence:
>
> ```json
> {
>   "seq": 22261,
>   "revision": 286,
>   "region": "2652:2638",
>   "design_key": "2560:633",
>   "kind": "flow",
>   "axis": "column",
>   "observed": "row",
>   "stands": "confident",
>   "verdict": "violated",
>   "saw": "undistinguished",
>   "source_file": "src/routes/testimonials.tsx",
>   "source_line": 59
> }
> ```
>
> Revision 296's gap, row 22770, is also `saw: "undistinguished"`. So demoting on
> `undistinguished` — even restricted to that value alone, which is narrower than the first reverted
> attempt — demotes a real fault along with the noise. **I6 cannot be fixed from `saw`.** Three
> attempts: two written and reverted, one not written because the evidence said not to.
>
> What a fourth attempt would need is a discriminator outside the pixel pass entirely. Do not try a
> fourth from pixel evidence; the answer is in the two rows above.

**9 of 20 findings are the instrument talking about itself. 11 are about the page or the design.**

The ratio is flat against the Bento run (8 / 10), and the ratio is the wrong number to read this run
by. The number that moved is the one the ratio was standing in for:

|                                                | FAQ (#1812) | Testimonials | Bento                | this run   |
| ---------------------------------------------- | ----------- | ------------ | -------------------- | ---------- |
| findings, instrument / page                    | 13 / 8      | 11 / 10      | 8 / 10               | **9 / 11** |
| page faults the instrument found and I closed  | 0           | 3            | 4                    | **2**      |
| departures at the end, both frames             | 1           | 1            | 73 (30 of them real) | **0**      |
| departures carrying `departure: null`          | —           | —            | 43                   | **0**      |
| hints at an evidential width, at the end       | 0           | 40 + 40      | 40 + 40              | **0 + 0**  |
| `unserved` / `unanswered` on the final `get`   | 24 / 2      | 8 / 2        | 0 / 0                | **0 / 0**  |
| widths or heights written to close a departure | 0           | 0            | 0                    | **0**      |

**Both regions end with zero departures and zero hints at their own evidential width**, which no
previous run has reached. Two of this run's eleven page findings were page faults the check named
and I closed, and neither was visible to me: a wrapper element that exists only at desktop and on
which the mobile design's whole `banner` came to rest, and a logo whose first two letters knock out
of the mark in white and which I had rendered in black.

**What the brief told me to expect, and what actually happened.** I1 (the Figma token lacking
`file_variables:read`) is here, unchanged and unfixable from this side. **I2/I6 — a departure whose
own payload computed nothing, and one whose pixels read `undistinguished`, both setting
`verdict: "broken"` — did not appear, and this run cannot say they are fixed.** Neither shape ever
arose: this design produces no `escape` hints at all (its hint kinds are `flow`, `painted-by`, `pad`
and `fill`), so no departure carried a null payload, and the one `broken` this run produced was a
real page fault with a real reading (P1). The brief's instruction not to attempt a third fix was
never tested.

## Verdict, GOSPA and intervals at both widths

Final `external_design_check`, one region each, `limit: 60`:

```
2683:5670  Device=Desktop, Mode=Light   verdict "unsettled"
  pairing  {read: "stored", revision: "323", age: 24754}
  quality  {score: 0.9174002582082758, distance: 4.212586831377936, nodes: 51,
            seated: 49, kept: 49, localisation: 3.212586831377936,
            missed: 2, invented: 0, fit: 0.9344370034412669, decided: 0.7389911430642062}
  departures 0      tentative []   lost []   unexpressible []
  unpaired 2   {I3091:5849;2743:1617, 3091:5851}
  unexplained 7     intervals  width 1440 -> 0 hints
  measured [375,1440,514,663,727,895,1026,1066,1237,1387]   unserved []   unsent []

2683:5668  Device=Mobile, Mode=Light    verdict "unsettled"
  pairing  {read: "stored", revision: "324", age: 4694}
  quality  {score: 0.9158869213683641, distance: 4.205653931581791, nodes: 50,
            seated: 48, kept: 48, localisation: 3.205653931581791,
            missed: 2, invented: 0, fit: 0.9332155430920458, decided: 0.7228546234650207}
  departures 0      tentative []   lost []   unexpressible []
  unpaired 2   {I3285:6396;2743:1617, 3091:5978}
  unexplained 7
  intervals  375 -> 0 hints; 514, 663, 727, 895, 1026, 1066, 1237, 1387 -> 0 hints each
  measured [375,1440,514,663,727,895,1026,1066,1237,1387]   unserved []   unsent []
```

Neither region answers `done`, and both say exactly why: two design nodes per frame have no current
match, and both are named. That is `unsettled` carrying its reason, which the Testimonials run's I4
("`unsettled` with nothing unsettled, and nothing named") asked for.

`intervals` on the final `external_design_get` (`limit: 40`, `repair: true`):

```
2683:5670  governs 1440-end   width 1440  hints 15  {flow: 14, painted-by: 1}  unevaluable 0
2683:5668  governs 375-1439   width 375   hints 14  {flow: 13, painted-by: 1}  unevaluable 0
2683:5668  governs 375-1439   widths 514, 663, 727, 895, 1026, 1066, 1237, 1387
                                          hints 0   unevaluable 1 each
accounted  73 total, 40 held   states {on-page: 38, unmatched: 1, unchecked: 1}
unserved []   unanswered []   pending []   transportCut []
unsent [{field: "accounted", held: 40, left: 33, reach: "limit"}]
```

The eight `unevaluable` entries between 514 and 1387 are the documented and correct answer, each one
spelled out:

> "Device=Mobile, Mode=Light states no reflow rule anywhere, so the design is evidence at the 375px
> it was drawn at and states nothing at 703px: an auto-layout squeezed to another width is this
> reader's arrangement and not the designer's, and where a design is responsive it says so in a
> second frame a re-layout cannot read"

**What the GOSPA score says, and one thing it does not.** Desktop **0.9105 -> 0.9174** and mobile
**0.9078 -> 0.9159** over the one round of page fixes in P1, with `invented: 0` on every check of
both regions at every revision. Both regions seat all but two of their nodes and all the distance is
in `missed: 2`, which is the honest failure mode. But see I9: the second page fix — a real paint
fault the pixel pass had seen — moved the desktop score by **-1.6e-6**, and GOSPA is not the number
to read a paint repair by.

## What was built

`/footer` renders the section as a brand column (mark, blurb, four social glyphs) beside three link
columns, then a rule and a centred copyright. One file, `apps/examples/design-playground/src/routes/footer.tsx`,
167 lines, of which 130 are the logo and icon path data the design itself exported. No font was
added; the design states Google Sans throughout and `__root.tsx` already loads it.

**No width and no height is written in any class, bracket or `calc`.** Two numbers appear in the
file at all, `width={147} height={40}` on the logo and `width={20} height={20}` on each social
glyph, and both are the intrinsic size the design's own export carries — `from: 'drawn'` hands them
over as `<svg width="147" height="40" viewBox="0 0 147 40">`. An SVG with a viewBox and no intrinsic
size renders at the UA's 300x150, so this is the asset carrying its size, not the page writing one.
It is also why no icon carries a `size-*`.

Every place the design fixes a layout dimension is a relationship instead, and the headline one is
exact:

- Frame 295 is `grid items-start gap-10 lg:grid-cols-12 lg:justify-between lg:gap-6`. Twelve equal
  tracks and eleven 24px gaps over 1152 make a 74px track, so the brand block at `lg:col-span-4` is
  `4*74 + 3*24 = 368` and the link block at `lg:col-span-7 lg:col-start-6` starts at
  `5*74 + 5*24 = 490` and runs `7*74 + 6*24 = 662`. The design states **368**, **490** and **662**.
  Exact, with no number written, the way the Bento run's `lg:grid-cols-3` was;
- the three link columns are `grid gap-6 lg:grid-cols-3`, which is `(662-48)/3 = 204.667` against
  the design's stated 204.6666;
- the section insets are two nested paddings, as the design draws them: the banner takes
  `px-4 py-8 lg:px-20 lg:py-24` and the desktop-only wrapper `lg:px-16`, which is 1440 - 160 - 128 =
  1152;
- the wrapper is `contents lg:flex`, so at mobile it has no box at all, because the mobile design
  has no such node (P1);
- the address line is `whitespace-pre-line`, so the break the design's own content states
  (`"81 Rivington Street London \nEC2A 3AY"`) is the break at both widths, from the content and not
  from a width;
- the copyright row is `flex justify-center gap-16` (P5).

Measured against the frames, after the two page fixes below:

|             | design @1440     | page @1440          | design @375      | page @375          |
| ----------- | ---------------- | ------------------- | ---------------- | ------------------ |
| section     | 1440x516         | 1440x517            | 375x904          | 375x905            |
| inner frame | 1280x324 @80,96  | 1280x325 @80,96     | —                | —                  |
| Frame 295   | 1152x208 @144,96 | 1152x208 @144,96    | 343x772 @16,32   | 343x772 @16,32     |
| brand block | 368x156 @144,96  | 368x156 @144,96     | 343x180 @16,32   | 343x180 @16,32     |
| logo        | 147x40 @144,96   | 147x40 @144,96      | 147x40 @16,32    | 147x40 @16,32      |
| blurb       | 368x48 @144,160  | 368x48 @144,160     | 343x72 @16,96    | 343x72 @16,96      |
| social row  | 128x20 @144,232  | 128x20 @144,232     | 128x20 @16,192   | 128x20 @16,192     |
| link block  | 662x208 @634,96  | 662x208 @634,96     | —                | —                  |
| "Sitemap"   | 204.7x24 @634,96 | 205x24 @634,96      | 343x24 @16,252   | 343x24 @16,252     |
| rule        | 1152x0 @144,352  | 1152x1 @144,352     | 343x0 @16,828    | 343x1 @16,828      |
| copyright   | 258x20 @591,400  | 257.1x20 @591.4,401 | 258x20 @58.5,852 | 257.1x20 @58.9,853 |

The single +1 on the section height, and the +1 on the copyright's y, are the rule: Figma draws a
0-height line with a centred 1px stroke and CSS gives `hr` a 1px border box (P9). `scrollWidth`
equals `clientWidth` at 375, so nothing overflows.

## Instrument — 9

**I1. Variables are unreadable with the token in use.** `unread`, on every call of the run, in full:

> "a bound variable arrives on a node as a variable id and not as a name, so a design source that
> cannot spell that id reads which property the design binds and never what it binds it to, and no
> rung of the naming ladder can match it against a token the project names; this read carried no
> variables table to spell them with, because it answered the design at
> OeGlUQ32uOTCQS1uxqMzTL/2683:5670: Figma answered 403: Invalid scope(s): … This endpoint requires
> the file_variables:read scope could not be reached, so all 20 of the variables the 30 binding
> nodes of this design state are unnamed here and the design is read as binding nothing at all"

`instead` names `{mcp: "plugin:figma:figma", calls: ["get_metadata", "get_design_context",
"get_variable_defs"], file: "OeGlUQ32uOTCQS1uxqMzTL", node: "2683:5670", pass: "document",
tools: ["design_get", "design_query from: 'stated'"]}`. Unchanged from all three previous runs. Not
a code defect; only the maintainer can re-scope that token. Worked around as the brief said:
`external_design_query from: 'stated'` named every fill, stroke, radius, type style and auto-layout
rule of both frames against the project's own tokens with its ΔE prose, and **no token was
invented**. `served` answered `{readerFormat: 1, readerStatus: "current", designSource: "the Figma
REST API", age: 0, read: "fresh"}` on the first call, nothing answered `unreached`, and the whole run
needed **two Figma MCP calls** — `create_session` and one `get_screenshot` of the Logo — neither of
them to read the design, and the screenshot only to settle P2 by eye.

**I2. A `flow` statement states four properties and the verdict rests on one. NEW, and the largest
of this run.** Design node `3091:5878` (Frame 296, the copyright row) states:

```json
{
  "kind": "flow",
  "target": {"model": "dom", "key": "…/G3ro4w/3ADAwA"},
  "design": {"model": "fom", "key": "3091:5878"},
  "axis": "row",
  "wrap": "none",
  "align": "start",
  "justify": "between"
}
```

and the check answers it:

```json
"answer": {"answered": "scored", "verdict": "honoured", "observed": "row"}
```

The page's computed style at that node, read live in the same session, is
`flex / row / center` — `justify-content: center`, against a stated `between`. The statement names
four things, the answer observes the axis, and the whole statement is honoured on that basis. Every
`flow` reading the two final checks reported answers `observed` with `"row"`, `"column"`, or `null`
where the page's node is a grid and the axis is unreadable — never with an alignment or a
justification. `align` and `wrap` are in the same position as `justify`.

This is not academic here. P5 is a real disagreement between the design's stated rule and the
design's own drawing, the page took a side, and the channel built to read exactly that said
"honoured".

**I3. A predicate over a column no row carries answers an established zero. NEW.** `from: 'ballots'`
rows carry `leftKey`; I asked for `fomKey`:

```
external_design_query({from: 'ballots', …, where: 'fomKey == "3091:5851" || fomKey == "I3091:5849;2743:1617"'})
  -> {total: 0, unevaluable: [], reclaimed: null, results: []}
```

The same query with `leftKey` answers 16 and 8 rows. The tool's own description states the rule that
produces this — "a predicate that reads a column this row does not carry does not match it" — and in
the same paragraph states "an answer whose `unevaluable` is empty is the only one that establishes
its own total". Those two sentences together make a misspelled column name a **confident, establishing
`total: 0`**. The neighbouring case is already handled the right way: "Where every row the predicate
reached could not be evaluated, that is a fact about the expression rather than about any row, and
the call fails with that reason instead of answering rows." A column no row of this `from` carries is
the same kind of fact, and this run's controls are counted with exactly this call.

**I4. A container refused `contested` because two of its own children tied, with the refusal naming
neither.** `3091:5851` is Frame 275, the row that holds the four social glyphs. Its edge row:

```json
{
  "kind": "fom-dom",
  "leftKey": "3091:5851",
  "rightKey": null,
  "state": "orphan",
  "runs": 0,
  "missing": 0,
  "relation": null,
  "confidence": null,
  "margin": null,
  "reasonDetail": {"eccentricity": 0.000026913357594049405},
  "refusedWhy": "contested"
}
```

Its ballots, sorted by score:

```
…/tQMC8w#1   1.9895485005622136   {structure: 0.375, geometry: 0.8414737, extent: 0.1136, color: 0}
…/tQMC8w#2   1.9895405297498927   {structure: 0.375, geometry: 0.8414658, extent: 0.1136, color: 0}
…/tQMC8w     1.8383612426871740   {structure: 0.375, geometry: 0.6902865, extent: 0.1136, color: 0}
…/tQMC8w#3   1.8383299627461986
```

`tQMC8w` **is** the page's row element — 128x20 at the design's own 144,232, holding four children
to the design's four. It came third, behind the second and third glyph inside it, which tied
0.000008 apart. `structure` scores the row and a single glyph identically at 0.375, and `color` is 0
on all three, so #1834's colour tie-break has nothing to break the tie with: these siblings really
are the same colour. The refusal says `contested` and stops; a reader has to go to `from: 'ballots'`
to learn which two contested it, and that the right answer was one row below them.

**I5. A node refused `unjoined` whose top candidate is held by its own parent through a `carried`
edge.** `I3091:5849;2743:1617` is the wordmark vector:

```json
{
  "kind": "fom-dom",
  "leftKey": "I3091:5849;2743:1617",
  "rightKey": null,
  "state": "orphan",
  "runs": 0,
  "missing": 0,
  "reasonDetail": {"eccentricity": 7.069472363824572},
  "refusedWhy": "unjoined"
}
```

An eccentricity of 7.07 reads as "a clear winner existed". It did: the `<g>` that holds the twelve
glyph paths, at 2.7807, against a next-best of 1.6191. Two nodes cast a ballot on that `<g>`, and
neither was chosen:

```
candidate …/2UvjvA/T__YgA   I3091:5849;2743:1617   2.7806587136315324   chosen false
candidate …/2UvjvA/T__YgA   3091:5849              2.3699459174973990   chosen false
```

and yet the `<g>` is taken, by the wordmark's own parent:

```json
{
  "leftKey": "3091:5849",
  "rightKey": "…/2UvjvA/T__YgA",
  "state": "matched",
  "relation": "contains",
  "confidence": 0.9065142179136053,
  "margin": 1,
  "reason": "carried",
  "reasonDetail": {"from": {"model": "dom", "key": "…/2UvjvA"}},
  "coverId": "fom:3091:5849",
  "coverLevel": 1
}
```

`unjoined` is literally true of the solve — neither this node nor any of its top candidates was
assigned **by vote** — and it is the wrong thing to tell a reader, because the seat is occupied: it
was carried onto the parent's cover afterwards, which is `contested` in everything but the
mechanism. This is the Testimonials run's I8 in its next shape; #1826 made the words true of the
solve, and the carry happens after the solve and is not in the vocabulary.

**I6. `measured` is still not reproducible on an unchanged page.** The Testimonials run's I11 and the
Bento run's I7, now shown on two consecutive pinned checks of the same region with nothing at all
between them:

```
external_design_check({region: 2683:5670, pin: true})  measured [375,1440,516,668,732,895,1034,1081,1255,1405]
external_design_check({region: 2683:5670, pin: true})  measured [375,1440,514,663,727,895,1026,1066,1237,1387]
```

Both evidential widths are in both, every one of the other eight is redrawn, and `pin: true`
guarantees no re-pairing happened between them. No count read off `measured` is a number two calls
agree on.

**Corrected by the maintainer, who re-measured on this same live page.** The diagnosis above is
wrong and #1832 did fix the sampling. The eight sampled widths do not move — they are
`514, 663, 727, 895, 1026, 1066, 1237, 1387` on every call, and two consecutive pinned checks answer
byte-identical lists. What moves is the **evidential** width, by exactly one pixel, across a `get`:

```
design_check(2683:5670, pin: true)   [375, 1440, 514,663,727,895,1026,1066,1237,1387]
design_get(2683:5670)                [1440, 374,  514,663,727,895,1026,1066,1237,1387]
design_check(2683:5670, pin: true)   [1440, 374,  514,663,727,895,1026,1066,1237,1387]
```

375 is the width Figma states for the sibling mobile frame `2683:5668`. A `get` answers 374 and the
next check **inherits** it, so the `get` is writing state rather than reading differently. That is a
narrower and sharper defect than "the sample is unstable", and it is dispatched as its own lane. The
two lists this entry quotes differ in the same way — compare their 516/514 and 668/663 against a
settling layout — so what the run saw was most likely a page still coming to rest, which #1832's
sampling correctly tracks, plus this one-pixel drift underneath it.

**I7. NOT A DEFECT — corrected by the maintainer.** This entry filed `from: 'drawn'` as still
proposing a component by layer name, the Testimonials run's I10. It was investigated and the floor
#1824 added **does** run on the local-component path. Exercising `nameRefusal` directly:

```
{"name":"Logo",   "occurrences":1,"total":7,"reason":null}
{"name":"Logo",   "occurrences":2,"total":7,"reason":"2 of 7 assets share this name, so a match by name alone is too common."}
{"name":"Frame",  "occurrences":1,"total":7,"reason":"A Figma layer type alone does not identify a component."}
{"name":"Logo55", "occurrences":1,"total":7,"reason":null}
```

"Logo" appears once among seven assets and is not a Figma default name, so it clears the floor on the
evidence — the same mechanism that correctly found `Logo55`, `LogoSpiral`, `Logo51` and `Logo8` in
the Testimonials run. A second asset sharing the name would be refused. **No change was made**, and
the instrument count for this run is 8, not 9.

`exported: null` and `importLine: null` on that row are also not a defect: `rank.ts:195-196`
deliberately returns null for an unexported component, and the `drawn` documentation says so. An
agent can inspect the declaration but must export it before importing it elsewhere.

The original entry, kept for the record:

The Testimonials run's I10. The
logo row:

```json
{
  "key": "3091:5849",
  "name": "Logo",
  "kind": "instance",
  "draws": "vector",
  "local": {
    "names": "component",
    "matched": "name",
    "name": "Logo",
    "tier": "app",
    "file": "src/routes/contact.tsx",
    "exported": null,
    "importLine": null,
    "renders": 4
  },
  "refusedLocal": null
}
```

`Logo` in `contact.tsx` is a two-line `<svg viewBox>` wrapper that four _client_ logos are drawn
inside; it is not a brand mark, it is not exported, and `importLine` is null. The row says
`matched: "name"` in so many words, which is the honest part, but `refusedLocal` is null and nothing
else weighs the proposal. The four social rows, by contrast, answer `local: null` — which is
**correct**, and I checked rather than assuming: the design's four glyphs are lucide's old brand
icons scaled to 20px, and `lucide-react@1.73.0` ships none of them (4718 icon modules, no `twitter`,
`linkedin`, `dribbble` or `instagram`). See P7.

**I8. The one colour the whole section shares is read on neither side.** The rule, `3091:5877`:

```json
"stroke": {"align": "center", "weight": {"px": 1},
 "paints": [{"color": "#e5e7eb",
   "named": {"names": "unnamed",
     "why": "the design states #e5e7eb for border-color and the page was not read for border-color,
      so neither a departure nor an agreement is established here; the project names no color token
      within 1 delta E of #e5e7eb, the nearest it names being --border at 2.1 delta E, so there are
      two steps that close it: a color token of #e5e7eb the theme does not name yet, or the design
      taking --border, which sits within one notation of #e5e7eb and renames the value rather than
      repainting it"},
   "nearest": {"token": "--border", "authored": "var(--border)", "deltaE": 2.0997719394969536}}]}
```

The prose is exactly right about the design and says plainly that **the page was not read for
`border-color`**. So the one colour statement in this section that both sides make — the page renders
`oklch(0.922 0 0)`, read live — produces no hint, no reading and no departure at either width. The
Bento run's P5 got `suspect: "design"` and both closing steps on a `background-color`; a
`border-color` gets neither, because the channel does not read it.

**I9. GOSPA did not move on a real paint fault, and moved the wrong way.** Closing P2 — two glyphs of
the wordmark painted black where the design knocks them out in white — took the desktop score from
`0.9174002582082758` to `0.9173986980737816`, a change of **-1.6e-6**. The pixel pass saw it clearly:
the `unexplained` entry on the mark, `{node: "I3091:5849;2743:1605", pixels: 1600, differing: 82}`,
is present before the fix and gone after. This may well be by design — `quality` is documented as
GOSPA over the seats a pairing took and refused — but the Bento record used GOSPA movement as its
measure of page repair, and on a paint repair that measure reads as noise or as a regression. The
score is also not bit-stable across repairs of an unedited page: revisions 317 and 323 both answer
`0.9174002582082758` and 321 answers `0.9173986980737816`.

## Page or design — 11

**P1. The mobile design's whole `banner` came to rest on a wrapper that only exists at desktop (page
fault, found by the instrument, closed).** The first mobile check answered `verdict: "broken"` on one
departure:

```json
{
  "kind": "flow",
  "target": {"model": "dom", "key": "/S0QHjA/B5o6UQ/WY7rfA/AOUKYA"},
  "design": {"model": "fom", "key": "2683:5578"},
  "axis": "column",
  "wrap": "none",
  "align": "start",
  "justify": "start",
  "suspect": "page"
}
```

and the pixel pass behind it was unambiguous — **every weighed pixel of the frame differed**, because
the two crops were not of the same thing:

```json
{
  "level": "shot",
  "target": {"key": "…/AOUKYA"},
  "design": {"key": "2683:5578"},
  "cut": {
    "sides": "both",
    "inPage": {"x": 16, "y": 32, "w": 343, "h": 841},
    "inDesign": {"x": 0, "y": 0, "w": 375, "h": 904}
  },
  "pixels": 16548,
  "differing": 16548,
  "excluded": 259,
  "registered": {"put": "unlike", "dx": -16, "dy": -8, "agreeing": 0.4413468805105383, "apart": 0.8298048623220309}
}
```

The desktop design is `component > banner > Frame 2087328192 > Frame 2087328193`; the mobile design
drops the third of those and is `component > banner > Frame 2087328194`. I had built four elements at
both widths, so at mobile the design's 375-wide full-bleed `banner` was seated on my 343-wide inset
wrapper and sixteen `unexplained` regions reported `differing == pixels` all the way down the tree.
Closed by giving the wrapper `contents lg:flex`, so it has no box below 1024 and the mobile tree is
the three elements the mobile design states. Mobile went `broken` with 1 departure and 16 unexplained
regions to `unsettled` with 0 departures and 7, and GOSPA 0.9078 -> 0.9159. **The best finding of the
run**: it is invisible at either width, it is a real structural fault, and the reading named the node,
the axis and the two crop boxes that disagreed.

**P2. The logo's first two letters knock out of the mark, and I painted them black (page fault, found
by the instrument, closed).** Three `unexplained` entries on the wordmark, each with the same verdict
on its registration:

```json
{"design": {"model": "fom", "key": "3091:5849"}, "box": {"x": 228, "y": 112, "w": 9, "h": 11},
 "pixels": 99, "differing": 12,
 "registered": {"put": "unlike", "dx": 0, "dy": -11, "agreeing": 0.13513513513513514,
   "apart": 0.7171717171717171,
   "reason": "the two crops of this node agree better 0 across and 11 down than where each sits, but
    shifted that far only 14% of the marked edges of the busier crop land on a marked edge of the
    other and 72% of the pixels the two then share still differ in colour, so the better offset is
    not one drawing pictured in two places and nothing here says this node merely moved: what it
    draws is not what the design states, and the finding stays at this node rather than being carried
    to whatever would have shifted it"},
 "says": "unstated"}
```

"What it draws is not what the design states" sent me to the Figma render, which shows **sh**adcnspace.
with the first two letters white on the black disc. The exported asset says so too — of its fourteen
`fill` attributes, two are `fill="white"` — and I had thrown them away, setting one `currentColor` on
the svg and letting the two glyphs paint #030712 on a #030712 circle. `from: 'stated'` reports the
wordmark as a single node with a single `#030712` fill, so the design's own row does not carry the
knockout; only the exported bytes do. Closed by carrying each glyph's fill: `fill-background` on the
two the asset paints white, `currentColor` and `text-foreground` on the other ten, so both colours are
named tokens and none is a literal.

**P3. The wordmark has no counterpart to take (open, structural).** The design draws
`shadcnspace.` as one vector node; a browser draws it as twelve `<path>` siblings, because that is
what the asset is. I added a `<g>` around them precisely to give the node something 1:1 to sit on,
and the parent `Logo` instance took it first (I5). It costs `missed: 1` in each frame and there is
nothing to write that would close it short of a single-path export.

**P4. The social row frame has no counterpart either (open).** `3091:5851` / `3091:5978`, refused
`contested`, the full account in I4. Both this and P3 are why neither region answers `done`.

**P5. Figma's space-between centres a lone child; CSS puts it at the start (design fault, standing).**
`3091:5878` and `3091:6005` both state `justify: "between"`, `gap: 64`, and hold one child. The design
draws that child at 591 of a 1152 track starting at 144 — `144 + (1152-258)/2 = 591` — and at 58.5 of
a 343 track starting at 16 — `16 + (343-258)/2 = 58.5`. Centred, at both widths. CSS `justify-between`
with one item puts it at the start. The page takes `justify-center`, which is where the design's own
drawing puts it at both widths, and the stated rule and the stated drawing cannot both be honoured.
The Testimonials run reported this shape twice (its P4 and P5) and the Bento run once (its P6), each
time on a gap; this is the first time it has been on the placement itself. See I2: nothing read it.

**P6. `#e5e7eb` against `--border` — the one colour of the section, and nobody is holding it (design
fault, standing).** ΔE 2.1 from the nearest token the project names, the token set is closed, so no
token was added and the page renders `--border`. The whole reading is quoted under I8, including the
sentence that says the page was never read for it.

**P7. The design's social glyphs are lucide brand icons that lucide no longer ships (project
finding).** The four `from: 'drawn'` rows hand over the paths verbatim, and each is lucide's own
`twitter`, `linkedin`, `dribbble` and `instagram` at 20/24 scale with a 1.5 stroke — e.g.
`M18.3332 3.33368C…` is lucide `twitter`'s `M22 4s-.7 2.1-2 3.4…` times 20/24. `lucide-react@1.73.0`
has 4718 icon modules and not one of them is a brand. So `local: null` on those four rows is right,
`obtain.ifMissing` ("Declare a named local component in the page file that needs it") is the right
instruction, and they are inlined from the `drawn` payload. Worth knowing before the next run reads
`local: null` as a miss.

**P8. Four text nodes hug where their siblings fill (design inconsistency, no departure, correctly).**
In Sitemap, `Contact us` is 79 wide and the four below it are 204.67. In Other Pages, `Error 404` is
69 and `Terms & Conditions` 140 while `Privacy Policy ` is 204.67. In Contact Details the address and
the phone number are 204.67 and `hello@shadcnspace.com` is 180. Same column, same type style, same
content kind, hug and fill mixed within each one. It is Figma's hug/fill left wherever it happened to land. The page renders them all as
full-width `<li>`, which draws the same pixels, and nothing reported it — which is right, because
nothing about the picture differs.

**P9. Border-box against Figma's zero-height line (neither side's fault).** Figma's `Line 13` is
1152x0 with a 1px centred stroke; CSS gives `hr` a 1px border box. Everything below it shifts by one
and the section reads 517 against 516 and 905 against 904. The check sees it exactly and files it
honestly:

```json
{"design": {"model": "fom", "key": "3091:5846"}, "box": {"x": 144, "y": 96, "w": 1152, "h": 325},
 "pixels": 111486, "differing": 2304, "says": "honoured",
 "why": "this node differs although every statement the vocabulary makes about it was honoured, so
  what differs here is something none of those statements describes: … it is no departure, because no
  statement was violated and the page is scored no worse for it; it is evidence that these channels
  are blind at this node"}
```

2304 is 1152 x 2 — two rows of pixels, which is what a 1px shift of everything below the rule looks
like. This is the `unexplained` channel doing the job it exists for.

**P10. The Dark variants are out of scope (stated, not hidden).** `2683:5669` (Dark, Desktop) and
`2683:5667` (Dark, Mobile) exist in the same component set. The page is built in the light theme only
and was never measured against them. The playground's `styles.css` carries a `.dark` block, so the
work is a theme toggle and a second pair of checks, not a rebuild.

**P11. Seven lengths the design fixes and the page does not write (open, correctly).** 1280 and 1152
on the two inset frames, 368 and 662 on the two blocks of Frame 295, 204.667 on each link column, 343
on everything at mobile, and 128 on the social row. **Not one of them is written, and not one of them
is a departure.** There is no `growth` and no `reach` reading in this run at all; the design's fixed
widths arrive from a 12-track grid, from three equal tracks, and from two nested paddings, and the
measured page lands on 368, 490, 662 and 204.667 exactly. The two numbers the file does contain are
the exported assets' intrinsic sizes, which is the asset carrying its own size and not the page
pinning a layout.

## The two controls, on this commit

Both were run against **83207e284d**, with the Team Section design
`https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/Shadcn-Space?node-id=2683-1097`, by navigating
the same 1440px tab to each route with `external_tanstack_navigate`, calling
`external_design_get({design, page: null, region: null, document: null, limit: 200})` and then
counting with `external_design_query({from: 'edges', route, design, where: 'kind == "fom-dom"', limit: 200})`.

**Negative control — Team design against `/about-us`: 0 seated. No regression.**

```
route      /about-us
edges      total 66   states {orphan: 66}   unevaluable []
accounted  54         states {unmatched: 54}
unpaired   66
regions    [{region: {model: "fom", key: "2683:1097"}, verdict: "unsettled"}]
intervals  width 1440 -> 1 hint, kind "setup"; 17 further widths -> 0 hints each
unsent     []
```

Every one of the 66 `fom-dom` edges is `orphan` and `unevaluable` is empty, so the count establishes
itself. The maintainer's verified zero holds. The only hint at the evidential width is the `setup`
hint that says the page renders no counterpart.

**Positive control — the same design against `/team`: 54 of 54 on-page, 70 of 70 edges matched.**

```
route      /team
edges      total 70   states {matched: 70}   unevaluable []
accounted  54         states {on-page: 54}
unpaired   0
regions    [{region: {model: "fom", key: "2683:1097"}, verdict: "done"}]
intervals  width 1440 -> 45 hints; 11 further widths -> 0 hints each
```

`verdict: "done"` on the first call, no repair and no second `get`. One number to flag for the next
run: **the same design answers 66 edge rows on `/about-us` and 70 on `/team`**, because an edge row
is written per design node _and per cover member carried onto the page_, so the denominator is a
property of the route and not of the design. The brief's "66 edges, 0 seated" and "54 of 54 on-page"
are both reproduced; they are counted on two different denominators and both are right.

## What was repaired since the Bento run, and whether it held

- **#1835, a `bleed` suspects the side its sentence names (Bento I6) — not exercised.** No `bleed`
  reading at either width; this design overflows nothing.
- **#1834, colour breaks a tie between identical siblings (Bento I5) — exercised and insufficient.**
  The only tie this run produced is I4's, between two social glyphs 8e-6 apart whose `color` term is
  0 for every candidate, because they genuinely are the same colour. No seat was shifted by one this
  run, so the Bento I5 fault itself did not recur.
- **#1833, an amount names a property the page can write (Bento I4) — not exercised.** No `gap`
  departure and no `fitted` amount appeared; every gap in this design is a whole multiple of 4 and
  every `gap` hint spelled a `utility` class (`gap-16`, `gap-6`, `gap-4`, `gap-3`), never `--space`.
- **#1832, get and check sample the same frame widths — held, in the sense that matters.** Both
  evidential widths are in `measured` on every call of this run, and the desktop frame answered at
  1440 and the mobile at 375 every time. The _other_ eight widths still differ call to call (I6).
- **#1831, a departure with nothing to attribute says undecided — not exercised.** Zero departures at
  the end; the one departure this run produced carried a full payload and `suspect: "page"`, and the
  page was the suspect.
- **#1830, a statement explains the cover member it was read on — held, visibly.** `addressed`
  answered for the logo mark with `names: "unit"`, a `unit` key and all thirteen members of that unit
  listed, which is how I could tell that the design's `Ellipse 458` was being read on an element whose
  siblings are the twelve glyph paths.
- **Bento I2 and I3 (null-payload departures; undistinguished pixels setting `broken`) — NOT MET.**
  See the headline. This design produces no `escape` hints, so neither shape arose and this run
  establishes nothing about them.
- **Testimonials I11 / Bento I7, `measured` not reproducible — STANDING.** I6, now on two pinned
  calls.
- **Testimonials I10, `from: 'drawn'` by layer name — STANDING.** I7.
- **Testimonials I4, `unsettled` with nothing named — CLOSED.** Both regions end `unsettled` and both
  name their two unpaired nodes, and both nodes have an edge row with a `refusedWhy`.
- **Testimonials I5, `departure.suspect` — held.** Present on the one departure this run produced.
- **#1826, an orphan omits `reason` rather than claiming a null one — held, and checked the way the
  Bento correction says to.** Of 51 `fom-dom` rows, `'reason' in row` is true on all 49 matched rows
  and **false** on both orphans, and `refusedWhy` is present on exactly those two and absent on the 49. Counted by key presence, not by null.
- **#1819, a query says which frame its rows are of — held.** Every `edges` and `stated` answer
  carried `design: {file: "OeGlUQ32uOTCQS1uxqMzTL", node: "2683:5670"}` with
  `unasked: [{node: "2683:5668"}]`.
- **#1816, pairs read outward from the design root — held.** `invented: 0` on every check of both
  regions at every revision.
- **#1815, the narrow frame measured at its own width — held.** 375 is in `measured` on every call of
  the run, including the first against an empty page, and the mobile frame answered an evidential
  interval at 375 every time.
- **#1797 / `repair: true` — held.** Four repairs over the run (313/314 -> 317/318 -> 321 -> 323/324),
  each after an edit that moved geometry.
- **#1787, the component catalogue does not depend on the visited route — held.** `seeds` read
  `{mode: "personalized", source: "declared", routes: ["/about-us","/contact","/faq","/footer",
  "/pricing-01","/pricing-02","/team"], unseeded: null}` from a browser that had only been on
  `/footer`.
- **#1810 / #1800, the refusal floor — exercised and passed.** See the negative control.

## What I would fix first

1. **I2.** A `flow` statement names `axis`, `wrap`, `align` and `justify`, and the verdict is reached
   on the axis alone. Three of the four properties it states are not read, so a page can disagree
   with the design about placement at every node of a section and be told `honoured` at every one of
   them. This run had one such disagreement and the check did not see it; it is also the one channel
   the brief's "exercise the flow channel" was aimed at, and 27 of this run's 29 hints were `flow`.
2. **I3.** A `where` over a column name the `from` does not have should fail the call, the way an
   expression every row fails already does. As it stands it answers `total: 0` with `unevaluable: []`,
   and that pair of fields is exactly what a run is told to check before trusting a count — including
   the two controls in this very record.
3. **I5**, then **I4**. Two refusals whose stated word is true of the solve and misleading about the
   state of the page: a node told `unjoined` whose top candidate is occupied by its own parent, and a
   container told `contested` without being told by what. Both are one field away from being
   actionable, and `from: 'ballots'` already holds the answer in both cases.
4. **I8.** `border-color` is not read on the page, so the only colour statement a divider can make is
   unfalsifiable from both sides. The prose already knows what to say about it.

## The calls, in order

1. `git fetch` and `git rebase origin/main` onto **83207e284d**.
2. `list_tabs` -> no server on this worktree. `TURBO_CONCURRENCY=70% pnpm exec turbo run dev
   --filter=design-playground-example -- --port 3043`; `node node_modules/@conciv/cli/dist/bin.js
   auth link http://localhost:3043/ --json` from the host directory; a Playwright persistent profile
   at `/tmp/footer-run/profile` holding two pages at 1440x1000 and 375x900. Authorised first time.
   The two tabs came back from `list_tabs` in the reverse of the order they were opened, again, so
   `innerWidth` was read in each before either was trusted.
3. `external_design_get` with both URLs against an empty `/footer` -> both regions `not-yet` with one
   `setup` hint each, 73 `accounted` rows, `measured [375,1440,703,895]`, `unserved []`,
   `unanswered []`, and the one `unread` entry of I1.
4. `external_design_query from: 'stated'` on each frame -> 43 and 42 rows, `unevaluable []`, every
   fill, stroke, type style and auto-layout rule with its nearest project token. The page was built
   from these two answers and `from: 'drawn'`, and nothing else.
5. `external_design_components({limit: 25})` -> `Separator`, `Card`, `Badge`, `Button` in
   `src/components/ui/`, the lucide icons the project already uses, `rest: 13`, and the
   `obtain` block that says to declare a local component in the page file for anything missing.
6. `external_design_query from: 'drawn'` -> the logo as a 12944-byte file in the plugin's image
   store and the four social glyphs inline as svg, with the one `local` proposal of I7.
7. Build, then `external_design_get({repair: true})` and `external_design_check` on each region,
   three rounds, across revisions 313/314, 317/318, 321 and 323/324.
8. `from: 'edges'` and `from: 'ballots'` on revision 317 for I4, I5 and the `reason`-key check.
9. **Two Figma MCP calls in the whole run**: `create_session` and one `get_screenshot` of
   `3091:5849` at `maxDimension: 588`, which is what settled P2. Neither was needed to read the
   design.
10. The two controls: `external_tanstack_navigate` to `/about-us`, `external_design_get` and
    `from: 'edges'` on `2683:1097`, then the same for `/team`, then back to `/footer`.
11. `page_eval` and `page_screenshot` at both widths.
