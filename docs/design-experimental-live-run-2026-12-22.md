# Live run against a real design, with the five blockers gone — 2026-12-22

A second record of running the design plugin against the real Figma mobile pricing design
(`YEMLsU38sLNpNXfJbUQmmj`, node `1:8`) and the real `/pricing` page of `apps/examples/shadcn-start`.
Companion to `design-experimental-live-run-2026-12-21.md`, which this one assumes you have read.

No product code was changed. Every number is from a live call. The pair is recorded in
`packages/plugins/design-experimental/test/fixtures/live/` so it can be argued with offline.

## The score

Both tools answered. The question is whether what they say matches what a person sees.

> **Of the 9 differences visible between the design and the page, `design_check` named 1 in a form a
> developer could act on.** Four more it pointed at with the right node and the wrong remedy. Four it
> did not mention at all.
>
> **Of the 56 findings it reported, 2 are real and actionable and 8 are outright false.** The other
> 46 name a real colour departure at the right node and prescribe a fix that would make the page
> worse.

So: **1 / 9 found. 2 / 56 clean.** The false findings outnumber the true ones four to one, and the
largest block of output — 46 of 56 — is advice that should not be followed.

That is the headline. The machinery underneath it is in much better shape than that number suggests,
and the rest of this document separates the two.

## How it was run

- Fresh `pnpm install`, then a build of `@conciv/plugin-design-experimental`, `@conciv/app`,
  `@internal/plugin-page`, `@conciv/plugin-tanstack`, `@conciv/plugin-viewport`, `@conciv/cli`,
  `@conciv/it`.
- `vite dev --port 3012`, Chromium at `http://localhost:3012/pricing`, authorized with the code the
  engine printed, every tool called through the conciv sandbox in that tab.
- **Run A**, REST door: a scratch config identical to the shipped one but for
  `{figmaDesktopServer: false}`. Deleted afterwards; never committed.
- **Run B**, the shipped door (`{figmaDesktopServer: true}`), Figma desktop running, Dev Mode server
  answering on `127.0.0.1:3845`.
- Playwright recorded Run A's websocket frames, which is how the page's own reply was captured
  without touching the plugin.
- For the comparison below, a second Playwright pass shot `/pricing` at a 390 viewport — the design's
  own width — with the widget removed from the DOM first.

## 1. Did the tools answer?

Yes, both, on both doors, in about two seconds.

`design_get`, Run A: **211 hints**, 97 places, `unread: null`, `unpaired: 0`, verdict `unsettled`.
Kinds: `flow` 58, `escape` 50, `pad` 31, `fill` 27, `painted-by` 25, `gap` 18, `paint` 1, `align` 1.
Run row 7: `designMs: 1286`, `measureMs: 473`, `pairMs: 110`, `totalMs: 1869`, `widthProbes: 64`,
`pairsMatched: 78`, `pairsTentative: 57`, `pairsLost: 0`, `pairsOrphaned: 0`.

Against 2026-12-21: the same 211 hints at a third of the time, and `pairsLost` from 50 to 0. None of
the five blockers came back.

One qualification on `designMs`: the run called the Figma REST version endpoint, the version matched
a `designs` row the 2026-12-21 lane had cached, and the cached document was served. The design is the
current Figma design, confirmed against Figma, but the 135 nodes came off local disk. A cold store
would pay the full fetch.

`design_check` on `1:8`: 1.1–1.9s, verdict **`broken`**, 56 deviations (`escape` 46, `pad` 6, `gap` 2,
`paint` 1, `align` 1), 45 honoured, `unpaired: 0`, `addressed: 210` all `names: "unit"`,
`unreached: []`, `unread: null`, `unexpressible: []`. One `unserved`:
`{width: 768, instead: 1280, …probes left to pin…}`. Still `complete: false` with `pending: []`.

### Run B, the shipped door

Identical output — 211 hints, 56 deviations — because the desktop door failed loudly and REST
took over:

```
"unreached": [{"door": "the Figma desktop server",
  "reason": "…get_metadata refused: No node could be found for the provided nodeId: 1:8. Make sure
             the Figma desktop app is open and the document containing the node is the active tab…"}]
```

Worth being precise about why this is the good case. `localFirst` falls back when the local door
**fails**. The 2026-12-21 catastrophe (0 hints) was the door _succeeding_ with a structure-only
design, so nothing fell back. Today the file was not Figma's active tab, so it errored in
milliseconds. **I did not reproduce the silent-partial condition**, which needs the file open as the
active tab, so this run says nothing about whether that path is fixed. The `OPTIONAL_DEADLINE`
asymmetry (5s against 30s) is untouched in `src/figma/mcp-server.ts:16,97`.

## 2. What a person sees

A procedural admission first. Omri's instruction to list the visible differences _before_ reading the
tool output arrived after I had already read it, so this list is not blind and should not be read as
if it were. I compensated the only way still available: I built it from the two pictures and from
measurements of both sides taken independently of the plugin — Figma's own node boxes on one side,
`getBoundingClientRect` and `getComputedStyle` on the other — and I listed everything the two
disagree about, including the things the tool never mentions. The four it missed entirely are the
evidence that the list was not reverse-engineered from the findings.

Design is `pricing-live-design.png` (390 × 1907). Page is `pricing-live-page-390.png` (390 × 1935),
shot at the design's own width.

1. **The typeface is wrong.** The design is Inter throughout. The page renders `-apple-system` (SF on
   macOS). Every word on the page differs in letterform. See `pricing-live-compare-headline.png`:
   design on top, page below, same crop.
2. **The first card's inner padding is halved.** The design's Starter card insets its content 48px
   (content at x=73, 244 wide). The page insets 24px (content at x=49, 292 wide). Text, pills,
   separator and button all run 48px wider than drawn. See `pricing-live-compare-card.png`. Note the
   design is inconsistent with itself here: its Growth and Scale cards use 24px, which the page
   matches exactly. Only the Starter card differs.
3. **Primary text is too dark.** Design `#252525`, page `#0a0a0a` (`--foreground`). Visible in the
   headline crop — the page's black is denser.
4. **Muted text is too dark.** Design `#8e8e8e`, page `#737373` (`--muted-foreground`), on "/month"
   and every card blurb.
5. **Pills are 2px taller and their text is darker.** Design pills 20px tall, text `#252525` on
   `#f7f7f7`. Page 22px tall, text `#171717` (`--secondary-foreground`) on `#f5f5f5`.
6. **Buttons are blacker.** Design fill `#252525`, page `oklch(0.205 0 0)` = `#171717`. Button label
   `#ffffff` against the page's `#fafafa`.
7. **Separator and card border are lighter in the design.** Design `#ebebeb` for both the separator
   rectangle and the card's 1px stroke; page `#e5e5e5`.
8. **The card header's internal gap is 2px wider.** Design 6px between the title row and the blurb;
   page 8px.
9. **The page's cards carry a drop shadow the design does not.** Page
   `0 1px 3px rgba(0,0,0,.1), 0 1px 2px -1px`; the design node states `effects: []`.

Consequence rather than a tenth item: the page is 1935 tall against the design's 1907, which is
items 5 and 8 accumulating down three cards.

Not comparable: corner radius. The page uses 14px; the Figma payload carries no `cornerRadius` on any
node, though the exported PNG plainly shows rounded cards. The field simply is not in what the plugin
fetches, so neither side can be checked against the other.

## 3. What the tool said about each

| #   | visible difference                  | verdict                                       |
| --- | ----------------------------------- | --------------------------------------------- |
| 1   | typeface Inter vs system            | **MISSED**                                    |
| 2   | Starter card padding 48 vs 24       | **FOUND, named correctly**                    |
| 3   | primary text `#252525` vs `#0a0a0a` | FOUND, named uselessly                        |
| 4   | muted text `#8e8e8e` vs `#737373`   | FOUND, named uselessly                        |
| 5   | pill text colour                    | FOUND, named uselessly — pill _height_ MISSED |
| 6   | button fill `#252525` vs `#171717`  | **MISSED**                                    |
| 7   | separator `#ebebeb` vs `#e5e5e5`    | FOUND, named uselessly — card _stroke_ MISSED |
| 8   | card header gap 6 vs 8              | **MISSED**                                    |
| 9   | card drop shadow                    | **MISSED**                                    |

### The one it got right

```json
{
  "kind": "pad",
  "design": {"model": "fom", "key": "1:14"},
  "right": {"token": "--spacing", "as": "calc(var(--spacing) * 12)"},
  "left": {"token": "--spacing", "as": "calc(var(--spacing) * 12)"},
  "top": null,
  "bottom": null
}
```

at `src/components/ui/card.tsx:6:5`, component `Card`. 48px, the right node, the token to write, the
file and line to open. Its companion finding on `1:15` says the header's own padding should be
`"none"`, and the two together are exactly right: put 48 on the card, take 24 off the header, and the
content lands at x=73 where the design draws it. A developer can act on this pair.

It is also the only finding in all 56 of which that is true.

### The 46 colour findings: right node, inverted remedy

Every `escape` finding names a node whose colour genuinely differs, and states the design's value
correctly. 43 are `color`, 3 are `background-color`; by design value, 40 × `#252525`, 3 × `#8e8e8e`,
3 × `#ebebeb`. All of those are real mismatches — items 3, 4, 5 and 7 above.

But what each one _says_ is:

> the design states `#252525` for color, and the project names no color token within 1 delta E of it

which is a statement about the project's token table, not about the page. It never says what the page
renders. And the fix it implies — add a token for `#252525` — is backwards, because of what the
design actually is:

The design's text fills are `{r: 0.145, g: 0.145, b: 0.145}` and `{r: 0.556, …}`. Read as sRGB those
are `#252525` and `#8e8e8e`. Now look at the page: `oklch(0.145 0 0)` (`--foreground`),
`oklch(0.556 0 0)` (`--muted-foreground`), `oklch(0.205 0 0)` (`--secondary-foreground`), card
`oklch(1 0 0)`, border `oklch(0.922 0 0)`, pill `oklch(0.97 0 0)`.

`0.145`, `0.205`, `0.556`, `0.922`, `0.97`, `1` — the design's sRGB floats are shadcn's default
neutral **oklch lightness** numbers, one for one, on exactly the nodes whose page counterparts use
those tokens. The design was built by typing the token numbers into the wrong colour field. The
colours really are apart (`oklch(0.145 0 0)` is `#0a0a0a`, not `#252525`), which is why the page
_does_ look slightly off — but the page is using its design system correctly and the design is the
mis-transcription. Acting on all 46 would move the page off its own tokens to chase a typo.

There is a second, structural problem with this channel, independent of this design. `escape` fires
on the design's value against the project's token table. It never consults what the page renders. On
a correctly transcribed design — page and design in perfect agreement — it would fire just the same
wherever the project happens not to name a value. Its 46 hits here are true by accident of this
design's error, not because the channel tests agreement.

And they duplicate: the four Badge instances in one card are four findings for one line of source
(`pricing.tsx:70`, via `badge.tsx:35:5`). The `addressed` array already knows they are one unit —
members `@Brand kit`, `@Landing pages`, `@Email support`, `@Figma handoff`, `@Two revisions` — but
the hints are still emitted per member.

### The 8 false findings

These correspond to nothing visibly wrong, and four of them are mispairings.

| finding                         | design node        | why it is false                                                                                                                                                                                                                    |
| ------------------------------- | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pad` 24px on Card `#1`         | `1:53` Growth card | design pad is 24; page renders content at x=49 w=292; **identical**                                                                                                                                                                |
| `pad` "none" on CardHeader `#1` | `1:54`             | the mirror of the above; net rendering matches                                                                                                                                                                                     |
| `pad` 24px on Card `#2`         | `1:96` Scale card  | same as `1:53` — identical in both                                                                                                                                                                                                 |
| `pad` "none" on CardHeader `#2` | `1:97`             | same                                                                                                                                                                                                                               |
| `paint` body `var(--secondary)` | `1:70`             | **`1:70` is a 73×20 Badge pill** inside the Growth card. It is paired to the page's `<body>`, placed at `__root.tsx:23:7`, and labelled component "Badge". Acting on it paints the whole document grey.                            |
| `align` push `"end"`            | `1:111`            | **`1:111` is a 56×20 Badge pill** in the Scale card. A pill is not an alignment statement about its parent, and the design's Highlights frame is left-packed.                                                                      |
| `gap` `gap-x-4` axis `"both"`   | `1:61`             | design Highlights is `itemSpacing: 16`, `counterAxisSpacing: undefined`; its geometry (3 rows of 20 in 76px) gives a row gap of **8**. The page is `gap: 8px 16px` — **an exact match**. Demanding 16 on both axes would break it. |
| `gap` `gap-x-4` axis `"both"`   | `1:104`            | same; Scale's 4 rows of 20 in 104px again give 8                                                                                                                                                                                   |

The four `pad` rows on the Growth and Scale cards are the same reading that got the Starter card
right, applied where the page already agrees. The tool sees `padding: 24px 0px` on the `Card` element
and reports the horizontal padding as absent, without noticing that `CardHeader`, `CardContent` and
`CardFooter` each carry `px-6`, which is how the content reaches the same place. It compares the
element it paired rather than where the content lands.

The two `gap` rows are a direct breach of the project's own rule that a thing which says "unknown"
must not be shaped like a thing that says something. `counterAxisSpacing` was not in the payload. The
tool substituted the main-axis value and reported `axis: "both"` rather than saying the cross-axis
spacing was unread.

The `paint` and `align` rows are the two worst findings in the run, and they are worse than wrong:
they carry a page address (`<body>`) and a source place (`__root.tsx`) that read as authoritative.

### Why the four misses are the four that matter

The vocabulary defines 17 hint kinds, including `type`, `text`, `stroke` and `effect`
(`src/hints/`). On this real pair only 8 ever fired in `design_get` and 5 in `design_check`. The
channels that would have caught the typeface (`type`), the card border (`stroke`) and the drop shadow
(`effect`) exist and emitted nothing, on a page where all three genuinely differ. The most visible
difference on the whole page — every glyph in a different typeface — is invisible to the tool.

## 4. The pixel pass compares now, and compares the wrong thing

2026-12-21 the image pass refused three times. It no longer refuses: `pixels.unread` is `[]` and it
reports `compared: {region: {x:0, y:0, w:390, h:877}, outside: {page: 668274, design: 401700}}`, with
15 differences and 3 unattributed. CONCIV-232 did what it says.

But the stored assets are:

| role       | size       | bytes   |
| ---------- | ---------- | ------- |
| page       | 1152 × 877 | 115,024 |
| design     | 390 × 1907 | 75,365  |
| difference | 390 × 877  | 37,724  |

The page picture is the live window at 1152px, where `/pricing` renders `md:grid-cols-3` — three
cards abreast. The design is the 390px single-column frame. The shared region is therefore the
top-left 390 × 877 of a **desktop** render set against a **mobile** design, and
`pricing-live-difference.png` is exactly that: the mobile design ghosted against the left edge of one
card, everything else red.

The DOM measure does not have this problem — it lays the page out at 390 in the offscreen mirror
(`taken: {"how": "mirrored"}`, interval 381–415, both ends `bisected`). Only the shot is taken as the
window happens to be. `ShotInputSchema` (`src/page/shot.ts:8`) is `{key, scale}`: there is no width to
ask for, and `shotPage` snaps the element where it sits. The refusal was removed without the width
being supplied, so 15 findings now arrive that would not survive opening the two pictures. **A new
blocker the fix exposed, not one it removed.**

I had to take `pricing-live-page-390.png` myself, outside the plugin, to do the comparison in part 2.

## 5. What did get better

Worth stating plainly, because the score above buries it.

- **The interval lie is gone.** 2026-12-21, `designAtIntervals` threw away nine of ten intervals
  claiming the design "states no auto-layout anywhere", on a tree whose own `unread.facts` included
  `autoLayout`. Now all ten intervals evaluate, 53–55 hints each, and `unevaluable` is a per-node list
  whose reasons are true of those nodes — `icon/check` really does state no auto-layout, the Headline
  really does state no reflow. I checked each against the document.
- **Nothing is lost.** `pairsLost: 0`, `pairsOrphaned: 0`, `unpaired: 0`, against 50 lost last time.
- **The pairing is not the problem.** Of the ten findings I examined closely, the eight that are
  right about their node are right about it, and the two that are wrong (`1:70`, `1:111`) are wrong
  in the same way: a small Badge instance paired to a far larger page node.
- **Source places are real.** Every finding carries a file, line and column that opens the right
  code: `card.tsx:6:5`, `badge.tsx:35:5`, `pricing.tsx:58:13`, `:60:15`, `:61:15`, `:68:9`.
- **Speed.** Under two seconds for the pair, 1.1–1.9s for a check.

## 6. Naming: does a finding name something a developer recognises?

- **Source place: yes**, and it is the most useful thing in the output.
- **Component name: sometimes.** `Card` (relation `contains`, confidence 0.36) and `CardHeader`
  (`equivalent`, 0.6) are named. Most findings have `component: null` and name an element — `Comp`,
  `span`, `div` — even on the Badges, where the catalog knows a `Badge` exists. And the one component
  name on a false finding is wrong: the `paint` on `<body>` is labelled "Badge".
- **The page address is still a DOM path.**
  `/S0QHjA/LJYyTg/xqJOIQ/ApequQ/Fj6RUA/qEbADQ/Dj8pZg/b0Zd7g/AXB_Fg`. CONCIV-230 means a finding on an
  absorbed node names its unit — all 210 `addressed` rows say `names: "unit"` — but the unit's key is
  still one member's DOM path (`…/yvRjUw@Brand kit` is the identity of all five badges). Correct, and
  not a name.
- **`honoured` says nothing.** 45 entries, each `{"model": "fom", "key": "1:10"}`. No kind, no
  property.
- **The component catalog is unchanged and still broken.** 16 components, every one ranked `0.0625`
  (1/16), `usedBy: 0`, `routes: null`, `role: null`, `seeds.mode: "uniform"`. The same four
  specifiers unresolved: `@/components/ui/badge`, `/button`, `/card`, `/separator`. The import line
  offered, `import {Card} from 'src/components/ui/card.tsx'`, is still not an import this project can
  use. None of the five fixed blockers touched this, and it is why most findings name an element
  instead of a component.

## 7. The knob loop cannot be pointed at the real pair

`pnpm run design` with `{"target": {"route": "/pricing", "design": {"file": "YEMLsU38sLNpNXfJbUQmmj",
"node": "1:8"}}}` fails on both sides:

```
unreached: ['the design source: the design at YEMLsU38sLNpNXfJbUQmmj could not be reached']
EvlogError: the page /pricing is no longer open
    at Object.read (test/utils/corpus/measurer.ts:64:34)
    code: 'design-experimental.PAGE_GONE'
```

Both are the corpus harness refusing a target it does not hold. The design error is honest. The page
error is not: `PAGE_GONE` ("The tab closed, reloaded or navigated away while it was being measured")
sends a reader hunting for a closed tab when the truth is that `/pricing` was never a recorded page.
A second, smaller finding — the corpus measurer reuses an error that means something else.

So the loop that tunes the knobs runs only against the corpus, which is the one thing the corpus
cannot prove anything about.

## 8. Re-settling this pair offline

**The design side is already done.** `designs` stores the full raw `FigmaNodesDocument` keyed by
`(file, node, version)` — 67,796 bytes, 135 nodes. And `design_get` already takes a `document` input
that parses exactly that shape (`readNodesDocument` → `pickFrame` → `readFomTree`). No new code.

**The page side is genuinely absent.** `observations` records a node _sighting_: object, revision,
width run and its edges, `parentKey`, `name`, box, `text`, `fingerprint`, `unitKey`. Missing for a
replay:

- from `src/page/dom-reader.ts` (`DomNode`): `tag`, `rendered` (the subtree text), `marks`, `role`,
  `label`, and child _order_ — `parentKey` gives the tree, not the sequence;
- from `src/page/cssom-reader.ts` (`CssomNode`): `declarations` (property, value, authored,
  specificity, order), the `properties` map, `container`. Every cssom observation row in this run is
  a key and six nulls; I checked all 97;
- from `src/page/measurement.ts`: `taken` (live or mirrored, with the mirror's limits), `gone`, and
  the per-interval `stamps`.

That is 97 rows × 69 declarations × 10 intervals of CSS the store uses and discards. The write is one
place, `src/store/mapping-store.ts:736` (`tx.insert(observations)`), fed from the `Measurement` that
`src/page/measurement.ts` already defines — the facts are in memory at the moment of the write.
Whether they belong in columns or one JSON blob per interval is a design question this lane is not
answering.

**So I captured the reply instead**, off the socket with Playwright's `framesent`, unwrapped from its
rpc envelope and otherwise untouched:

- `pricing-live-measure-get.json` — **1,414,709 bytes**
- `pricing-live-measure-check.json` — **1,414,462 bytes**

Each is 10 intervals × (97 DOM rows + 97 CSSOM rows + 97 stamps). This is what the page said, exactly.

To wire the pair into the loop, `corpusMeasurer`'s `operate` would return a recorded `Measurement`
verbatim rather than rebuilding one from DOM rows — it is already the type `MeasureDoor.operate` must
answer — and `corpusDesignSource.read` would branch to `readFomTree(pickFrame(document, node))` for a
`FigmaNodesDocument`. I wrote neither: this lane measures, and that wiring deserves its own lane with
a test proving the replay reproduces the 211 hints.

Everything is committed under `packages/plugins/design-experimental/test/fixtures/live/`, about
3.2 MB in all. That is 5× the largest existing fixture; if it is too much for the repo the call is
the maintainer's, and the README there says exactly what each file is. The raw frame log
(`frames.ndjson`, 11 MB) stayed in `/tmp/dxlive2-art/` and will not survive a reboot — the two
replies are everything extracted from it that the pair needs.

## 9. Where the store is

The plugin store is **not** per project. It is one SQLite file for the plugin across every project on
this machine:

```
~/Library/Application Support/conciv/state/plugin-storage/
  00640065007300690067006e002d006500780070006500720069006d0065006e00740061006c/store/
    mapping.db        2.4 MB      (+ 977 KB wal, 32 KB shm)
    images/           1.98 MB, 23 PNGs
```

(the hex is UTF-16BE for `design-experimental`). 6.0 MB in all, preserved — this run deleted nothing
from it. It holds five `targets`, four written by earlier lanes including the 2026-12-21 run. Mine is
`target_id` 5, `run_id` 7.

Worth flagging separately: while Run A was going, a second engine from an unrelated worktree
(`/Users/omri/Public/web/aidx-design-exp`) had the same `mapping.db` open. Rows are separated by the
`project` column, but two engines write one SQLite file.

## Would I call this useful to a developer today?

**No.** On the acceptance test Omri set — does it name what a human can already see — it names one of
nine, and four of the nine it misses are missed by channels that exist and stayed silent. A developer
who opened this output would find 8 false findings and 46 pieces of backwards advice around the 2
that are worth acting on, and would stop reading before finding them.

That is a verdict on the output, not on the machine. The pairing settles a real design against a real
page in under two seconds, loses nothing, addresses findings to canonical units, and opens the right
file and line. The 2026-12-21 reader that invented facts is gone. The parts are working; what they
say is not.

**The one thing standing in the way: the colour channel reports the design's value against the
project's token table, and never compares it to what the page renders.** That single decision
produces 46 of the 56 findings, inverts the remedy on every one of them, and means the channel cannot
tell agreement from disagreement at all. Both sides are already in hand at the moment the hint is
made — the CSSOM reply carries `color: oklch(0.145 0 0)` next to `authored: var(--foreground)`. A
channel that said _"the design states `#252525`, the page renders `#0a0a0a` from `--foreground`"_
would turn 46 wrong findings into one true and valuable one: the design and the project disagree
about the palette, and the design is the one that is wrong.

After that, in order:

1. **Compare where content lands, not the element that was paired.** Four of the eight false findings
   are `pad` on cards whose children carry the padding. The page agrees with the design and is
   reported as broken.
2. **Fire the channels that exist.** `type`, `stroke` and `effect` are defined and emitted nothing on
   a page with the wrong typeface, a different border colour and a shadow the design does not have.
3. **Give the shot a width.** `ShotInputSchema` takes `{key, scale}`; the mirror the measure already
   uses can lay the page out at any width. Until then the pixel pass compares two different layouts.
4. **Do not let a 20px pill pair to `<body>`.** The `paint` and `align` findings are small instances
   matched to far larger page nodes, and they arrive with a confident source place.
