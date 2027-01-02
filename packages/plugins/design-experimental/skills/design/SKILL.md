---
name: Design
description: Build a page from a Figma design, or check one against the design it was built from, with external_design_get, external_design_check, external_design_query and external_design_components. Load it before your first external_design_get call. It gives the first call and its arguments, how to act on a region that pairs to nothing, and when a region is done.
metadata:
  conciv/autoinvoke: true
---

# Working from a design

These tools pair a Figma region to a page by matching. Nothing is anchored by construction, so an
empty answer on a page you have not built means nothing paired — never that the design states nothing.

## No page to call in

Every `external_design_*` call runs in a conciv tab, so with none, `list_tabs` is the first call: an
`unauthorized` row carries an `authorize` string naming the command that fixes it, and that row is the
instruction.

- A tab whose `root` is your worktree is yours to call in, whoever opened it: it serves your files and your
  HMR. Read `root` and `branch` before you start anything of your own.
- No server on your worktree, or no page on it: `docs/agents/dev-server.md` has the server, the build that
  blocks it, the headless script that holds a page and how to kill a port. A port another session started
  is not yours.
- Mint the login from the host's own directory: `node node_modules/@conciv/cli/dist/bin.js auth link
  http://localhost:<port>/ --json`. From the repo root it answers `no conciv engine state found here or in
  any parent directory`, and a fresh worktree links no `conciv` bin, so `pnpm exec conciv` answers
  `Command "conciv" not found`.
- The link is the page URL with `#conciv_otp=<code>`, so opening it is the login, and it expires in about
  five minutes: mint one per attempt.
- The page is listed only while the browser holding it lives, so the script that opened it waits instead of
  exiting, and is deleted when you are done.

## Read the design with your Figma MCP first

When you have Figma MCP, call `get_metadata`, `get_design_context` and `get_variable_defs` for each
frame **before the first design read**. The plugin cannot call your MCP for you.
Pass all three answers verbatim, including prose, as `document` on the first `external_design_get`,
`external_design_check` or `external_design_query` with `from: 'stated'` or `from: 'drawn'` of each frame.
The pairing does not store the answers and **the run holds them**: every later call of the run over that
frame passes `recall: true` in place of the document and reads the same answers back, unchanged, so a build
of several rounds sends them once per frame rather than once per call. A call that asks for the held one
hands in no `document` at all; `document: null`, or leaving it out on a call that does not ask for the held
one, is how you say you have no answers to supply, and reads the configured source. Read
`references/absences.md` for what `recall` holds and when it is refused. A drawn row reads its design
through that same door and still obtains its asset through the design source its own obtains column names,
whichever door the design itself came through.

**Then expand every instance.** `get_metadata` renders a component instance as a self-closing leaf
(`<instance id="2682:18474" name="Buttons" … />`) and names none of its parts, and the same call asked
with that instance's own id answers them. Call `get_metadata` again for every self-closing `<instance>`
and `<symbol>` in the answer, and again for every self-closing one in those answers, until none is left:
the parts are themselves instances. Hand every answer back in `document` beside the frame's own — the
reader grafts each one under the node it states, so order does not matter and nothing is handed in
twice. A frame read without this states a button, an icon or a repeated card as one childless node, and
the page element that draws it then competes against a `<path>` inside it. `unread` names what is still
self-closing: an entry with `children` in `facts` lists those ids in `nodes`.

Every design tool is a Code Mode capability, so you call it as an `external_design_*` function inside a
Code Mode program and never as a tool of its own. There is no `design_get` to call.

Put the MCP answers directly in the program as JSON string literals and pass them whole as shown
below. Direct arguments are not clipped at any size: answers of 3 504 to 16 442 characters pass
intact, and so does a 6 MB one.

**`external_page_eval` is not on this path.** It reads the page, not the design, and its own result
is a preview that clips strings and arrays — so a document fetched back through it arrives
truncated. A run once staged its answers in a file and rejoined them from 200-character pieces to
beat that clipping; the clipping was never in its way. If you find yourself splitting a document
into pieces, you have taken a wrong turn: pass it as an argument instead.

```ts
const got = await external_design_get({
  design: '<the figma url>',
  page: null,
  region: null,
  document: [metadata, context, variables],
})
return {served: got.served, accounted: got.accounted.length, unpaired: got.unpaired.length, unread: got.unread}
```

- A REST 403 for `file_variables:read` means Figma withheld the variable names from that read.
  Do not file the denial or the resulting unnamed bindings as an instrument defect.
- Follow `unread[].instead` for the specified file and node. Add the requested answers to any you
  already supplied and repeat the read. Verify `served.designSource` is `the Figma MCP the agent holds`
  and inspect the new `unread`. If your MCP is unavailable, report the access limitation.
  See `references/absences.md` for partial answers and the fields of `instead`.
- `design` takes one URL or an array of them; its `node-id` is the region. Every call defaults its
  page to the tab you called from, so `page: null` is the ordinary case and you name a page only to
  reach one you are not in. `external_design_get` also defaults the region to the node the URL names;
  `external_design_check` does not, and wants an explicit `region`.
- A call over several designs answers about all of them, and every row of a pooled list says which one
  it belongs to: `accounted[].frame`, `unpaired[].frame`, `unread[].frame` and `declared[].frame` each
  name the file and node of the design that owes the row, so an element two designs both state appears
  once under each of them rather than once with no column to tell them apart. `overclaimed` names those
  double claims directly, one row per page element or source opening several designs seat a node on at a
  width all of them govern, and it resolves none of them — a page composed of a navbar document and a
  landing-page document is described twice over on purpose. The responsive frames of one section govern
  no width in common, so a call that passes them in one array as the next point asks reads it empty.
  `served` is a list on the same terms, one entry per ref whatever the number of refs, so a second design
  answered through a different door says so in its own entry.
- Pass every responsive frame in one array. A section is drawn once per device, the frames side by side
  on the same Figma page: a URL names one of them and `get_metadata` on their parent lists the rest by
  name. A frame is evidence only at the width it was drawn at, so one frame short is a band of widths
  whose every interval answers `unevaluable` — that absence is the frame you did not pass and not a
  limit of the tool.
- What the frames state together is behaviour: what fills, what hugs, what the gap is, which way the
  children stack — at a narrow size and at a wide one. The page runs continuously between them and past
  both ends, so a dimension read off a frame is a bug on the page even where it matches the screenshot,
  and the width a frame was drawn at is never a number to write down.
- Read the answer in this order: `unreached` and `unread` (did the design arrive at all), `accounted`
  (what the page owes), `unpaired` (what paired to nothing), `places` (where in your source).
- `intervals[].hints` is the candidate list at one width and never a fault count. It holds one entry
  per property of a paired design node that there is something to say about: a property whose value
  the page reads differently, or whose value has a name neither side has taken, read off the design
  against the page's computed style at the width of each interval and unioned over the intervals, so
  a property whose entry differs from width to width is held once per width. A property the two
  agree on, under a name they both use, writes no entry, so a paired node every read property of
  which agrees states nothing at all, and a region whose pairs are all such nodes answers the spacing
  proposal below where one is owed and an empty list where it is not — an empty `hints` on a
  region with pairs is the page answering the design, not the reader failing to run, and `unpaired`
  beside it is where to look for what was never read at all. Three kinds are written with no
  comparison to the page at all: a `flow` for every paired auto-layout node, a `media` for every
  paired image node, and one `escape` proposing `--space` per region whose spacings fit a base
  when the project has no spacing step, even if no pad or gap counts from it at this width.
  With a project step, a gap or pad that counts whole steps names it in `token` and `as`.
  A `fitted` amount counts the design's fitted base and writes the same length in the project's
  step, which can take a fractional multiplier. Only a project without a step needs the proposed
  `--space` declaration. A region the pairing paired nothing under answers `setup` entries
  naming what to do about that instead, and nothing else. Only
  `external_design_check` weighs a hint: its `departures` are the hints its deltas answered
  `violated`, and a hint whose pair is not confidently matched, or whose reading distinguishes
  nothing, comes back `advisory` and is no departure. A seat the answer does not stand behind is one
  of those pairs, and it is named: `outscored` lists every design node seated on an element that
  another candidate agrees with the design's box more than a fifth better, where the seated element
  led on neither the words it draws nor the name it carries, so the seat was won against the box. Read
  that list before any departure. A reading at such a seat says `stands: "outscored"`, is held to
  `advisory`, and describes the element the pairing chose and not the one the design states — so never
  change a node on the strength of it. Fix the seat first, which is usually a design instance you have
  not expanded or a level the page does not have, and read the region again. A `growth` says in
  `discriminates` whether it tells the two sides apart at all: a design that fixes a length the
  page's own rule arrives at — the two lengths measured against each other at the width that design
  was drawn at — states the same pixels, so it reads `discriminates: false`, is answered `advisory`,
  and is no departure, whatever either side wrote to get there: the page keeps its rule and is never
  asked to transcribe a length its rule already answers. A design that states a rule where the page
  writes a number — a `hug` the page answers with a fixed size — discriminates and stays a
  departure. A `reach` says it in the
  same field and reads it in its own terms: where the padding the page leaves around what it holds is the
  padding the design's own length comes to, both sides arrive at that length from what they hold and the same
  padding, so it reads `discriminates: false`, is answered `advisory`, and is no departure — what differs
  between the two is the length of what each holds, and the reading at that child is where it is answered. A
  page that leaves another padding around what it holds arrives at the length another way, which
  discriminates and stays a departure, closable at that padding. So one region answering 43 `intervals[].hints`
  and 7 `departures` at the same moment is the ordinary case — 43 things worth checking, 7 the check
  stood behind — and the number to count a page's faults in is `departures`.
- Every list comes back four entries long, and `unsent` says which lists were cut and by how much.
  Raise `limit` for more of one, narrowed by `region` so the raise lands on the list you want.
  The first read of a route is the exception: `accounted` and `unpaired` come back whole there, up to the
  highest `limit` this call takes, because that inventory is the work list and nothing you hold before the
  answer tells you how long it is. A `limit` you state governs those two as it governs the rest, so state
  one on a first read only when you want the inventory cut to it.

## Carry the id into the code you write

Every `accounted` row names its design node in `key`, which is the same key you pass back as `region`. When
you build that node, write the key into the element you build for it, as `data-conciv-fom="<the key>"` on
that element's own opening. The stamp pass keeps an attribute you wrote and never overwrites it, the page
read mints it as a claim, and the next pairing reads it, so the correspondence is recorded where it was
known rather than inferred from geometry afterwards. The claim is addressed by that opening's own stamp key,
so it survives every edit above it in the file, and it is in the diff a person reviews because it is the
code.

A list is one opening and many rows, so the id belongs to the row and not to the opening. Give the row a
`key` of its own that is a plain read of the row's own data rather than its position, and the page keys that
element by that value, so the row keeps its identity through a reorder, an insertion above it and a row being
deleted. Then carry the design node the same way, in the data the row comes from:

```tsx
const ROWS = [{question: 'How is pricing structured?', node: '2682:15388'}]

const Faqs = () =>
  ROWS.map((one) => (
    <li key={one.question} data-conciv-fom={one.node}>
      {one.question}
    </li>
  ))
```

One claim per row is read back off the page and each row seats its own design node, so a map keeps the
per-row addressability six hand-written openings would have had. A row is a subtree rather than one element,
and the key on its root names every opening inside it too: an opening with no `key` of its own takes the row
of the nearest opening above it that has one, on the page and in the code the pass writes, so the label and
the input inside a keyed row each carry their own row's id, read back by that same key.

Two cases it still refuses. A row whose `key` it cannot read back — a call, or anything else it would have to
run to learn the value — is `place-shared`. A row it could tell from its siblings only by the order it
appears in is `rows-by-order`, which is what a row rendered by a component comes to: the key is written at
the call site, as a prop, and a component that does not pass on the props it is given renders its own
opening for every row, so the page keys all of them alike and numbers them. Give a row a root the page keys
— an opening of your own with a key that is a plain read of the row's data — and every opening under it is
addressable with it. Where a component renders the row, spread the props it is given onto the element it
renders: the key written at the call site reaches the DOM on that root, and the root and every opening under
it carry their own row's id, read back out of the props the call site forwarded.

A claim is never authoritative. It enters the score at no weight, which guarantees the pair is kept as a
candidate and scored on its merits however far the element has moved, and the solve stays free to disagree:
a wrong id costs one pair and pins nothing under it. What it buys is a record. `declared` says what became
of each claim — `corroborated` where the pairing agreed, with the confidence and margin it agreed at, and
`contradicted` where the pairing named another element, naming both — and a seat the page declared says
`declared` where an inferred one says `vote`. So write the id of the node you built, and write none you are
guessing at.

## Which am I doing

`external_design_get` reads a design and makes the pairing. `external_design_check` reads that pairing
back and compares pixels: it takes no `design`, and it finds the design through the last
`external_design_get` for that route. So call `external_design_get` on the design you mean, then
`external_design_check`, in that order. Only `external_design_check` can answer `broken` or `disputed`.

`external_design_check` makes no _first_ pairing — a route and design the store holds none for comes back
`pairing.read: 'unpaired'`, which is why `external_design_get` is still the call that comes first. It does
re-make one it already holds: a pairing it finds stale, because the page or the design has moved since that
pairing was settled, it pairs again itself rather than refusing, and answers `pairing.read: 'repaired'` with
the `revision` it made, the `from` it replaced and what had `moved`. So you edit the page and check again,
without a second `external_design_get` between them. What that costs and what it resets:

- A repair measures the page and pairs it again, so that call costs what an `external_design_get` of the
  region costs. An unchanged page reads its pairing back as before and costs nothing extra.
- Everything the answer says rests on the revision it names. A departure you are holding from an earlier
  revision is a departure of a pairing no call reads any more — re-read it from the answer in hand.
- Pass `pin: true` to refuse instead: it answers `unpaired`, says it was pinned, and leaves the stored
  pairing standing. Pass it when the question is whether your edit closed a departure _at a revision you
  name_, and a fresh pairing would answer a different question than the one you asked.
- A pairing is read back when the page's tree and the paint of its paired nodes are the ones it was
  settled against, and neither of those is where the page lays things out. So a style-only edit that
  moves a node — a padding, a gap, a width, anything that changes geometry and nothing else — leaves the
  stored pairing standing, and a check answers through it at the revision from before your edit.
  `external_design_get({repair: true})` pairs the region again whatever the stored pairing says; call it
  after an edit that moved where things sit rather than what they are, then check the revision it wrote.
- Those are its own paired nodes, so a pairing that paired **nothing** has none of them, and the page it
  was settled against is the only thing left to compare: a pairing made before you built the region is
  stale as soon as the page renders nodes that run never saw, and the first check after you build it
  answers `repaired` with `moved: 'unseen'`. A pairing that did pair something and a page that merely grew
  a node beside it is not stale — a page can gain a footer without making the pairing of its header
  wrong — so that case is the `repair: true` call above and not a check.

**Never delete rows from the store to force a fresh pairing.** `repair: true` is the one way to make a
pairing again, and `reread: true` is the one way to drop the design the store held. One store file under
`plugin-storage` serves every checkout on the machine, so a wipe by hand scoped to your own project still
removes rows every other lane is reading, and the sqlite3 CLI enforces none of the references the schema
states: it will drop a run that findings, assets and readings still name and leave them naming nothing.
That is how the 266 orphaned rows at revisions 180-194 and 205-213 were made
(`docs/design-a-run-row-is-not-removed-after-commit-2026-12-30.md`). The connection the plugin opens does
enforce them and refuses the same delete.

`region` is required on `external_design_check` — it never defaults to the node the design names, the
way `external_design_get` does. `page` defaults to the calling tab as the others do, so pass it only
when you mean a page other than the one you are in:

```ts
const checked = await external_design_check({
  page: null,
  region: {model: 'fom', key: '<the design node>'},
  recall: true,
  limit: null,
})
return {served: checked.served, verdict: checked.verdict, departures: checked.departures.length, unsent: checked.unsent}
```

Verify `checked.served.designSource` is `the Figma MCP the agent holds` when you pass MCP answers, which
is what `recall: true` answers too, because it reads the answers the run holds and not another source.
Omitting both `document` and `recall`, or passing `null`, reads the configured source again, even after a
get with a document.

The answer is a page of itself: every list of it carries at most `limit` entries, `readings` carrying whole
causes in the queue order, and `unsent` names each list that was cut with the route that reaches the rest.
Raise `limit` to carry more of one answer, or follow `reach` — `behind` holds the `external_design_query`
calls for the lists the check writes rows of, which page under any cap where this answer cannot.

To check a page you are not in, name it: `page: {tab: '<tab id>', route: '/about-us'}`, with the id
from `external_browser_tabs_list({})`. The route you name is the route that tab is rendering, and no
call navigates it for you: name a route the tab is not on and the call is refused rather than filing a
reading of the page that is open under a route it never rendered. Navigate the tab first, or read the
route it is on from `external_browser_tabs_list({})` and name that.

## A region that pairs to nothing

The normal state of a page you have not built yet. Do not read this plugin's source: it adds no fact
the answer does not already carry. Build it and check: the pairing made here seated nothing, so the
first `external_design_check` after you build the region answers `pairing.read: 'repaired'` with
`moved: 'unseen'` and the pairing it made, rather than reading the empty one back.

1. `accounted` is the inventory of what the page owes. It is read off the design alone, so it answers
   on an empty page. One row per design node that is an accounting unit or holds one, naming the
   `frame` of the design that owes it, the `key`
   to pass back as `region`, the `parent`, the layer `name`, the `role` (`text`, `graphic`, `surface`
   or `group`), `units` — those at or under it, so the root row carries the total — and `state`.
2. Build the `unmatched` rows: of the four states (`on-page`, `covered`, `unmatched`, `unchecked`) that
   is the only one that is work. Measured, a row reads
   `{key: '2594:13070', name: 'Line 15', role: 'graphic', units: 1, state: 'unmatched'}` — a hairline
   rule, which is why nothing on the page matched it. On a page with nothing built every row reads
   `unmatched` and `unpaired` names the same keys, so the inventory is the whole work list there. It
   says what the page owes and not what each node is drawn with: `external_design_query` with
   `from: 'stated'`, and the same `document`, answers the lengths, colours, faces and layout rules to
   build each of those keys from, as `references/querying.md` sets out.
3. `external_design_components({limit: 30})` before writing any component, `external_design_components({show: '<Name>'})`
   for one in full. `obtain` says where a genuinely missing component belongs. The `kit` tier lists
   before the `app` tier, so a small `limit` hides the project's own components.

If `accounted` is empty, read `served` before believing the page owes nothing: a design answered from
an old stored read, or from one `served[].read: 'unchecked'` says nothing verified, can carry no rows at all — measured, `designSource: 'unknown'` at 58 hours old, zero
rows beside 60 in `unpaired`. `served` is one entry per design ref, so read the entry whose `frame` is
the `frame` of the rows you are missing rather than the first one — over several designs the other
entries describe other reads. Fall back to `unpaired`, whose keys `accounted` otherwise matches exactly,
and to `references/querying.md` for turning those bare refs into something you can build.

## When you are finished

Read `external_design_check`'s `verdict` over the whole region, even when `unsent` says a list was cut.

- `not-yet` means the check compared no width or had no pairs.
- `broken` means at least one entry in `departures` has `suspect: "page"` or `suspect: "undecided"`.
  Inspect the page first. A violated `escape` with `departure: null` counts as `undecided`.
  The check measured a difference and could not attribute it to either side. Check the
  observation in `readings` even when `read: null` indicates no token reference was recorded.
  If both `states` and `built` say `nothing-nameable`, read the departure’s `refused`. The check
  also lists this difference in `unexpressible` because neither side supplied an authored name.
- `disputed` means there is at least one departure and all have `suspect: "design"`.
  Take those disagreements to the design.
- `unsettled` means there are no departures and the pairing still has open questions. Look in
  `outscored` for seats the answer does not stand behind, `unpaired` for design nodes without a
  current match, `tentative` for provisional pairs and `lost` for previous pairs the stabiliser still
  tracks, even if a replacement exists.
- `done` means the check compared the region, found no departures and every standing was matched.

A `bleed` departure has `suspect: "design"`. Its `sides` names each side of its clipping frame the
design extends past, and `to` whether that frame is the root one. Check whether that overflow is
intentional before changing the page.

A `growth` or `reach` with `hint.discriminates: false` cannot be a departure. Pixel evidence alone
never changes the score. Read the observation and pixel evidence together in `readings`.
Check `unexplained` and the measured widths before deciding whether the work is complete.

`measured` lists the sampled widths returned to this call. As `sampling` explains, get and check
select the same widths for the same layout, viewport and design frame widths. A check compares
only the selected frame’s band. `transportCut` names readings the page reply could not fit. Raising
`limit` cannot recover them. `unserved` names other gaps, including measured widths no frame governs.
`unanswered` (get only) names frames whose page pairing never answered. A pairing can answer with
every node unpaired. Look in `pending` and `unreached` for partial work.

## How close the page is, and which field says it

One field of the check's answer says how far the page is from the design, and it is the one field to rank
two builds of one region by: `pixels.compared.differing`, read together with
`pixels.compared.text.differing`, which carries the differing glyph pixels the comparison leaves out of
itself, and `pixels.compared.artwork.differing`, which carries the differing pixels of the artwork
interiors it leaves out of itself for the same reason. `measures.closeness` names it in the answer, and `measures` states for `verdict`, `departures` and
`unpaired` — and `quality.measures` for the score — what each of those counts is and that it ranks nothing.

Read it under its own conditions, which are in `references/check-answer.md`:

- Two readings rank each other only where both cover the same region at the same scale and read the same
  design through the same design source and the same `document`. A source that reports different nodes
  pictures a different region.
- Where `pixels.compared.outside` says `left: 'out'` the two pictures are not of one size, the figure covers
  the corner they share alone, and it can fall while the page moves further from the design. A floor ranks
  two builds only where both readings left nothing outside.
- Where `pixels.compared` is null the pass compared nothing and there is no closeness figure to read;
  `pending` names the pass rather than a zero standing in for it.
- The figure leaves out the glyph pixels of every text node, and, of every box the page draws from an
  asset, the pixels sitting on a contour the design states — on both sides, because Figma hints type and
  rasterises paths its own way and the browser the operating system's. Every flat pixel of that artwork is
  still weighed, so a page that draws another picture, or the right one at another scale, differs where the
  channel never looks away and the figure cannot be closed by drawing the wrong artwork.
  `pixels.compared.text` and `pixels.compared.artwork` carry what each channel left out, partitioned between
  them, and `artwork.seen` says for each box what the page drew against what the design states, with
  `agrees.apartFromTheContours` the difference the channel refused to explain away.
- **It ranks edits of one page, not two builds of one design.** The artwork channel leaves pixels out only
  where the page states the design node's own box for the asset it draws there, so how much it leaves out is
  a fact about how a page marks its artwork rather than about how close it is: over two builds of one screen
  it removed 3,580 differing pixels from one and 105 from the other, with neither page edited, and it favours
  the build authored to the design's node boxes. Comparing two builds, read `pixels.compared.differing` with
  that deduction added back — plus `pixels.compared.artwork.differing` — on both of them, and say which
  figure you read.
- `pixels.compared.subpixel` is read beside the figure and is never taken out of it: `accounted` says how
  many of the pixels the figure itself counts — the weighed ones, so none of what the two channels above
  account for — stop differing once one of the two pictures is resampled half a pixel, which is two
  renderers putting one edge on different device rows. It is a part of `differing`, it ranks nothing on its
  own, and it cannot tell that artefact from a page that truly draws a rule half a pixel from where the
  design states it — which is why nothing is removed for it, and why an authored half-pixel error is
  caught, if at all, where the geometry is read.

It ranks and it names nothing to fix. What to edit is `departures`, `readings` and `unexplained`, in the
order `readings` comes back in. Do not rank two builds by `verdict`, which is one word both of them commonly
answer, by `departures` or `unpaired`, which are read off what the check stood behind and what the pairing
reached, or by `quality.score`, which is coverage and confidence: measured over four sections of one design
built two ways, each of those ordered the two builds the other way round from `pixels.compared.differing` at
least once.

## Red flags

- Repeating `external_design_get` without having touched the page. It pairs again when the page's own tree has
  changed and otherwise reads the stored pairing back, so calling it after you edit is right and
  calling it twice over on an unchanged page buys nothing: after an empty answer, build something.
  It samples the page again either way, so it is no cheaper the second time. Keep the answer
  rather than calling again to page through its fields: `intervals[].hints` and `accounted` are read at
  the moment of the call and stored nowhere, so no `from` of `external_design_query` answers either. That is
  why the first read of a route carries `accounted` and `unpaired` whole rather than four entries long: the
  inventory is there to be kept, not paged for. What a check
  concluded is stored and is re-readable without calling it again — `from: 'findings'` with that
  `revision` answers one row per `readings[].seen` entry, and `from: 'unexplained'` one row per region.
- Reading this plugin's source to learn what a field means. Every absence carries its reason in words.
- Treating zero `intervals[].hints` as a design that states nothing. Read `unpaired`.
- Reading the `intervals[].hints` count as a count of faults. It counts candidates, per paired node, per property,
  per width; `external_design_check`'s `departures` counts faults.
- `external_design_check` before any `external_design_get` has run for that route. It makes no first
  pairing of a route and design the store holds none for, so there is nothing for it to answer about and
  it says `pairing.read: 'unpaired'`. A route it does hold a pairing for needs no second
  `external_design_get` after an edit: the check repairs a pairing it finds stale itself and answers
  `repaired`.
- Reading `pairing.read: 'repaired'` as a fault. It is this call pairing the page as it now stands,
  which is what an edited page needs; what it costs and what it resets is above, and `pin: true` refuses it.
- Reading `quality.score` as a count, or as a verdict. It counts nothing: it is the GOSPA distance of the
  pairing read back as a score between 0 and 1, where seating every node on evidence beyond doubt is 1,
  refusing every node is 0.5 and seating every node on evidence at the floor is 0, because a wrong seat is
  charged twice and a refusal once. It says how well evidenced the pairing is and never how true, nothing is
  gated on it, and against a page that implements none of the design it says how much of the design the page
  carried and how much the pairing invented, never whether this is the right page.
- Measuring a page repair by how far `quality.score` moved. It reads the evidence the pairing carries for
  its seats and not what those seats draw, so closing a fill, a font or a knocked-out glyph is free to
  leave it where it stood or to move it in the fourth decimal either way. `departures`, `readings`,
  `unexplained` and `unpaired` are what a repair closes. A score that moves on a page you did not edit is
  a statement about what was measured, not noise: `references/check-answer.md` says where the record is.
- Using `quality.score` to judge whether a seat is right. It is a confidence figure and not a correctness
  one, and the one labelled measurement of it says so: over 39 labelled seats on six frames, the frame with
  the most wrong seats scored the second-highest of the six and the frame with none ranked fourth, every
  wrong seat outranked at least one right seat of its own frame, and an irrelevant wrapper that moved no
  seat at all moved the score from 0.9348 to 0.7894. So neither reading a caller reaches for is available
  here: not whether a seat is right, and not whether a page edit changed anything. The labelled sets, the
  probe behind each one and the score per frame are in
  `docs/design-the-remaining-families-are-labelled-2026-12-29.md`.
- Reaching past `quality.score` for `quality.decided`, which reads as the figure that would catch what
  the score cannot. It does not: over the same 39 labelled seats it stands at its maximum of 1.000 on
  three of the five wrong seats, and over every pair of one right and one wrong seat it reads lower on
  the wrong one 0.468 of the time, which is chance. The margin it is the mean of compares the winner
  against the best rival outside the seated element's own ancestor and descendant chain, and a wrong
  seat is most often the ancestor, the descendant or the sibling of the right element, so it has no such
  rival and the comparison uses zero. What a low `decided` does say is that the assignment was close,
  which is about how likely the pairing is to move between two runs. The measurement is in
  `docs/design-the-score-says-what-it-measured-2026-12-30.md`.
- `external_design_check` without a `region`. It does not default to the node the design names the way
  `external_design_get` does.
- Closing a `growth` or a `reach` departure by pinning the page. A length the design fixes at the node,
  against a page that fills or hugs, or that reaches that length from what it holds and its padding, is often
  the page being right: the reading hands over no length to write, which is why it carries no number at all,
  and where it tells the two sides apart nowhere it says that in `discriminates` and is no departure at all.
  Change the padding, the gap or the children that length is a sum of,
  or take it to the design; writing the number onto the page is the hand-sizing the root `AGENTS.md`
  forbids. `references/absences.md` has the case in full.

## Reference, beside this file

Read one when you have the thing in hand, never before:

- `references/absences.md` — the four `accounted` states, the three `served.read` states, `unsent` and
  what `unpaired`, `intervals[].hints`, `departures`, `unread`, `unreached`, `unserved`, `transportCut`, `pending` and
  `unevaluable` each mean, and which are yours to act on rather than facts about the instrument, the width
  trap and its sibling frames, and why a `growth` departure's length is not a length to write.
- `references/querying.md` — `external_design_query` without drowning: revisions, the live-page `tokens` source,
  and what `where` can and cannot express.
- `references/rows.md` — the columns `external_design_query` answers, one section per `from`: what one row is and
  what each of its columns states. Read the section of the `from` you asked for.
- `references/check-answer.md` — what `external_design_check`'s answer states, one section per field: `pairing`,
  `quality`, `measures`,
  `readings` with its `cause`, `seen` and `weighs`, `behind`, `unsent`, `pictures`, `pixels.pairs`, `displaced` and
  `unexplained`.
