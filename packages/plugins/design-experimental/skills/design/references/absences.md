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
| `pending`                 | page nodes still outstanding. One entry is enough to make `finished` false.                                                                                                                                                                                                                                                                                                                                                 |
| `intervals[].unevaluable` | the design states nothing at that width.                                                                                                                                                                                                                                                                                                                                                                                    |
| `unexpressible`           | carried nothing in any call made while writing this, so it is not described here. Read its own entries if you get any.                                                                                                                                                                                                                                                                                                      |

## What `unread.how` says

One entry of `unread` names the facts it covers and how the design source came to not carry them:

- `bounded` when the call was cut short by the deadline it states.
- `refused` when the design source said no.
- `unreadable` when it answered with no content at all.
- `unshaped` when it answered in a shape this design source does not read that fact from, naming that shape
  in `shape`.
- `unparsed` when it answered code the parser refused, naming the first thing it refused in `detail`.
- `unasked` when this design source did not make the call: either the design names a node that call cannot
  be asked about, which is the document root a Figma link that names no node resolves to, or the call is one
  only the caller can make, which is what `instead` names.
- `unspoken` when the call answered and carried that fact for some nodes of the design and not for others,
  naming those others in `nodes`.
- `uncarried` when the call answered in full and its answer does not carry that fact at all, which is how
  the Figma desktop server reports the clip, stroke, effect, opacity, reflow, growth and constraint facts
  the REST API reads.

Every entry names the design source it is about in `designSource` and the call in `call`, so a design
assembled from more than one source says which one came up short at each fact. `served.designSource` names
the one that answered the design itself.

## `unread[].instead` — the call you can make

An entry carries `instead` when a design source the **caller** holds reads what the one that answered
cannot. It is an instruction, not a diagnosis:

| field   | what it says                                                             |
| ------- | ------------------------------------------------------------------------ |
| `mcp`   | the MCP server to call, by the name it is registered under.              |
| `calls` | the tools to call on it, all of them — a part of the set is not enough.  |
| `file`  | the Figma file key to pass.                                              |
| `node`  | the node id to pass.                                                     |
| `pass`  | the field of the next `external_design_get` to hand the answers back in. |

Measured today: a `design_get` on `2652:2628` answers
`facts: ['tokens'], how: 'uncarried', designSource: 'the Figma REST API', call: '/v1/files/:key/variables/local'`,
because Figma refuses that call with `403 Invalid scope(s)… requires the file_variables:read scope`, so all 35
variables the 39 binding nodes of that design state are unnamed and the design is read as binding nothing at
all. Its `instead` names `plugin:figma:figma`, the three calls, that file and node, and `document`.

**Why all three calls and not just `get_variable_defs`.** The REST API states a binding on a node as a
variable **id** (`boundVariables: {fills: {id: 'VariableID:…'}}`) and resolves it through a table keyed by
that id. `get_variable_defs` answers names and values and **no ids at all**, so there is no key to join it
onto a REST read — handing back the defs alone names nothing. The join lives in `get_design_context`, which
writes the variable into the class as `var(--name,fallback)` on the node that binds it. So the payload is
read as a design source of its own, not as a patch on the REST read.

## Handing a Figma MCP payload back as `document`

`document` takes the three answers, tagged, and the reader reads them into the same `FomNode` shape every
other design source is read into. Nothing bypasses the model, and `served.designSource` answers
`the Figma MCP the agent holds`.

```ts
const payload = {
  figma: 'mcp',
  file: '<file key>',
  node: '<node id>',
  metadata: '<the get_metadata answer>',
  context: '<the get_design_context answer>',
  variables: '<the get_variable_defs answer>',
}
const got = await external_design_get({design: '<the figma url>', page: null, region: null, document: payload})
```

- Hand the answers back **as you received them**. The server appends instruction prose after the payload
  (`</symbol>IMPORTANT: After you call this tool…`, `}SUPER CRITICAL: The generated React+Tailwind code…`);
  the reader cuts it and reads what came before, so there is nothing to strip.
- `metadata` is required: it is the structure, and without it there is no tree. `context` and `variables` are
  each optional, and leaving one out is answered with its own `unread` entry and its own `instead` rather
  than with a silent gap — so a partial payload degrades the way an unread REST call does.
- An untagged value in `document` is still read as a Figma REST nodes document, as before.
- The payload carries no picture, so `external_design_check`'s pixel pass has nothing to export from it.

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

## `finished` is not completeness

`finished` says only that the call completed the work it set out to do — every width it asked for was
measured, every pairing it started answered. It says nothing about how much the design source carried.
Measured: an `external_design_get` against a design the page does not implement answered
`finished: true` with every node of it in `unpaired`. Read it beside `unread`; neither alone says the
answer is whole.

## `unexplained`

The pixel pass's own finding: a region that differs with nothing in the vocabulary to account for it.
It carries no verdict and names no hint, so it never closes or blocks a region on its own.
