# What each absence means

Every claim here was read off a live call against the playground on `/about-us`.

## The four `accounted` states

`accounted` is what the page owes, read off the design alone and informative before a page exists. `state`
is what is owed at that node and `identity` is what the matcher established; they are kept apart so that a
picture discharging an obligation never erases the record of a failed match.

One row per design node that is an accounting unit or holds one, naming in `frame` the file and node of the
design that owes it, the FOM node key to pass back as `region`, the parent, the layer name, the role — `text`, `graphic` for an image or a drawing counted as one
however many paths it holds, `surface` for a node that paints of its own or stands for a component this
design source did not expand, `group` for one that paints nothing and only holds — and `units`, the
accounting units at or under that node including itself, so the region root carries the total.

A component instance the design source states nothing beneath — MCP gives a Logo instance a name and a
box and no children or paint of its own — is one accounting unit, with the role `surface`. The page owes
whatever that instance draws, and a source that does not expand it says something about itself and
nothing about the page, so the row is there to be built against rather than left for a reader to find by
subtracting `accounted` from `stated`. Measured on the four frames the playground's recorded MCP answers
hold: 77, 76, 91 and 91 rows, of which 17, 17, 20 and 20 are instances with nothing stated beneath them.
Use `stated` for the full design tree and `edges` for the pairing of a particular key.

| state       | what it says                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `on-page`   | a stored pairing names the node.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `covered`   | an ancestor's page crop and design crop are the same bytes, which discharges every unit beneath it that is not itself `on-page`. Those appear as a count in `covers` on the ancestor's row rather than as rows of their own. A covered unit still counts in `units`, so deleting work never improves a number here.                                                                                                                                                                                                                            |
| `unmatched` | the matcher found no counterpart. That is what it says — not that the thing is missing from the page. This is the only state that is work.                                                                                                                                                                                                                                                                                                                                                                                                     |
| `unchecked` | nothing was established at all. It claims nothing whatever: an inventory full of `unchecked` is a statement about this tool and never evidence that a page is empty. Its `at` is empty, because a width beside it would read as a claim it does not make. A page with nothing built on it does not read this way: the matcher looks over it, finds a counterpart for nothing, and every row reads `unmatched`. So a whole inventory of `unchecked` means no pairing ran over the region — read `served`, `unreached` and `unanswered` for why. |

`at` names the widths the state was established at, and `covers` the units a picture discharged with the
width run that discharge governs and the width the picture was taken at — so a card that matches at one
width claims nothing at another.

Measured on `/about-us`, before an instance carried a unit of its own: 44 rows over 22 units, `role`
spread `group` 22, `text` 10, `graphic` 8, `surface` 4, and the `unmatched` keys equal to `unpaired`
exactly. Rows outnumber units because a node that merely holds a unit gets a row too.

**`accounted` can be empty.** Measured against a design this page does not implement, served from a
stored read 58 hours old with `served.designSource: 'unknown'`: zero rows, beside 60 entries in
`unpaired`. So an empty inventory is not a page that owes nothing — check `served` first, and fall back
to `unpaired`. Whether a successful `reread` repopulates it is **not established**: the re-read this was
tested with was refused by Figma with a 429, and the answer said _"nothing the store held was dropped"_,
so a refused `reread` at least costs nothing.

## Yours to act on

| field                     | what it says                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unpaired`                | design nodes with no page partner, one entry per node of each design that refused it, naming that design in `frame`, however many kinds of pairing left it unpaired, so a capped page of it holds that many distinct nodes. Build them, or read why each was refused from the `refusedWhy` of its `from: 'edges'` row.                                                                                                                         |
| `intervals[].hints`       | the candidates a check weighs, not faults. One entry per property of a design node the pairing already paired, read against the page's computed style at that interval's width; a `flow` per paired auto-layout node, a `media` per paired image node and one `escape` proposing `--space` per region with a fitted base and no project step are written with no comparison to the page at all. With no pairs, look for `setup` hints instead. |
| `departures` (check only) | the hints the check answered violated. The field to count a page's faults in; a page that matches empties it. A hint the deltas answered `honoured`, or left `advisory` because its pair is not confidently matched, is not here, which is why `intervals[].hints` runs well ahead of `departures` on one region at one moment.                                                                                                                |

## Facts about the instrument, not about your page

| field                     | what it says                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unreached`               | a source or pairing could not be reached in full. Measured: `"the design at OeGlUQ32uOTCQS1uxqMzTL/2547:18347: Figma answered 429: Rate limit exceeded could not be reached"`. A frame that does not arrive is named here rather than silently dropped, so read it before concluding a frame states nothing. A frame that arrives with nothing inside it is named here too: `get_metadata` answered above a node states that node self-closing, and a design read from such an answer holds one node, owes nothing and so answers no departure whatever the page does, which is the answer a page with nothing wrong gets. Measured on `OeGlUQ32uOTCQS1uxqMzTL/2683:2896`: one node from the page's own answer against fifteen from the frame's. Answer `get_metadata` at the node this row names and hand it back in `document`. |
| `unread`                  | the design source answered and does not carry a fact, one entry per reason per frame, each naming in `frame` the design it was asked of and the facts it covers. Measured: `facts: ['tokens'], how: 'uncarried'`, because Figma refused `/v1/files/:key/variables/local` with a 403 missing-scope error, so every bound variable in that design reads as unnamed. An empty list means it carried everything it is asked for — silence and agreement are different answers here.                                                                                                                                                                                                                                                                                                                                                   |
| `transportCut`            | a reading the page reply size limit kept out. Raising `limit` cannot retrieve it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `unserved`                | a width or interval the page could not serve for another reason, or a measured width no frame governs.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `pending`                 | widths or nodes still outstanding, including nodes left over by a pairing that answered only in part.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `intervals[].unevaluable` | the design states nothing at that width — a frame drawn at that size would; see the width trap.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `unexpressible`           | declined hints and their reasons. In a check, an `escape` entry also flags a violation with no authored name on either side. The violation remains in `departures`. Check `intervals[].unexpressible` for the width it applies to.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

## The three `served.read` states

`served` says where the design itself came from, and `read` is the one field that says whether
anything checked it.

It is a list, one entry per design ref the call read, each naming in `frame` the file and node it
describes — a call over one ref answers a one-entry list, because a shape that changed with the number
of refs would make every reader handle both and would hide a wrong assumption in exactly the case
nobody checks. Match an entry's `frame` to the row you are reading: the `frame` of an `accounted` row
names which entry of `served` answered for it, and two frames of one call are genuinely served through
different doors — measured on `/features`, the Features design read `readerFormat 2 / current` while
the Team design read `1 / older` in the same answer. An empty list is a call no design arrived for;
read `unreached` for the reason.

| read        | what it says                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `fresh`     | the design source was read on this call, and `age` is 0.                                                                                                                                                                                                                                                                                                                                                                             |
| `stored`    | the design came from the store and the version call confirmed the store holds the version the file stands at. `age` is how old that read is and not how stale it is: a checked stored read is as current as a fresh one.                                                                                                                                                                                                             |
| `unchecked` | the design came from the store and nothing confirmed it, either because the version call did not answer or because it answered and named no version. `why` says which, and quotes what answered. The design may have moved on by anything at all, and `age` is still worth reading, because 14 hours unchecked and 20 seconds unchecked are different facts. Pass `reread` to drop the held design and read the design source again. |

A read nothing verified is never shaped like one that was verified, so a reader that handles `served[]`
is made to handle this one rather than finding it by joining `read: 'stored'` to an entry of
`unreached` by hand. The fact has exactly one home for the same reason: `unreached` no longer names
the version call, because `read` and `why` say the whole of it.

The check is `/v1/files/:key/meta`, which answers the file's own `version`. The Figma OpenAPI spec
documents that field as _"The version number of the file. This number is incremented when a file is
modified and can be used to check if the file has changed between requests"_, which is this question
exactly. It is deliberately not `/v1/files/:key/versions`, which the same spec describes as fetching
_"the version history of a file, allowing you to see the progression of a file over time"_: a history
lists the versions someone named, so a file edited without naming one can keep answering the same id
there, and a check that cannot see that edit would report `stored` for a design that has moved on. It
is also not `/v1/files/:key`, which answers a whole document to read the same one field off it.

What each call costs, measured against one live file: `/v1/files/:key/meta` answers 1,076 bytes and
carries `version`; `/v1/files/:key/versions?page_size=1` answers 1,407 bytes; `/v1/files/:key?depth=1`
answers 971 bytes on a file holding one page and grows with every page a file holds, and there is no
smaller shape of it — `depth=0` is refused with `400 {"err": "The 'depth' parameter must be a number
and greater than 0"}`. So size is not what separates them. The quota is: Figma's rate-limit
documentation puts `GET file` and `GET file nodes` in Tier 1, version history in Tier 2 and `GET file
metadata` in Tier 3, and the type a 429 names is the seat and not the endpoint — `low` for Collab and
Viewer seats, `high` for Full and Dev seats. On a starter plan a Dev or Full seat is allowed 10/min of
Tier 1, 25/min of Tier 2 and 50/min of Tier 3; a View or Collab seat is allowed 20 a month of Tier 1,
5/min of Tier 2 and 10/min of Tier 3. That is what the refusal measured earlier was: `429 {"err": "Rate
limit exceeded"}` with `retry-after: 346394` (96 hours), `x-figma-plan-tier: starter` and
`x-figma-rate-limit-type: low` is a Tier 1 monthly allowance spent on a View seat, not a call made too
often. The check runs on every read and rests on the most generous tier of the three, while the read it
guards does not, so a design can be confirmed current while it cannot be read again: expect
`read: 'stored'` beside a `reread` that is refused and costs nothing.

`unchecked` is what is left when that one call does not answer, or answers without naming a version.
Either way the held design is served: a version this call could not establish never forces a reread,
because one dead call would otherwise re-read every design on every call for as long as it stays dead,
and the measured refusal lasts 96 hours.

`supplement` always reads `unchecked`: it is the store filling in facts a fresh read came back
without, and no version call is made of the design those facts are taken from.

## What `unread.how` says

One entry of `unread` names the facts it covers and how the design source came to not carry them:

- `bounded` when the call was cut short by the deadline it states.
- `refused` when the design source said no.
- `unreadable` when it answered with no content at all.
- `unshaped` when it answered in a shape this design source does not read that fact from, naming that shape
  in `shape`, and naming in `nodes` the nodes it answered that way where the shape is a property of some nodes
  and not of the whole answer — which is how a node whose paint `get_design_context` states as an exported
  asset, or in a form this reader does not read as a paint, is told apart from a node the design states no
  fill for at all.
- `unparsed` when it answered code the parser refused, naming the first thing it refused in `detail`.
- `unasked` when this design source did not make the call because the design names a node that call cannot
  be asked about, which is the document root a Figma link that names no node resolves to.
- `unspoken` when the call answered and carried that fact for some nodes of the design and not for others,
  naming those others in `nodes`.
- `uncarried` when the call answered in full and its answer does not carry that fact at all, which is how
  the Figma desktop server reports the reflow rule and the constraint anchor the REST API reads. An opacity
  it writes a utility for only where Figma states one below full, so that absence is `unspoken` and names its
  nodes.

## What `declared` says

`declared` is what the page itself says about which design node an element was built from, and whether the
evidence agrees. Each entry says which of five it is.

- `corroborated` names the design node and the page node the pairing joined them at, with the confidence and margin of that pair, because a declaration that held is worth saying and not only a silence.
- `contradicted` names the same two and does not substitute what the solve preferred for what the page claimed: paired is the design node the solve put on that element, elsewhere the page node it put that design node on, and either is null where the solve named none, which is the pair being refused rather than reassigned.
- `absent` is a claim naming a key no design the call read holds a node under, which is an id that named nothing or no longer does. It is the one entry whose `frame` is null, because no frame of this call claims it.
- `unrendered` is a design node a settled pairing named at a source opening no element on this page carries a stamp for, so what was written there was swallowed before it reached the DOM, which is this plugin’s own bug and is reported rather than resolved by falling back to matching. It names that opening in `site` by the stamp key the pass carries for it, which is the one address a claim holds across an edit, and not by a line and column, which an edit above it would have moved — that opening is on no element of this page, so there is no position left to name it by.
- `unclaimed` is a design node a settled pairing paired onto an element and the stamp pass refused to claim, naming in `failed` the precondition it failed, in `place` the file, line and column of the source opening the id would have been written on where one is known, and in `why` the step that would close it. Its values are `crowded` (the pairing marks the seat crowded, a rival candidate scoring within the margin it separates seats by, so the element cannot be told from that rival), `joined-under` (the pair was decided inside a cover and joined under the design node that anchors that element rather than anchoring it, and the element names the node that anchors it, whether the cover joins them as a containment or as a part, so the id on it names the anchor and this node is named by the cover it was joined into), `below-floor` (the pair scores under the confidence a check verdict rests on), `tentative` (the standing has not held for a second run), `no-source-place` (no stamped component names a source place for that element), `place-shared` (one opening renders several elements, as a list or a map does, and one of those rows could not be read back as a row at all, so every row of it is left unclaimed rather than one id landing on the wrong one), `row-shared` (two rows of one opening read back the same key, so the key does not tell them apart and one id written there would name both rather than one; a key the pass can read back is not yet a key that names one row, and an ordinal key is where the two part, since it names a position and the same position under a second parent reads the same key, so what closes it is a key whose value differs per row, read from the data of the row it names rather than from where that row sits), `rows-by-order` (the page told the rows of that opening apart only by the order they appear in, which is a row with no key the pass can read back on it or above it, or a row a component renders, since the key is written at the call site as a prop and a component that does not pass on the props it is given renders one opening the page keys alike for every row) and `node-shared` (several design nodes name one place, so an id written there would silence the rest, and one of them can belong to a design this call did not name). A row whose rows carry a key the pass can read is claimed per row instead, and so is every opening inside such a row, which takes the row of the nearest opening above it that carries one, and so is a row a component renders when that component spreads the props it is given onto the element it renders, which carries the key written at its call site through to the DOM for the pass to read back out of those same props. A node that earned no claim is one of these rows rather than an absence, so a reader never has to read this plugin's source to tell why a node it expected is missing.

Every other entry names in `frame` the file and node of the design it was read against, and a call over
several designs answers one entry per design that states the key — a key a landing-page document and a
navbar document both hold is corroborated twice, once under each, which is two true answers and not a
duplicate. The plan every entry stands on is the one the stamp pass itself writes from, which folds every
design of every observed route together, so a row answers for the design the call named against what the
pass actually did: a node the pass refused is an `unclaimed` row of this answer even where the design
contesting its place is one this call did not name, and `node-shared` says so in `why`. That costs a
single-design call on a route with remembered siblings an `unclaimed` row per contested node where it
used to say nothing — measured on the playground's `/team`, the Team design alone plans six nodes, the
sibling frame contests one of them, and the page carries the other five. Read `overclaimed` for the
elements two designs of this call both seat on.

A caller writes a claim of its own by putting `data-conciv-fom` on the opening it builds a node from: the stamp pass keeps an attribute already there and never overwrites it, so the page states it, the next pairing takes it as a seed of no weight, and these same five entries report what became of it. A seat a claim named says `declared` where an inferred one says `vote`, and it keeps the ballots it was scored on, so a declared seat is read by every check an inferred one is.

An empty list means the page carried no claim and no settled pairing had written one, which is what every page answered before this existed, and on a page that paired at all it also means no pairing was refused. `unclaimed` is as long as the pairing is wide, so `limit` cuts it like any other list and `unsent` says how many rows it held back. It names no version: the design a key names can have moved on since the pairing that earned it, and nothing here detects that.

## What a null in the component catalog says

| field                       | what it says                                                                                                                                                                                                                                                                                                                                                                                                        |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exported` and `importLine` | both null on a component a route file declares inside itself. A file route names its page in the same file and never exports it, so the catalog lists it to know it, and there is no export name to write and no import line that would work. `why` carries the file it is declared in and the step that would make it importable. They are null together or not at all; nine such rows measured on the playground. |
| `why`                       | null on every row that is importable, so a reader checks one field rather than joining two.                                                                                                                                                                                                                                                                                                                         |
| `unresolved`                | the specifier an import could not be placed as a package or as a path, null where it was placed. A row carrying one also carries a null `tier`.                                                                                                                                                                                                                                                                     |
| `seeds.unseeded`            | why no route seeded the order, and null wherever `seeds.routes` holds any. It is one of two silences and says which: no plugin declared the routes and no page was measured, or the routes were stated and named no component the catalog knows.                                                                                                                                                                    |
| `rank.routes`               | null wherever the routes were never known, and a count otherwise — `0` meaning no route reaches that component, which is a different answer from never having looked.                                                                                                                                                                                                                                               |

Measured with `@conciv/plugin-tanstack` loaded: `seeds` `{mode: 'personalized', source: 'declared',
routes: ['/about-us', '/pricing-01', '/pricing-02', '/team'], unseeded: null}` over 27 components,
`role` `page` on four and `part` on 23.

## The width trap

A single frame is evidence only at the width it was drawn at. Measured on a 1440 frame: every hint of
the answer fell in the one interval covering 1440, and every other interval answered zero hints and one
`unevaluable`, reading _"states no reflow rule anywhere, so the design is evidence at the 1440px it was
drawn at and states nothing at 362px… where a design is responsive it says so in a second frame a
re-layout cannot read"_.

The intervals themselves come from the page's own declared breakpoints, so both their count and their
widths move when the page's CSS does — two readings a day apart gave seven intervals and then six, at
different widths. Read `intervals[].width`, never a list from a document.

The other frames are in the file. A section is drawn once per device, the frames side by side on the same
Figma page: measured, Team Section is `2683:1097` (Desktop) beside `2683:1096` (Mobile), and About Us and
Contact are drawn the same way. `get_metadata` on their parent lists them by name, so a URL naming one frame
is a question about which siblings it has and never evidence that it has none. Three runs in a row read a
lone desktop frame and answered ten intervals, all ten `unevaluable`; nothing was wrong with the tool.

Pass every frame in the `design` array. Each governs from its own width up to just under the next.
A later get for one of those frames on the same route still requests each sibling’s stated width.
It pairs only the named frame. The next check still knows the siblings.

## A length the design states is not a length to write

Frames state behaviour, not size: what fills, what hugs, what the gap is and which way the children stack, at
a narrow size and at a wide one. The page runs continuously between them and past both ends, so the width a
frame was drawn at belongs to the frame.

That is why a `growth` or a `reach` departure is often the page being right. The design states `fixed` — a
length pinned at the node — where the page fills what its parent leaves it, or reaches that length from what
it holds and the padding at each end, and the reading hands over no instruction to fix the length: it carries
the two ways the sides arrive and never a number to write. Both say in `discriminates` whether they tell the
two sides apart at all, and one that tells them apart nowhere — a fixed length the page's own rule measures
the same pixel at, a page that pads what it holds by the step the design's own length comes to — is answered
`advisory` and is no departure. What closes it is the padding, the gap or the children that length is a sum
of, each of which is read at the node it is written on, as a departure of its own where it differs and as
nothing at all where it differs nowhere, or the design's own side of the disagreement.
Never the number: a page told to carry its design's length is hand-sizing one part to fit another, which the
root `AGENTS.md` forbids, and the number itself is one the spacing and size lists of
`packages/uno-preset/README.md` need not hold. A departure that can be closed no other way is one to
report, not one to pin.

## No field says the answer is whole

Both tools list the widths whose readings reached them in `measured`. As `sampling` explains, get and
check select the same widths for the same page layout, viewport and design frame widths. They ask for
all the frame widths first. In each remaining established interval they use the live width if it
falls there, otherwise the midpoint. A check compares only the band of the frame that owns the region.

`transportCut` lists readings that did not fit in the page reply, with their width, the live width in
`instead` when known, and the reason. `unserved` gives other reasons a width or interval could not be
served, including a timeout. Both tools also list measured widths that no frame governs in `unserved`,
so a width can occur in both `measured` and `unserved`. Compare the widths themselves before comparing
counts, especially if a call ran out of time or the reply hit its size limit.

`external_design_get` carries `unanswered` for a frame whose page pairing did not answer, with its
band and the reason. A band with no reading to pair against or a pairing that timed out can appear
here. When a page pairing times out, `pending` includes a `fom` reference for every design node in
that frame. Any pairing shown for it comes from an earlier call. Outstanding measurements appear
in `pending` as `dom` references with keys like `width:1280`.
Transport cuts belong in `transportCut` alone. A frame that answered stays out of `unanswered`
even if a source was only partly read. See `pending` for outstanding nodes and `unreached` for the
affected sources. `external_design_check` reports the pairing it used in `pairing`.

None of them says how much the design source carried. Measured: an `external_design_get` against a
design the page does not implement answered every width in `measured`, nothing in `unanswered` and
every node of the design in `unpaired`. A region is yours to judge from `departures`, `unpaired`,
`unexplained` and `unread` together, which is why no field here is a verdict.

## `unexplained`

The pixel pass's own finding: a region that differs with nothing in the vocabulary to account for it.
It carries no verdict and names no hint, so it never closes or blocks a region on its own.

Of the five cases, read `says: 'honoured'` first. Here every statement the vocabulary makes about
that node was honoured and the pixels differ anyway. That combination is not a departure and scores
nothing worse — it says the channels are blind at that node, not that the page is wrong there.
Measured: a pill row 750px wide against the design's 674px, with the type channel answering
`honoured` because the page's font stack names the face it never drew. `contradicts` names those
honoured statements, in the same `cause` shape `readings` groups by, so the claim the pixels
contradict is in the entry and the places it was read at are one lookup away in `readings`. When `says` is
`unscored`, `contradicts` still lists any statements that were honoured. It is empty for `unstated`,
`unnamed` and `moved`. A node with no region over it says nothing at all.

## `unread[].instead` — the call you can make

Use your Figma MCP on the first read when available. The agent owns the connection. The plugin can
declare the server for the agent but cannot invoke it. If a read returns `unread[].instead`, use
these fields to supply the missing answers.

| field   | what it says                                                                            |
| ------- | --------------------------------------------------------------------------------------- |
| `mcp`   | the MCP server to call, by the name it is registered under.                             |
| `calls` | the tools to call on it, all of them — a part of the set is not enough.                 |
| `file`  | the Figma file key to pass.                                                             |
| `node`  | the node id to pass.                                                                    |
| `pass`  | the field to hand the answers back in.                                                  |
| `tools` | every call that takes that field, so the instruction names a call and not only a field. |

Every design source that reads a Figma nodes document and cannot name the variables carries one — the REST
key refused the scope, a nodes document pasted in holds no variables table, a design document on disk holds
none either, the editor in a browser names what the file defines and not what a library it subscribes to
does. The fact and the reason are the same in each, so the answer is too. It is **not** carried where no call
of the caller's would help: a design read from a Figma MCP already has the defs table, and its tokens entry
says that table names no collection, scope or owning node, which no further call changes.

`tools` lists the calls that take `document`. Pass the same answers to `design_get` to pair the page,
`design_check` to check it and `design_query` with `from: 'stated'` to read what the design states.
The plugin keeps no copy of those answers under the design reference, so a
later call without them reads the design source again and says so in `served`. That is deliberate — an answer
handed in carries no Figma version, so a stored copy could never be told that the file had moved on.

**When both a payload and a stored design exist for the same frame, the payload wins**, and `served` says which
was read: `designSource: 'the Figma MCP the agent holds'` with `read: 'fresh'` for the answers, against the
design source's own name with `read: 'stored'` or `'unchecked'` for the store. The payload wins because a
caller that hands answers to a call meant them to be read, and because preferring the store would reinstate
the very gap these answers close. A call that hands nothing in is unchanged: it reads the design source
exactly as it did before any of this existed, so `document` is never required of a caller that has no payload.

The store does **not** supplement a handed-in read, on purpose. It holds REST documents, and the facts it can
supply — `text`, `fills`, `autoLayout` — would then arrive from one source while the structure arrived from
another, at two ages, with the alpha of one fill possibly older than the node it paints. If a payload is thin,
`unread` names the call that would thicken it rather than a stored row filling it in quietly.

**A REST 403 for `file_variables:read` is a Figma access limitation.** The `tokens` entry with
`how: 'uncarried'` counts variables and binding nodes that this read could not name. Do not file
those counts as an instrument defect. To close the gap, call `get_metadata`, `get_design_context`
and `get_variable_defs` on your Figma MCP for `instead.file` and `instead.node`. Repeat the read
with the three answers in `document`, check `served` and assess the new `unread`. If the denial
appears on `external_design_check`, repeat the check with the same `document` you gave
`external_design_get`. To inspect the bindings, pass it to `external_design_query` with `from: 'stated'`.

**Why all three calls and not just `get_variable_defs`.** The REST API states a binding on a node as a
variable **id** (`boundVariables: {fills: {id: 'VariableID:…'}}`) and resolves it through a table keyed by
that id. `get_variable_defs` answers names and values and **no ids at all**, so there is no key to join it
onto a REST read — handing back the defs alone names nothing. The join lives in `get_design_context`, which
writes the variable into the class as `var(--name,fallback)` on the node that binds it. So the payload is
read as a design source of its own, not as a patch on the REST read.

## Handing the answers back as `document`

For `design_get`, `design_check` and `design_query` with `from: 'stated'`, pass **what the MCP
answered, as you received it** in `document`. Pass one answer or several in an array.
The reader sorts them by shape — a tree to the structure reader, a table of names to the defs reader, anything
else to the code reader — and reads them into the same `FomNode` shape every other design source is read
into. Nothing bypasses the model, and `served.designSource` answers `the Figma MCP the agent holds`.

```ts
const metadata = /* the get_metadata answer, verbatim */
const context = /* the get_design_context answer, verbatim */
const variables = /* the get_variable_defs answer, verbatim */
const got = await external_design_get({
  design: '<the figma url>',
  page: null,
  region: null,
  document: [metadata, context, variables],
})
```

- Hand each answer back **exactly as it came**, as a string. Do not reformat it, and do not strip anything.
  The server appends instruction prose after the payload (`</symbol>IMPORTANT: After you call this tool…`,
  `}SUPER CRITICAL: The generated React+Tailwind code…`), and the reader expects it: it reads the module
  before the prose, and it reads the prose too, because the last clause of a code answer is where the text
  style the design names is written out (`These styles are contained in the design: Extra/4xl: Font(…)`).
- A single `get_metadata` answer is enough for a structure-only read. Add the answers named by
  `instead.calls` to that metadata when retrying.
- **One `get_metadata` answer per frame is not the whole design.** That call renders a component instance
  as a self-closing leaf and names none of its parts; asked with the instance's own id it answers them,
  and those parts are themselves instances. Call it again for every self-closing `<instance>` and
  `<symbol>`, round after round until none is left, and hand every answer back in `document` together
  with the frame's. Each answer is grafted under the node it states, wherever it sits in the array, and an
  answer whose node another answer already holds is no design of its own. A node Figma drew hidden is
  dropped as it always was, so an instance whose parts are all hidden expands to nothing and is correct.
  What is still self-closing after the grafting is reported as one `unread` entry with `children` in
  `facts`, `how: 'unspoken'` and every such id in `nodes`; it carries no `instead`, because one `instead`
  names one node and this names as many as the frame holds. The call to make is `get_metadata`, once per
  id in `nodes`, and the answers go back in `document` beside the ones already there.
- **`get_metadata` is not optional.** A design states where every node is laid out and only that call carries
  it, so answers handed back without it are refused by naming the call that would complete them. A payload
  of a code answer alone cannot make a design, however complete that answer is.
- Leaving out `get_design_context` or `get_variable_defs` is answered with its own `unread` entry and its own
  `instead`, so a partial payload degrades the way an unread REST call does rather than as a silent gap.
- The answers may be about a **child** of the node the design names — which is what happens when `instead`
  names a frame and you fetch a node inside it. That node is read, and `unreached` says which node the design
  is evidence about, so the region you get back is never silently a different one than you think.
- An object is read as a Figma REST nodes document, as before. To be explicit instead, pass
  `{figma: 'mcp', file, node, metadata, context, variables}`; every field but `figma` is optional. Its `file`
  and `node` say which design the answers are about, never which design a call asked for: a call naming
  several frames reads each one from the answers that state it, and the tag answers only for a frame those
  answers state nothing about, which `unreached` then names.
- **One payload states its nodes by id and no answer of it carries a file key.** A call naming frames from
  two Figma documents hands their answers back in one `document`, and a node id the two documents both use
  is read from whichever answer states it first. Two documents do use one id: ids are numbered per document,
  so `1:8` is an ordinary id in any of them. Pass the frames of one document per call where the ids could
  collide, and read `accounted` against the keys you expect.
- The answers carry no picture. `external_design_check` reads the design from `document` and requests
  the picture separately. `from: 'stated'` and `from: 'drawn'` are the queries that read a design, so they
  are the two that accept a document and a `recall`; every other source reads a stored table or the open page
  and refuses both. A drawn row reads its design through the door the caller names and obtains its asset
  through the design source its own obtains column names, which for a Figma design is the REST image export
  whichever door the design came through.

## The run holds the document it was given

A document is 10 000 to 20 000 characters of answers, and every call that reads a design needs all of them
inside its own Code Mode program, because the sandbox keeps nothing between programs. So the run holds what
it was given:

- A call that passes `document` is answered from it, and the run then holds it for **every design frame that
  call named**, one document per frame, replacing what it held for those frames before.
- A later call of the same run over one of those frames passes `recall: true` and **no** `document` — the
  field is optional on all three calls, and leaving it out says this caller hands in nothing, which is what
  `document: null` says too — and
  reads what the run holds for that frame, verbatim — the same design, the same rows, the same
  `served[].designSource`, as if the answers had been typed into that program again. `external_design_get`,
  `external_design_check` and `external_design_query` with `from: 'stated'` or `from: 'drawn'` all take it,
  which is every call that reads a design: one rule says which door answers, whichever of them asks.
- `recall` is held by the engine that serves the run, in memory, for as long as it runs. It is not written to
  the store, because a handed-in payload states no file version, so a stored one could answer for a design
  that has moved with nothing to say it had. A restarted engine holds nothing and the answers are passed
  again.
- A call that passes neither reads the configured design source exactly as it did before any of this existed,
  so `document: null` still means _that_ source and never _the one I gave you before_. `document` says what
  this caller supplies and `recall` says which door answers when it supplies nothing: that is why asking for
  the held document needs no value of `document` at all, and why `document: null` beside `recall: true` is
  read as the held one rather than as a contradiction.
- `recall: true` on a call no frame of which the run holds a document for is **refused**, naming the frames
  and the call to make, rather than answered from another source. Where a call reads several frames and the
  run holds a document for some of them, each frame is read from the document held for it and the rest from
  the configured source; `served` names, per frame, which source answered it.
- `document` and `recall` together is the document: it is read, and it becomes what the run holds.

```ts
const got = await external_design_get({
  design: '<the figma url>',
  page: null,
  region: null,
  document: [metadata, context, variables],
})
const checked = await external_design_check({
  page: null,
  region: {model: 'fom', key: '<the design node>'},
  recall: true,
  limit: null,
})
return {get: got.served, check: checked.served}
```

- Reading what the design states, with the answers handed to that call:

```ts
const states = await external_design_query({
  from: 'stated',
  design: '<the figma url>',
  document: [metadata, context, variables],
  limit: 10,
})
return states.results.flatMap((row) => row.fills.map((fill) => fill.variable))
```

`fills[].variable` is the variable **the design** binds, by the name the file defines. `fills[].named` is a
different question — whether the **project's** own token vocabulary expresses that colour — so it can still
read `unnamed` against a project that declares no matching token, and that is a fact about the project and
not about the design.

## `unsent`

`unsent` is what the answer left out and how to reach it, one row per list it carries a page of:
`field` names that list in the answer's own spelling, `held` how many entries the answer holds, `left`
how many of its entries the answer does not carry, and `reach` which route reaches the rest, stated as
the route rather than as a sentence per row because one route answers many lists. A row of this answer
reaches by `limit`, which is this call again with a higher one: no `external_design_query` source
answers hints, places or the accounting an `accounted` row states, so there is no second route to name
and a row that claimed one would be naming a query that answers something else. `unreachable` is the
one other answer, and it means what it does in `external_design_check`: a list longer than the highest
`limit` this call takes is one no `limit` carries whole, and the row says that rather than promising a
route that runs out at the cap. A list nothing was cut from carries no row, so an empty `unsent` says
the answer carries every list of it whole.

The cap belongs to whatever serves the answer rather than to this tool, so a reader after one list in
full raises `limit` until `unsent` names it no longer. `limit` governs every list at once, so a reader
after a long one raises it on a call narrowed by `region` rather than on the whole frame. The lists it
cuts are `unexpressible`, `intervals`, the `hints`, `unexpressible` and `unevaluable` of each interval
it holds, `places`, `accounted`, `declared` and `unpaired`. `intervals.hints`,
`intervals.unexpressible` and `intervals.unevaluable` count over the intervals the answer holds, not
over the ones it cut, whose entries are counted by the `intervals` row above them.

The first read of a route is the one exception to the default. `accounted` and `unpaired` are the
inventory of what the page owes, no source of `external_design_query` answers either of them, and a
caller reading a route for the first time holds nothing that says how many rows the inventory has — the
total is in the answer it has not had yet. So that read carries both of them up to the highest `limit`
this call takes, and `unsent` names them only where the design owes more rows than that, with
`unreachable` as it would for any list no `limit` carries whole. Every later read of that route answers
four entries long again, because the caller holds the inventory from the first and the total in its own
first row. A `limit` the call states governs those two as it governs every other list, so stating one on
a first read cuts the inventory to it.

The fields `measured`, `sampling`, `transportCut`, `unserved`, `unanswered`, `pending`,
`unreached`, `unread`, `served` and `regions` come back whole at every `limit`, because they are what a
reader judges the answer's wholeness by and a page of them would make the answer lie about how much of
the work it did. `accounted` is cut from the bottom: its first row is the region's own, carrying in
`units` the total of the accounting units at and under it, so the total is in the answer at every
`limit` and a cut inventory never reads as a smaller design. The verdict in `regions` is read off
everything the pairing read rather than off the page of it that came back, so narrowing the answer
never moves it. Nothing is left out without a row of its own.

## A refusal is not a hole in the score

`unpaired` counts the design nodes the pairing refused to seat, and a reader counting seats reads a refusal as
a loss. `quality` does not. It is GOSPA over the same standings, so an unseated node costs half a cut-off and a
node seated on evidence at the floor costs a whole one — half for the node still missed and half for the element
wrongly taken. A pairing that refuses everything scores 0.5 and one that seats everything on floor-grade evidence
scores 0, so a change that fills `unpaired` by seating what it cannot tell apart moves the count up and the score
down, and that disagreement between the two is the thing worth reading. `references/check-answer.md` states the
field in full, including what it does not claim: it measures the pairing's evidence about itself and never its
truth, and `nodes` there is the design nodes the pairing stood on, so a node it never considered is absent from
both the seats and the refusals and can still appear in `accounted` if it is or holds a unit.

## A seat more than one design claims

A real page is composed of several Figma documents: a navbar from one, a hero from another, and a
landing-page document that states the navbar too. Both of those documents genuinely describe that navbar,
so a row of this answer is keyed by a design and an element together and the same element may legitimately
appear under several designs. That is why `accounted`, `unpaired`, `unread` and `declared` each name their
`frame` and cover every design the call read, rather than nesting under one of them or reporting the first.

`overclaimed` is the one list about the designs rather than about the page. One row per page element or
source opening that more than one design of this call seats a node on **at a width both of them govern**,
naming the element in `at` and every claimant in `by`: its `frame`, the design node it seated there, and the
`confidence` that pair was made at.
Measured on `/features` with the Features and Team designs passed in one call, both drawn at 1440 and so both
governing that width, two source openings are claimed by both designs — `src/routes/features.tsx:36:7` and
`src/components/ui/badge.tsx:35:5` — and before this field existed nothing in either answer could tell a
reader it had happened.

The width is what tells a contest from a responsive pair. `SKILL.md` asks a caller to pass every frame of a
section in one array, and those frames are one design drawn once per device: each governs the band from its
own width up to the next frame's, so two of them govern no width in common, both seat on the same page, and
neither claims anything the other does. That is one design read at two widths and not two designs claiming
one element, so it is not in this list. Measured on `/blog` with the Blog section's `Device=Desktop` (1440)
and `Device=Mobile` (375) frames passed in one call, as the skill asks: 38 elements are seated by both, and
this list is empty, because at no width do both of them govern the page. Two designs drawn at one width, or
at widths whose bands meet, are in it.

It is not the `refusedWhy` value `contested`, which is one design node losing a candidate to another node
of the same design inside one solve. This is several designs, each with a pairing of its own, landing on
one element of one page at one width.

The row names the double claim and resolves nothing. Two designs claiming one element is not in itself a fault:
it is what a composed page looks like from the side of the documents. What would be a fault is an answer
that picked one of them silently, which is what every field other than this one would have done. A check of
one region still answers about one frame, so nothing here changes a verdict.

An empty list says no element the designs of this call were paired against is claimed twice at one width. It
is not a statement about designs the call did not name: `overclaimed` reads the stored pairing of each design
the call read, so a sibling design of the same route that this call did not pass is not in it.

## Field index for external_design_get

Start with **Get**. Square brackets list possible words for a field.
Parentheses point to the fields of a nested object or one list entry.
See the [check field index](check-answer.md#field-index-for-external_design_check) for shared records.
The index includes optional fields and alternatives. Read the state before using a field.

- **Get** — `design` (Frame), `regions` (Region), `accounted` (Account), `declared` (Claim), `unpaired` (Refusal), `overclaimed` (Overclaimed), `unexpressible` (Declined), `intervals` (Interval), `places` (Target), `measured`, `sampling`, `transportCut` (Gap), `unserved` (Gap), `unanswered` (Unanswered), `pending` (Ref), `unreached` (Failure), `unread` (Missing), `served` (Document), `unsent` (Remainder)
- **Region** — `region` (Ref), `verdict` [broken | disputed | unsettled | not-yet | done]
- **Account** — `frame` (Frame), `key`, `parent`, `name`, `role` [text | graphic | surface | group], `units`, `state`, `identity` [paired | unmatched | unchecked], `at`, `covers` (Coverage)
- **Coverage** — `units`, `interval` (Run), `width`
- **Refusal** — **Ref**, `frame` (Frame)
- **Overclaimed** — `at` (Ref), `by` (Claimant), `reason`
- **Claimant** — `frame` (Frame), `design`, `confidence`
- **Claim** — `says`, `frame` (Frame), `design`, `node`, `confidence`, `margin`, `paired`, `elsewhere`, `reason`, `site`, `place`, `failed`, `why`
- **Unanswered** — `design` (Frame), `governs` (Band), `reason`
- **Remainder** — `field` [unexpressible | intervals | intervals.hints | intervals.unexpressible | intervals.unevaluable | places | accounted | declared | unpaired | overclaimed], `held`, `left`, `reach`
