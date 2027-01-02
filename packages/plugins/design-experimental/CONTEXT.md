# The design plugin's vocabulary

What the words mean, where they are defined, and which of them collide.

Written because the language is real and was nowhere written down: in one session three wrong
conclusions were reached by reading a term the way its name suggests rather than the way the code
uses it. Every entry names a file and a line. A term with no grounding was invented and is not here.

The long form is in the three lane reports under `~/.claude/inbox/dxvocab*/`; this is the part a
reader needs.

## What the plugin does

A **design** is read from a **design source**. A **page** is measured in a browser. The two are **paired**,
node to node. What the design states about a node becomes a **hint**; what the page does with it is
scored into a **delta**; the two are joined into a **departure** that an agent reads. Pixels are
compared separately and attached as evidence.

## The models and what joins them

### model

One of five namespaces a node can live in: `fom`, `dom`, `cssom`, `com`, `src`.
Where it lives: `src/model/edge.ts`, `ModelSchema`.

- **fom** — the design. A Figma node as this plugin reads it.
- **dom** — the page. An element as the browser laid it out.
- **cssom** — the rules that painted a page element.
- **com** — a component. **Two incompatible key spaces share this model**; see the collisions.
- **src** — a place in the project's source.

### edge kind

A joined pair of nodes, one kind per question being asked.
Where it lives: `src/model/edge.ts`.

`fom-dom` is the pairing a verdict rests on. `fom-src` carries a design layer to a component
**definition**. `dom-cssom` attributes a painted pixel to the rule that painted it. `com-dom` and
`com-src` carry a rendered instance.

**`fom-com` and `com-src` do not compose.** Their `com` keys are different kinds of key — see the
collisions. The spine walks `fom-dom` → `com-dom` → `com-src` (`src/pairing/joins.ts:421`–`:447`,
hops named `SOLVED_HOP`, `INSTANCE_HOP`, `AUTHORED_HOP`). So `fom-src` is the only edge that can say
which component a design layer is when the page built no instance of it. That is why no edge kind is
removed for having no producer: a kind with no producer is a missing call.

## Reading a design

### designSource

A source that can answer a design: the Figma desktop server, the Figma REST API. The REST API
answers whenever the desktop design source cannot, and both the choice and every fallback are log lines.
Where it lives: `src/figma/design-source.ts`. **A recording is not a design source** — replaying a stored page
reading attaches no `Served` and names no design source.

### served

Which design source answered, whether the answer was `fresh` or `stored`, and how old a stored one is.
Where it lives: `src/model/tree.ts`, `ServedSchema`.

### unread, and how

What a design source could not read, one entry per reason, each naming the facts it covers.
Where it lives: `src/model/tree.ts:26`.

The arms of `how` are the point of the whole vocabulary: `bounded` (cut short by a deadline),
`refused` (the design source said no), `unreadable` (answered nothing a reader could use), `unshaped`
(answered a shape this design source does not read), `unparsed` (answered code the parser refused), `unasked`
(this design source did not make the call), `uncarried` (**the answer does not carry that fact at all**).

**A fact a design source could not read and a fact a design source never carries are different claims.** An empty
`unread` means the design source carried everything it is asked for, so silence and agreement are different
answers.

## What a design states

### hint, and kind

What the design states about one node. Twenty kinds in a discriminated union.
Where it lives: `src/hints/hint.ts`, `HintSchema`.

Twenty kinds live in seventeen files: `flow.ts` holds six (`flow`, `gap`, `pad`, `fill`, `align`,
`bleed`) and `type.ts` holds two (`type`, `paint`). There is no `paint.ts` holding the `paint` kind —
`src/model/paint.ts` exists and holds something else.

**Two kinds break the shape.** `setup` names no design node and no page node. `escape` names both
but its `departure` is nullable. Any sentence of the form "a hint names a design node and a page
node" has those two exceptions.

### escape

The kind that fires when the design states a value the project names no token for.
Where it lives: `src/hints/escape.ts`. It is a hint rather than an error because a value with no
token is a fact about the project, not a failure to read.

### dialect, and tier

A **dialect** is the set of tokens a project states; production builds it with `readDialect`
(`src/vocabulary/css-harvest.ts:311`).

A reader resolves a stated value through **tiers** and reaches the escape tier when no tier above
claims it.

## Measuring a page

### reading, interval, width band

A **reading** is the page measured at one width. An **interval** is the width band a reading governs.

### stated against whole

The page sends a **delta** — only what changed since the interval before — and the engine grows it
into a **whole** reading. A delta silent about a field says nothing about it; it does not say the
page states none. That is why the whole shape carries no default: `partial()` does not suppress one.
Where it lives: `src/page/measurement.ts`, `src/page/reply.ts`.

### mirror against live

A reading is taken from the real page (`live`) or from an offscreen frame laid out at another width
(`mirrored`). The pixel pass is given the live one.
Where it lives: `src/page/runtime.ts:72`.

## Checking

### delta, and verdict

A **delta** is what the check decided about one hint. Its **verdict** is `honoured`, `violated` or
`advisory`.
Where it lives: `src/check/delta-machine.ts`, `src/model/check.ts`.

### stands

Whether the pair a reading was taken against is one a verdict can rest on: `confident` or
`unconfident`. An unconfident pair reaches no verdict beyond `advisory`.
Where it lives: `src/model/check.ts:6`.

### observed

What the page was seen to render. Null when the reader computed nothing to report — which is a
defect where the reader measured something and discarded it.

### expectedByChance

**Two different statistics share this name**; see the collisions.

## The answer

### departure, cause, place

A **departure** is the join over every signal: the hint, the delta, where it lives in source, what
the pixel pass saw, how sure the pairing was, and the query that reaches the ballots. Departures are
grouped by **cause** — one hint kind, what the design states in it, and what the check answered —
because one family in the theme is one fix however many nodes it reaches. Each **place** is where
that cause was seen.
Where it lives: `src/tools/departures.ts`, `src/tools/schemas.ts`.

The answer is joined, not reduced: no signal is dropped or collapsed into another.

### measures, and closeness

What the counts of the check's answer measure and what they do not, one prose entry per field a reader
reaches for to rank two builds of one region, carrying no number of its own.
Where it lives: `src/tools/schemas.ts`, `WHAT_THIS_ANSWER_MEASURES`; `quality` carries the same statement
about itself in `quality.measures` (`src/check/pairing-quality.ts`).

**Closeness is `pixels.compared.differing` read with `pixels.compared.text.differing`, and nothing else.**
It is a measurement of the two pictures, so no seat taken or refused and no statement declined can invert
it. `verdict`, `departures`, `unpaired` and `quality.score` are each read off the pairing or off what the
check stood behind, and measured over four sections of one design built two ways each of them ranked the
two builds the other way round from the pixels at least once — which is why `measures` states it in the
answer rather than in documentation alone.

### measured, sampling, transportCut, unserved, unanswered

`measured` lists the sampled widths returned to the call. As `sampling` explains, get and check select
the same widths for the same layout, viewport and design frame widths. A check compares only the
selected frame’s band. `transportCut` names readings omitted by the page reply size limit.
`unserved` names other gaps, including measured widths no frame governs. `unanswered`,
in `design_get` alone, names frames whose page pairing did not answer, with the band and reason. **They say nothing about how much the
design source carried** — a region whose text, fills and autoLayout were never read is measured all
the same, with those facts named in `unread`. They replaced `finished`, which was one word for two
different derivations in the two tools and told a reader the work was over.
Where it lives: `src/tools/schemas.ts`, `src/pairing/settle.ts`.

## The pixel pass

### compared, pair, side, crop

A **pair** is two pictures compared at one scale. **Sides** are what a finding carries when the two
pictures could not be compared at one scale — each cut at its own box, with the reason. A finding
carries `pictured: 'crops'` or `pictured: 'sides'`, never both.

### the mask

The boxes of text are left out of what the comparison weighs, because Figma hints glyphs its own way
and the browser the operating system's. The pass states how many pixels it left out, and which
reading of the page's glyphs it used.

## The thesis

A **channel** is a fixture case: a target, a deviation, and the kind it should move. **A channel is
not a hint kind** — several are named after one and prove another.

The thesis is a **differential** instrument: it runs the same pipeline twice and asserts how the two
runs differ. **Anything that degrades both arms identically cancels out and the harness reports
green.** That is a property to know, not a flaw to fix — it is how a field destroyed on every live
reading went unnoticed by every test.

## The grade

The **judgement** is a person's labels for findings. The **ratchet** records the best grade reached:
`real` may never fall, `false` may never rise, and **`unaccounted` is `z.literal(0)`** — a finding
nobody has judged is not a pass. When a fix surfaces findings no label covers, the answer is a
judgement that covers them, not a wider ceiling.

---

# The collisions

Each of these cost real time. They are listed because a glossary that explains them apart is the
second-best outcome; the best is that they stop colliding.

## `Channel` — a name reused by accident

`src/model/stated.ts:4` is the dimension a comparison is measured along: `position | length | angle |
area | color | text`. `Channels` (`src/model/paint.ts:72`) is an RGB triple, and `ChannelOrderSchema`
(`src/model/nodes.ts:260`) is the order a picture states its bytes in.

Nothing about either suggests the other. **The production type is referenced in exactly one place —
the field that declares it** — and is imported by name nowhere, while the thesis one is the word
people actually type. So a reader learns the fixture sense and then finds the word meaning something
else in the model layer, which is where it looks most authoritative. Three of the production type's
six values are never produced anywhere: `position`, `angle`, `area`.

## `com` — two key spaces in one model

A rendered instance is keyed by the dom key of the element it rendered
(`src/identity/trees.ts:72`). A component definition is keyed `specifier#exported`
(`src/components/fom-com.ts:29`). Both are written to `objects` under `model = 'com'`, and no join
exists between them.

## `target` — the page node, not the design node

`hint.target` is the **page** node (`src/hints/hint-reader.ts:1263`, `ref: partner.page`). The
thesis's `Target.design` and `hint.design` agree; the thesis's `Target.page` and `hint.target` agree.
The word is what swaps sides.

## `settled` — four things

The service counting pairs settled below two nodes; a local in `bandStabiliser`; `Scored.settled`
meaning every standing reads matched; and the mirror meaning the page stopped moving. **The thing a
reader most expects it to name — a target whose stored mapping may be reused — is not called
`settled` anywhere in the type system.** It is a conjunction at `src/pairing/settle.ts:376`–`:382`
and only the log line says the word.

## `expectedByChance` — two statistics with opposite consequences

`1 / alternatives`, which downgrades a finding (`src/check/delta-machine.ts:610`), and an expected
false-alarm count, which deletes one (`src/check/image-levels.ts:127`).

## `Stated` — an honest overload with one wrong name

The domain's verb is _states_, so both derive correctly: a row holding what two sides state about one
property (`src/model/stated.ts:20`), and the wire delta (`src/page/measurement.ts`). Only the bare
`Stated` is wrong; the delta family is well named.

## `read` — a discriminant in three unions

`'fresh' | 'stored'`, `'whole' | 'unstated'`, and `'styles' | 'nothing' | 'shape' | 'unparsed'`.
Harmless apart, costly when two appear in one function.

## `fill` — three things

The hint kind, about the share a node grows to along its parent's flow (`src/hints/flow.ts`, beside
`Pad` and `Flow`). The thesis channel named `fill`, which deviates a **colour** and therefore cannot
move the kind. And Figma's "fills", which is paint. **The kind is not about colour.**

## `CostMatrix` — holds scores, not costs

## `verdict` — two enums on one answer object

`CheckOutput.verdict` (`src/tools/schemas.ts:17`) against `says.verdict` (`:337`). One record carries
both under the one word.
