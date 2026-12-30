# /about-us, checked a third time

A clean-room run of the design plugin against
`https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/Shadcn-Space?node-id=2652-2628` and the
`/about-us` route of `apps/examples/design-playground`. Everything about the design was read through
`external_design_*`, plus the three Figma MCP calls `unread[].instead` named. Every number below came
back from a live call on this branch.

## The page

`apps/examples/design-playground/src/routes/about-us.tsx` was already on main. It was read, measured
against the design, and **left unchanged**. The reasons are in the verdict below: the check's four
departures all name the design as the suspect side, and the three differences the page does own are a
colour token's notation, a font's own metrics, and anti-aliasing on icon paths — none of which the
repo's rules let a page close without inventing a colour token or hand-sizing one part to fit another.

What was checked by measurement rather than by eye, at 1440px:

| design node                         | design states | page renders      |
| ----------------------------------- | ------------- | ----------------- |
| `2594:13057` headline               | 1152 x 96     | 1152 x 96         |
| `2594:13067` stat value             | 128px / 128px | 128px / 128px     |
| `2594:13069` stat label             | 181 x 24      | 180.94 x 24       |
| `2609:1157` pill row                | 674 x 56      | 669.66 x 56       |
| `2652:2496` / `2501` / `2506` pills | 221/238/199   | 219.1/236.7/197.9 |
| `2594:13070` rule                   | 160 tall      | 1 x 160           |

The pill row and the three pills are 0.6% narrow because the browser's Instrument Serif sets slightly
tighter than Figma's. Closing that would mean writing a width onto a pill, which `AGENTS.md` forbids.

## The verdict

`external_design_get` on the design, then `external_design_check` on region `2652:2628`, both in one
program, `limit: 40`:

```
verdict      disputed
departures   4      (all departure.suspect = "design")
readings     15     (4 violated, 11 advisory/honoured, 38 places)
unexplained  15     (all says: "unstated", 14-320 differing pixels)
unpaired     0
accounted    44, every row state "on-page", 22 units
measured     1440, 404, 491, 551, 588, 623, 651, 697, 738, 795, 859, 905, 979, 1062, 1163, 1309
unserved     []
unanswered   []
unsent       [{field: "pixels.pairs", held: 40, left: 10, reach: "limit"}]
pairing      {read: "stored", revision: "155"}
```

`disputed` is not `done`, and per the skill it is not the page's fault to fix. The four departures are
the three pill fills and the Strategy pill's text colour; each reads that the project's nearest token
sits 1.7-3.9 delta E from the design's hex and concludes the design is the side more likely wrong.

Where the check and my eye disagree: they do not. The check finds no layout, spacing, type-size or
structural fault, and neither did measurement. The check's own pixel pass found 15 differing regions
and classed every one `unstated`; all 15 are lucide icon paths and the rules, the largest 320 pixels.
I believe the check.

The design is one 1440px frame, so fifteen of the sixteen measured widths answer one
`intervals[].unevaluable` each and zero hints: the design is evidence at 1440 and states nothing
below it. Nothing about the page's behaviour at phone widths was judged by anything here.

## Where the tools left me guessing

### 1. `external_page_eval` truncates every answer to 200 characters and says nothing

Fetching a 14,982-byte file through `external_page_eval` returns a 201-character string ending in
`…` (U+2026). Measured inside the sandbox: `context.length` is `201` for a 14,982-byte file, and
`context.includes('\u2026')` is `true` although the file provably contains no byte above 127.

Nothing in the answer says it was cut. `external_design_check` has `unsent` for exactly this, naming
what it held, what it left and the route to the rest; `page_eval` has no equivalent and answers a
string that is not the string.

What it cost: the first three `document` payloads were silently corrupted in transit.
`external_design_get` answered
`{facts: ['text','fills','autoLayout'], how: 'unparsed', detail: 'Invalid Character \`…\`'}`, which was
a correct report of what it received and read to me as a refusal of `get_design_context`'s TSX. Three
calls and one wrong conclusion went into that before the length was checked. The reader's message was
right; the transport lied.

The same elision hits structure: an array of objects returned from `page_eval` comes back as
`[{__conciv: 'object', size: 3, preview: '{…}'}, …]`, so a measurement of several elements cannot be
read at all. Every measurement in the table above had to be flattened into one joined string to
survive the trip.

### 2. There is no way to hand a `document` back verbatim

`unread[].instead` instructs: make three MCP calls and hand the answers back in `document`, "each one
verbatim and prose included". Those answers are ~21 KB. `document` is only reachable from inside a
Code Mode program, and:

- the sandbox has no `fetch` (`ReferenceError: 'fetch' is not defined`),
- it has no file-read capability — `discover_tools` with an empty `toolNames` lists none,
- `external_page_eval`, the only way out of the sandbox, caps at 200 characters (finding 1).

So the only transport the instruction actually offers is pasting 21 KB into the program source. The
`get_design_context` answer is TSX containing backticks and `${assetPathPrefix}`, which collide with
the template literal an agent would reach for, and `var(--padding\/64px,64px)` backslashes, which
double. "Exactly as it came, do not reformat it" and "type it into a TypeScript string literal" are
not compatible instructions.

What I did instead, for the record: wrote the three answers to the host's own `public/` folder with
shell heredocs (literal, no escaping), then reassembled them inside one program with 115 chunked
`page_eval` calls of 180 characters each. That round-trips the bytes intact — `clean: {metadata: true,
context: true, variables: true}`, lengths 4860 / 14982 / 1775 — and it is not something the
instruction suggests or any reader should have to invent.

### 3. `external_design_check` cannot read a pairing made from a handed-in `document`

The headline. In one program, with the full three-answer payload:

```
design_get(document: [metadata, context, variables])
  served     {designSource: "the Figma MCP the agent holds", read: "fresh", age: 0}
  accounted  35
  unpaired   8
  hints      32

design_check(region 2652:2628)        // same program, immediately after
  verdict    not-yet
  pairing    {read: "unpaired", reason: "the design states different content at a node this
              pairing names, so the pairing names a partner the design no longer has there and it
              was not read back; call design_get to pair this design as it stands now"}
  departures 0
  readings   0
```

The call it tells me to make is the call that just ran. The identical pair of calls with
`document: null` answers `pairing: {read: "stored", revision: "155"}` and `verdict: disputed`.

So the escape hatch and the verdict are mutually exclusive. `document` is the only way to learn what
variables the design binds, and a region read that way can never be checked. A run can have the
variable names or a verdict, never both — and the skill says a region is done when the check says
`done`.

### 4. A `document` get leaves the next call's check unpaired

After the `document` gets, a plain `external_design_get` answered `accounted: 44, unpaired: 0,
hints: 38` — the stored REST pairing, intact. An `external_design_check` made as the **next** call
then answered `pairing.read: "unpaired"` with the same "call design_get" reason. Only get-and-check
inside one program recovered the verdict.

Neither answer says a pairing is scoped to the program that made it. The get says it read a pairing
back; the check says there is none. Read in order, as the skill says to, those two answers contradict
each other, and the red-flag list says not to repeat a get on an unchanged page — which is the one
thing that fixes it.

### 5. The escape hatch makes the pairing worse

Same design, same page, same moment:

| design source                 | accounted | unpaired | hints |
| ----------------------------- | --------- | -------- | ----- |
| the Figma REST API (stored)   | 44        | 0        | 38    |
| the Figma MCP the agent holds | 35        | 8        | 32    |

The eight that stop pairing are the five icon instances and the two rules. The hatch closes the
`tokens` gap and opens eight pairing gaps, and opens two new `unread` entries (`text` and `sizing`,
both `unspoken`) that the REST read did not have.

### 6. A node key is not a node key across design sources

`get_metadata` names the first icon `2652:2497`. The pairing built from that same payload reports it
unpaired as `I2652:2497;2425:1152`. The REST read pairs it as `2652:2497`. A `key` learned from one
design source is not a key the other answers about, and nothing says which spelling a `region`
argument wants.

### 7. The departures assert a fact the same answer says it cannot read

All four departures turn on this clause:

> the design states #3b82f61a through no variable of its own while the theme does name the colour the
> page renders, so the design is the side more likely wrong

The design states it through a variable called `Other colors/blue/blue-500-10`, whose value is
`#3b82f61a`. I have that from `get_variable_defs`, which the plugin itself told me to call. And
`unread`, in the same answer as the departures, says why the plugin cannot see it: Figma refused
`/v1/files/:key/variables/local` with `403 Invalid scope(s) … requires the file_variables:read scope`,
so "all 35 of the variables the 39 binding nodes of this design state are unnamed here and the design
is read as binding nothing at all".

The answer knows it is blind there and still reports the blindness as a reading, then assigns blame on
it. Every one of the four departures, and therefore the `disputed` verdict, rests on that clause.
A departure that cannot see the design's variables should say `suspect: unknown`, not `suspect:
design`.

### 8. `hints` is documented as departures and measured as everything

SKILL.md's read order says `hints` is "what the page does not honour". `absences.md` is firmer:
"what the design states and the page does not honour … only where the page departs — which is why an
unbuilt page answers zero."

Measured: 38 hints. The check reads the same 38 places back as 4 violated, the rest advisory or
honoured — the `seen` counts across `readings` sum to exactly 38. Twenty-six of the 38 are `flow`
hints the check answers `honoured`.

A reader who believes either file reads 38 as 38 faults on a page that has 4 disputed ones.

### 9. The type channel asks for the wrong face

Three `type` causes answer advisory with:

> this document declares a face for Instrument Serif that it has not finished loading, so which face
> drew here is not settled

Measured on the live page at the same moment: `document.fonts.status === "loaded"`,
`document.fonts.check('italic 36px "Instrument Serif"') === true`,
`document.fonts.check('36px "Instrument Serif"') === false`.

The page only ever draws the italic face; the probe asks for the upright one. An italic-only webfont
therefore reads as never loaded, on every run, forever — and 12,816 px² is excluded from the pixel
pass on that basis, with "no difference here is either reported or ruled out".

### 10. `design_components` does not list this project's components

The skill says to call it "before writing any component". The app declares `Badge`, `Button`, `Card`
and `Separator` in `src/components/ui/`. The catalog answers:

```
kit   HeadContent, Plus, Scripts, StartClient, StrictMode, VectorSquare, WandSparkles, Zap
app   []
rest  0
```

`HeadContent`, `Scripts`, `StartClient` and `StrictMode` are framework plumbing nobody builds a page
from, and the project's own four components are absent. `show: 'Separator'` answers `components: []`
and offers `import {Separator} from 'radix-ui'` as `standing: "available"` — while the same answer's
`obtain.shared.destination` is `@/components/ui`, the folder the project's own `Separator` already
sits in. Followed literally, the catalog would have had me import a dependency over the project's own
wrapper, into the folder it told me the wrapper is not in.

### 11. `seeds` says the routes name no component it knows

```
seeds {mode: "uniform", source: null, routes: [],
       unseeded: "the routes this project states name no component this catalog knows"}
```

The project has five file-based routes, each rendering a component, with `@conciv/plugin-tanstack`
loaded and `tanstack_route_manifest` able to read them. So `role` is null for everything and the
page/part split the tool's own description promises never happens.

### 12. An answer too large to read: `intervals`

One `external_design_get` answer that carries `intervals` repeats **every hint in full**, `why` prose
included, inside `intervals[0].hints`, and then repeats the same `unevaluable` sentence once per
width, fifteen times, each differing only in the number. That single call cost roughly as much as
every other call of this run put together. `limit` does not reach into `intervals`, and `unsent` does
not name it, so there is no way to ask for the shape of the intervals without their contents.

### 13. `discover_tools` answers each description twice

Every tool comes back with its full description in `description` and again as the doc comment of
`typeStub`. For the four design tools that is ~9 KB of which half is a verbatim duplicate.

### 14. `declared` is empty and does not say why

44 nodes `on-page`, `pairing.revision: "155"`, 0 unpaired, and `declared: 0` on every call of this
run. No `data-conciv-fom` was written to the route file. The tool description promises the stamp pass
writes one "once a pairing settles a design node onto an element whose source place is unambiguous,
confident at or above the floor a check verdict rests on, and matched rather than tentative". Three
preconditions, and the answer never says which one failed — `absences.md` says an empty list means no
claim was written, which is the thing I can already see.

### 15. A stroke colour on a `line` node is read as no colour statement

The one colour difference the page actually owns: `--border` is `oklch(0.922 0 0)`, a neutral grey,
where the design's `border` variable is `#e5e7eb`, a cool one. It lands in `unexplained` as
`says: "unstated"` with 320 differing pixels — every pixel of the 1 x 160 rule, twice over — and no
cause at all, while three colour _agreements_ within 1.7-3.9 delta E are reported as departures.
Only one of the two identical rules is reported; `2594:13079` appears nowhere.

### 16. `instead` does not name the other server's own prerequisites

`instead.calls` is `[get_metadata, get_design_context, get_variable_defs]` and
`absences.md` says "all of them — a part of the set is not enough". The Figma MCP's own instructions
say `create_session` is required before any file tool, including read-only work, and that
`get_design_context` must not be called before loading its skill. Neither is in `instead`, so
following `instead` literally breaks the other server's stated contract. I created the session and
called the three tools; nothing refused me, so this is a contract mismatch rather than a failure.

### 17. The rules the brief names are not the rules of the file it names

The brief says UnoCSS classes, colour tokens from the token table, spacing numbers from
`packages/uno-preset/README.md`. `apps/examples/design-playground` is React with Tailwind v4 and a
shadcn token set, and has no UnoCSS. Followed literally, none of the three applies to the file under
change. I followed the file's own conventions. This is the one place I had to guess at intent rather
than at a tool's answer.
