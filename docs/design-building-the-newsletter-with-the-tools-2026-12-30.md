# Building the newsletter with the tools

Figma `OeGlUQ32uOTCQS1uxqMzTL`, page Newsletter Section (`90:2111`), frames `2683:2896`
(Device=Desktop, Mode=Light, 1440x604) and `2683:2895` (Device=Mobile, Mode=Light, 375x468), built
at `/newsletter` in `apps/examples/design-playground`. Two headless authorised pages at 1440x1000
and 375x900 against `http://localhost:3081/newsletter`.

`served.designSource` reads `the Figma MCP the agent holds` on every `external_design_get` and
`external_design_check` of this run, `read: "fresh"`, for both frames. The two controls are the only
calls that went through the REST door.

## Disclosure, because it biases the result

The run was ordered three ways: fetch the Figma payload and hand it in; then don't fetch it at all;
then fetch it again and hand it in while building only from what our answer says. By the time the
second instruction arrived I had already called `get_design_context` and `get_variable_defs` for both
frames and had both design screenshots in context. **I had built nothing from them** — the page was
still the pre-staged stub — and the final instruction restored the MCP door, so the payload was
needed anyway.

Where I used the raw payload to decide what to write, rather than our answer, is recorded as
findings 1, 2 and 4 below: all three are places our answer did not carry the design's own tree, and
the payload is where I went to find out what it held. Everything else in the page — every gap,
padding, radius, colour, font size, sizing rule and text string — came from
`external_design_query({from: 'stated'})` and from what `external_design_check` reported.

## 1. Did I reach 0 departures?

**No. Desktop reached 0; mobile stopped at 1.** Six check rounds, of which the first two were against
a design our tools had read as a single node.

| frame               | revision | verdict     | departures | score  | nodes | seated | unpaired |
| ------------------- | -------- | ----------- | ---------- | ------ | ----- | ------ | -------- |
| `2683:2896` Desktop | 1029     | `unsettled` | **0**      | 0.8196 | 17    | 13     | 4        |
| `2683:2895` Mobile  | 1030     | `broken`    | **1**      | 0.8150 | 17    | 13     | 4        |

The one that is left is a `growth` on `2683:2811` (Mask group). It is finding 5: the only way to
close it is to write `w-[343px]`, so it stays open.

Desktop is `unsettled` rather than `done` because four design nodes pair to nothing: the two teal
ray vectors (`2682:15774`, `2682:15775`), which the design itself draws as one asset — `from: 'drawn'`
answers one row for the whole Mask group — so there is no second and third page element for them to
sit on; plus `2682:18474` (Buttons) and `I2682:18474;2423:2814` (Button CTA), both `crowded`. Mobile
is the same four.

## 2. Where the answer did not tell me what to change

This is the deliverable. Six places.

### 1. `get_design_context` contributes no nodes; the tree comes from `get_metadata` alone

I handed in `get_metadata` for the **page** (`90:2111`) with both `get_design_context` and both
`get_variable_defs` answers, as the skill says. The answer:

```
accounted  2 rows: {key: "2683:2896", name: "Device=Desktop, Mode=Light", role: "surface",
                    units: 1, state: "unmatched", at: [1440], covers: null}  (and the mobile twin)
check      verdict "not-yet"  quality {score: 0.5, nodes: 1, seated: 0, missed: 1, invented: 0}
departures []
```

**What I needed:** whether the design had been read at all, and what the page owes. A 15-node section
answered one node per frame and zero departures, which is indistinguishable from a page that is
perfect.

**What the answer gave instead:** four `unread` entries describing `get_design_context`'s limits in
detail — "get_design_context states the design as class names on a React tree, and it writes no
utility anywhere in that tree for an opacity, a reflow rule or a constraint anchor" — which reads as
confirmation that the context _was_ ingested. It was ingested and then contributed no nodes. Nothing
in `unread`, `unsent`, `unanswered`, `unserved` or `pending` said the tree was one node deep.

**What I did to find out anyway:** ran `external_design_query({from: 'stated'})` with no `document`.
It answered 18 nodes — through the REST door (finding 6) — which proved the design was readable and
that the MCP path was returning one node. I then stripped the prose from the context string and
re-read: still 1 node. I passed the context alone and got
`design-experimental.PAYLOAD_UNHANDED: ... get_metadata was not among them`, which is the only place
the tool names `get_metadata` as the carrier. That told me the node set comes from `get_metadata`,
and that mine had been taken at the page, where the frames are childless `<symbol … />`. Re-fetching
`get_metadata` per frame took the read from 1 node to 15.

A `get_metadata` that is present but shallow produces a one-node design with no diagnostic. A
`get_metadata` that is absent produces a named error.

### 2. A second `get_metadata` answer for a sub-node is silently ignored

`2682:18474` (Buttons) is a childless `<instance>` in the frame's metadata, so it read as a leaf. I
called `get_metadata` on `2682:18474` and `2683:2861` and added both answers to the `document` array,
verbatim, as the tool's own words invite — "it takes one answer or an array of them, each verbatim,
and sorts them by shape".

**What I needed:** the Buttons node to carry its two children.

**What the answer gave instead:** `quality.nodes` stayed at 15, the `reach` `why` still said the
design "carried nothing inside it with an area", and there was no error, no `unread` row, no
`unsent` row — nothing at all to say an answer had been dropped.

**What I did to find out anyway:** spliced the expanded `<instance>` block into the frame's own
`get_metadata` string, replacing the self-closing tag, and passed that single assembled answer.
`nodes` went 15 → 17 and the `reach` message changed. So the reader merges nothing across answers for
the same frame; depth has to be in one document.

### 3. Every mobile departure for three rounds described a node the page does not have

Quoted as the tool stated it, at revision 1024:

```
kind "radius"  suspect "page"  statedKey 2683:2861
states {corners: {utility: "rounded-full"}}   observed "0px"
placed "unresolved"   sourceFile null   sourceLine null
pageKey "/S0QHjA/…/U9Vf8Q/CcgACg/1"
```

**What I needed:** which page element that is. The page's button is `rounded-full`; the departure
says the radius is 0.

**What the answer gave instead:** an opaque DOM key and `placed: "unresolved"` — no file, no line, no
tag, no box. `pairing.page.confidence 0.783` is offered as if the seat were sound.

**What I did to find out anyway:** `from: 'observations'` at that revision and looked the key up:
`{name: "path", boxW: 4.67, boxH: 9.33}` — a `<path>` inside the arrow icon. The design's 129x40
Buttons node had seated on a 4.7x9.3 path. Then `from: 'ballots'`:

```
leftKey 2682:18474  candidate <button> 136.53x48  score 0.836  {geometry: 0.836, family: 0}     chosen false
leftKey 2682:18474  candidate <svg>   16x16       score 1.132  {geometry: 0.385, family: 0.748} chosen true
```

Geometry picks the button by better than 2:1 and a `family` term of 0.748, awarded to the icon and
denied to the button, overturns it. `family` is 0.748 for every other candidate scored against that
node and 0 for the button alone.

Nothing in `check` says a seat may be wrong. `verdict`, `suspect: "page"` and `stands: "confident"`
all present the reading as a statement about the page.

**And `quality.score` tracked it backwards.** 0.8464 with the seat wrong and 2 departures; 0.8521
with the seat wrong and 3 departures; **0.8196 with the seat gone and 0 departures**. The score fell
as the page got right, which is what the skill's own red flag says it will do — so there was no
number in the answer that distinguished the three rounds correctly.

### 4. A real page fault was invisible for as long as the seat was wrong

The design states Buttons 137 wide. The page rendered 112.53, because the shadcn `Button`'s
`has-[>svg]:px-3` variant beat the `px-6` I had written — a 24px error on the element the design is
most specific about.

**No departure named it.** The `growth` and `reach` on that node were being computed against a 16x16
`<svg>`, so the width the design states was never compared with the width the page draws. I found it
by measuring the DOM myself and arithmetic: 24+65+8+16+24 = 137 against a measured 112.53, then
reading `getComputedStyle` and seeing `paddingLeft: 12px`.

A wrong seat is not only a source of false departures; it is a source of silence about true ones.

### 5. The last departure points at a reading that is not in the answer

Revision 1030, the one departure left:

```
kind "growth"  suspect "page"  statedKey 2683:2811  at src/routes/newsletter.tsx:11
states {axis: "width", states: "fixed", builds: "fill", discriminates: true,
        authored: {authored: "utility", utility: "w-full"},
        why: "the design states a width that is a length fixed at the node itself and the page
        states a width that fills what its parent leaves it, so the two arrive at that width
        differently … this reports the difference and hands over no instruction to fix the length:
        what the page changes is the padding, the gaps or the children that length is a sum of,
        and the reading beside this one says which of those terms differs"}
observed "a width that fills what its parent leaves it"
```

**What I needed:** the reading beside it, which the `why` promises will name the differing term.

**What the answer gave instead:** there is no such reading. `from: 'findings'` at revision 1030 holds
exactly one row for `2683:2811`, and the ten other rows are `advisory` or `honoured` readings at
other nodes. The sentence points at something that does not exist.

**What I did:** checked the arithmetic by hand. The design's Mask group is 343 wide inside a parent
the design also draws 343 wide; the page's `w-full` resolves to 343. Both sides produce the same
pixels, which by the skill's own rule is `discriminates: false` and advisory — it reads `true`. The
only edit that closes it is `w-[343px]`. The brief forbids writing a width, and the skill's red flags
forbid it too, so **it is left open** and is the one departure in the final count.

### 6. `design_query({from: 'stated'})` silently answers through the other door

Immediately after a `design_get` that answered `designSource: "the Figma MCP the agent holds"`,
`read: "fresh"`, `age: 0`, a `design_query({from: 'stated'})` for the same frame with no `document`
answered:

```
served [{designSource: "the Figma REST API", read: "stored", age: 1066292}]  total 18
```

Two different designs of one frame — 18 nodes against 1 — in consecutive calls, with nothing to say
the rows had come from a different reader than the one just used. `served` does say so, honestly, in
a field I had to go and read; `quality.comparison` carries the warning not to compare counts across
sources, but it is a field of `check`, not of `query`. The 18 nodes are also what I built most of the
page from, so most of this page was built from the REST reader's answer while the checks ran against
the MCP reader's.

### Not a finding about the answer, but a real cost

Every `external_design_*` call that takes a `document` needs the whole payload inlined in the Code
Mode program: the sandbox has no `fetch`, no `require`, no `process`, and no global survives between
programs, so nothing can be staged. That is ~21 000 characters re-typed per round, six times. The
only alternative route, `external_page_eval`, clips its own result, which the skill already warns
about.

## 3. The two controls on this commit

Both through the REST door (`document: null`), team design `2683:1097`:

- **`/about-us`: 0 of 54 on-page** — 54 accounted, all `unmatched`, 66 unpaired.
- **`/team`: 54 of 54 on-page** — 54 accounted, all `on-page`, 0 unpaired.

For completeness: `/about-us` against its _own_ design (`2652:2628`) reads 44 of 44 on-page with 4
unpaired. The `0 of 54` control is the team design against the wrong page, which is what separates it
from `54 of 54`.

## What was built

One file, `src/routes/newsletter.tsx`, 44 lines, plus weight 600 added to the Google Sans link in
`__root.tsx` — the design states Semibold and the route loaded only 400 and 500.

No width and no height is written anywhere in the file. The panel fills its parent; the rays are the
design's own asset, positioned `absolute left-0 top-1/2 w-full -translate-y-1/2`, taking their height
from the SVG's own aspect; the button's 48 and 40 come from `py-3.5` and `py-2.5` around a 20px line
box, which is the padding the `reach` reading names; the pill is `w-full` at mobile, as the design
states `fill`, and `xl:w-1/2` at desktop, where the design fixes 570 of 1152 and 576 is what half of
that parent is.

The arrow is the asset the design draws (`from: 'drawn'` lists it), not `lucide-react`'s
`ArrowRight`. That swap is what took desktop from 3 departures to 0: the lucide icon renders a
two-child `<svg>` that out-scores the real `<button>` on the `family` term, and the design's own
single-path asset is a leaf that does not.

Measured against the design at 1440: heading 520.03 against a stated 520, button 136.53x48 against a
stated 137x48, "Subscribe" 64.5 against a stated 65.
