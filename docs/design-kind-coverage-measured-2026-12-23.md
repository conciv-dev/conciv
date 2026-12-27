# What the plugin emits on a real page

Of the nineteen hint kinds the plugin can emit, seven have never appeared on any real page this
project has run. Measured across six live answers, not inferred.

This is a different question from whether code is reachable. A static unused-code pass says whether a
symbol is referenced; it cannot tell product code from code that exists because a test calls it. This
measures what an agent actually receives.

## The count

Six live answers: three `design_check` and three `design_get`, over `/pricing-01` and `/pricing-02`
against `OeGlUQ32uOTCQS1uxqMzTL`, mostly at 1440, through both the Figma desktop door and the REST
API.

| kind         | hints | departures |     | kind      | hints | departures |
| ------------ | ----- | ---------- | --- | --------- | ----- | ---------- |
| `flow`       | 92    | 700        |     | `reflow`  | 0     | 0          |
| `gap`        | 44    | 372        |     | `media`   | 0     | 0          |
| `escape`     | 141   | 369        |     | `text`    | 0     | 0          |
| `fill`       | 0     | 195        |     | `stroke`  | 0     | 0          |
| `pad`        | 17    | 163        |     | `effect`  | 0     | 0          |
| `painted-by` | 16    | 86         |     | `control` | 0     | 0          |
| `size`       | 2     | 32         |     | `setup`   | 0     | 0          |
| `bleed`      | 26    | 28         |     |           |       |            |
| `type`       | 3     | 6          |     |           |       |            |
| `paint`      | 8     | 4          |     |           |       |            |
| `radius`     | 5     | 3          |     |           |       |            |
| `align`      | 2     | 4          |     |           |       |            |

## What the zeros do and do not mean

**They are not proof those kinds are broken.** They are proof the kinds are unexercised in
production, and that confidence in them rests entirely on fixtures.

That distinction carries more weight than it would have a day ago. On the same day this was measured:
the corpus was found to state every elidable field at the value a default injects, so a round-trip
case that deep-equalled the whole tree was blind to a field being destroyed; the thesis channel named
`fill` was found to deviate a colour while the `fill` kind is about growth share; and four channels
were found to prove `escape` under other names — two of which, `font size` and `fixed size`, now
prove their own kinds once a dialect states the token, leaving `gap` and `fill` on the list in
`ESCAPES_INSTEAD`, each naming the decision in its way. Fixtures passing is weaker evidence than it
reads as.

**Five of the seven have passing thesis channels** — `stroke`, `effect`, `control`, `media` and
`reflow` each prove their kind against a corpus target. So each is proved on a synthetic design and
has never been seen on a real one.

**`setup` is legitimately absent.** It names no design node, so it is no departure and stays in hints
alone; the thesis excludes it deliberately.

**`text` is not a zero, and the table above is wrong about it.** It fires on a real page: the
judgement names `text` eight times and prediction 4's `expressedBy` is `["text"]`, with four findings
at `/pricing-01@375` on design nodes `2547:17696`, `17699`, `17702` and `17705` — a casing drift,
scored real. The six answers counted here are pricing-01 at 1440 and pricing-02 at both widths, and
the route and width where the copy actually differs is not among them. The design states words
everywhere — 26 TEXT nodes, all carrying `characters` — and `readSays` fires only on a difference, so
silence at 1440 is the reader behaving correctly.

**That is a flaw in this measurement, not in the plugin**, and it is the kind this document is most
likely to repeat: a zero here means "not seen in the answers counted", and the answers counted are a
narrow slice. Treat every zero as a question about the sample before it is a question about the code.

## What the remaining six turned out to be

Traced one at a time, each against the design the page was built from:

| kind      | does the design state it?          | where it stops                       | what it is                                   |
| --------- | ---------------------------------- | ------------------------------------ | -------------------------------------------- |
| `media`   | no — 0 IMAGE fills in 111 nodes    | n/a                                  | fixture fact: this page has no images        |
| `reflow`  | no — 0 nodes state it              | n/a                                  | fixture fact, by construction                |
| `stroke`  | yes — 23 nodes                     | the comparison, which **agrees**     | the page draws the strokes the design states |
| `effect`  | yes — 2 shadows, both paired       | the resolver, which **escapes**      | the project names no token for the shadow    |
| `control` | 4 control-ish names, none matching | `readDesignRole`'s whole-name lookup | a gate no real design passes                 |
| `setup`   | n/a                                | n/a                                  | names no design node; excluded deliberately  |

`stroke` is the reassuring one and was verified end to end: all 23 survive `readStroke`, 17 of 23 are
paired, no `border-width` escape appears, so the comparison ran and returned nothing. With
`lengthPx: 2`, a 1.333px design stroke against a 1px border agrees.

**Two of them are channels proving a shape real pages never have.** `effect` passes in the thesis
only because a dialect gives it a token, while production reaches the escape tier — the same failure
as `fill`, in a milder form. `control` is sharper: `readDesignRole` requires the layer name to be an
exact key in `ROLE_OF_DESIGN_NAME`, the playground's names are `check`, `badge`, `arrow-left`,
`advance round buttons`, and none matches — `advance round buttons` contains the word and still
misses, because the lookup is whole-name. The corpus node the channel is proved on is named literally
`NAV`. So the channel proves against a naming convention real designs do not follow.

## The other thing in the table

`fill` reports **195 departures from 0 hints**. Those are not hint-level findings. It is consistent
with what was separately measured about that kind: `observed` is null by construction, `alternatives`
is 1, so `expectedByChance` is 1.0 and every one of those findings is measured by the product itself
as carrying no information.

## What this does not cover

Two routes, one Figma file, mostly one width. A kind might fire on a different page, a different
design, or a width this never reached. The right next measurement is the same count over a page
chosen to state the things these kinds are about — a page with a stroke, a shadow, a form control and
a media query — rather than over more of the same.

## Method

Counted from the `hints` and `departures` arrays of the saved answers, by kind, with `departures`
counted per place rather than per cause. No code changed, nothing re-run, no door called.
