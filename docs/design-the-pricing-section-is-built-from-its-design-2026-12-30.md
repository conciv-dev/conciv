# The pricing section is built from its design

An acceptance run on an unbuilt Figma section, built **through** the design tools rather than around
them: `design_get` for what the page owes, `design_query` with `from: 'stated'` for what each node is
drawn with, markup, `design_check` for what it departs by, fix, check again.

Branch `feat/the-acceptance-run-on-a-settled-tree`, cut at `origin/main` = `90084f985c`.

## The four numbers

| #   | What                                                           | Reading                                                                                                              |
| --- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 1   | Negative control — Team design `2683:1097` against `/about-us` | **0 of 54** on-page (54 `unmatched`), `unpaired: 66`, 18 `unevaluable`                                               |
| 2   | Positive control — the same design against `/team`             | **54 of 54** on-page, `unpaired: 0`, 66 of 66 seats, score 0.9908, `decided` 0.6932                                  |
| 3   | `design_check` reports a GOSPA score                           | **Every run.** 12 checks, 12 `quality.score` values, and `decided` beside each                                       |
| 4   | Instrument or page?                                            | **4 instrument, 5 page** — 1 of the 4 is the known-open seat contest named in the brief, so **3 instrument are new** |

The CTA run read 9 instrument / 2 page; the Blog run 6 / 5; this run **4 / 5** (3 new). The goal —
zero instrument findings — is **not reached**. No merged fix regressed: none of the four is a
recurrence of #1909, #1913, #1916, #1917, #1919, #1921, #1923, #1924, #1926, #1927, #1930 or #1931,
and neither refuted finding (`drawn` through another door, the `family` term) reappeared.

## The section, and why it is static

**Pricing Section**, page `90:2103`, component set `Pricing 01` (the two-tier table):

- desktop `2547:18348` (`Device=Desktop, Mode=Light`, 1440 wide, 99 nodes)
- mobile `2547:18347` (`Device=Mobile, Mode=Light`, 375 wide, 100 nodes)

Static: every asset is a vector — one `check` tick per feature row, one `arrow-up-right` per CTA, one
`Line 11` hairline per card. No video fill, no autoplay background, so every node can be compared
against a rendered page.

Unbuilt: `apps/examples/design-playground` held `about-us`, `blog`, `newsletter`, `team` and `index`
before this run, and `docs/` holds a record for every other marketing block in the file (hero,
features, testimonials, services, faq, newsletter, blog, cta, contact, navbar, footer, bento, team,
about-us, login). Pricing and Portfolio are the two with no record; Portfolio is image-fill heavy, so
Pricing was the static one.

## What the method cost

| Step                                           | Calls | Characters                                                                     |
| ---------------------------------------------- | ----- | ------------------------------------------------------------------------------ |
| `get_metadata` for the two frames              | 2     | —                                                                              |
| `get_metadata` for every self-closing instance | 38    | 3 badges + 2 buttons + 12 checks per frame, then the 4 nested `arrow-up-right` |
| `get_design_context`, `get_variable_defs`      | 4     | —                                                                              |
| First `design_get`, document handed in         | 1     | **89 336**                                                                     |
| Every later call, `recall: true`               | 21    | **0** — 1 876 056 characters not re-sent                                       |

`unread` came back with no `children` entry on either frame, so the 38 instance calls expanded the
tree fully: 99 and 100 nodes, against the 61 and 62 a frame read without them would have carried.
The reader still names what `get_design_context` cannot carry — `reflow`, `constraints`, `ink`,
`tokens` collections, `sizing` on 31 of 99 nodes, `opacity` on all of them, and the 14 nodes it draws
inside a parent's element — each with the call that would answer it. None of that is a defect; it is
the door saying what it is.

## Rounds to zero, per frame

Desktop `2547:18348`:

| Round | Revision | Verdict | Departures | Score  | `fit`  | `decided` | Nodes | Seated | Missed |
| ----- | -------- | ------- | ---------- | ------ | ------ | --------- | ----- | ------ | ------ |
| 1     | 1058     | broken  | 19         | 0.9205 | 0.9915 | 0.5493    | 97    | 83     | 14     |
| 2     | 1060     | broken  | 2          | 0.9296 | 0.9903 | 0.5454    | 97    | 85     | 12     |
| 3     | 1062     | broken  | 7          | 0.9298 | 0.9904 | 0.5458    | 97    | 85     | 12     |
| 4     | 1064     | broken  | 6          | 0.9298 | 0.9904 | 0.5458    | 97    | 85     | 12     |
| 5     | 1068     | broken  | 6          | 0.9296 | 0.9903 | 0.5467    | 97    | 85     | 12     |

Mobile `2547:18347`:

| Round | Revision | Verdict | Departures | Score  | `fit`  | `decided` | Nodes | Seated | Missed |
| ----- | -------- | ------- | ---------- | ------ | ------ | --------- | ----- | ------ | ------ |
| 1     | 1059     | broken  | 24         | 0.9277 | 0.9873 | 0.4980    | 98    | 86     | 12     |
| 2     | 1061     | broken  | 7          | 0.9555 | 0.9852 | 0.4785    | 98    | 92     | 6      |
| 3     | 1063     | broken  | 5          | 0.9555 | 0.9852 | 0.4785    | 98    | 92     | 6      |
| 4     | 1065     | broken  | 5          | 0.9555 | 0.9852 | 0.4785    | 98    | 92     | 6      |
| 5     | 1069     | broken  | 5          | 0.9555 | 0.9852 | 0.4785    | 98    | 92     | 6      |

Round 3 is departures going **up** while nothing was broken: the repair seated two more nodes and the
seats it then took carried statements the earlier pairing never read. The score moved in the fourth
decimal on a round where no seat changed (1062 → 1064 → 1068), which `check-answer.md` predicts and
which is the evidence under the seats moving, not noise.

### What `decided` said, and the score could not

`decided` is the mean margin of a seat above the margin floor; `fit` is the mean confidence above the
confidence floor. This pairing reads **high `fit`, low `decided`** throughout — 0.99 against 0.55 on
desktop, 0.99 against 0.48 on mobile — which `check-answer.md` names as the pairing most likely to
move between two runs of an unchanged page, and which the score does not charge for.

It is not an abstract warning here. The one seat this run proved wrong — the CTA's circle on the
`<svg>` — carries confidence 0.953 and margin 0.463, which is **above** this frame's mean `decided`.
So a low `decided` names the climate and not the seat: it says rivals were close across the region,
and the wrong seat was still found by reading `from: 'edges'` at the node, exactly as the brief says
to do before acting on a seat. Measured on the 12 checks: `decided` never moved more than 0.07 while
departures fell from 19 to 6.

## Findings

### Instrument

**I1 — the design's 40×40 circle seats on the page's 16×16 `<svg>`, and `outscored` says nothing.**
_Known family._ Measured at revision 1064, `from: 'edges'`:

```
I2540:7864;2523:7364 -> …/U9Vf8Q/RwlfxQ/7Aqhfw   matched c=0.953 m=0.463   (the <svg>, 16×16)
I2540:7864;2523:7364 -> …/U9Vf8Q/RwlfxQ          lost    c=0.949 m=0.449   (the <span>, 40×40)
I2540:7864;2570:1443 -> null                     orphan                    (arrow-up-right, 16×16)
I2540:7864;2570:1443 -> lucide-react#ArrowUpRight matched c=0.600
```

The design states `Frame 143` 40×40 holding `arrow-up-right` 16×16; the page renders a 40×40 `<span>`
holding a 16×16 `<svg>` (boxes read from `observations` at 1440). The frame took the icon's element,
the icon ended `orphan`, and both cards repeat it. The orphan half is the open defect the brief names
(a design node and its own expanded instance contesting one page element) — named, not re-reported.

The half I could not find in any record: **`outscored` is empty at that revision.** The rival `<span>`
agrees with the design's box exactly and the seated `<svg>` covers 16% of it, the seated element leads
on neither the words it draws (neither draws any) nor the name it carries, and the answer still stands
behind the seat. Four of the six remaining desktop departures (`radius` and `flow`, twice over) are
read **at that wrong seat** and describe the `<svg>`, which is the thing `outscored` exists to stop a
caller acting on.

**I2 — a zero-area design node gets no `fom-dom` standing at all, so nothing names it.**
`Line 11` (`2277:14579`, `2287:108`) is the hairline between the two columns of each card: the design
states it 0.00001 × 240. Across five revisions (1056 → 1068) it has **`fom-src` edges only**,
`state: 'orphan'`, and **no `fom-dom` edge in either state of the page** — neither when the page drew
no visible rule nor after the rule was fixed and drew at 1 × 240. Consequences, each counted:

- `quality.nodes` reads 97 of the design's 99 — the two missing nodes are these.
- `unpaired` holds 12 rows and names neither (the 14 orphan/lost `fom-dom` rows minus the 2 `lost`
  ones that have a current seat; the lines are in neither set, having no standing to be in).
- `departures` names neither at any revision.
- Only `design_get`'s `accounted` carries it, as `state: 'unchecked'`, `at: []`.

So a page that omits a stated divider entirely reaches `verdict: done` and the caller is told nowhere,
unless they re-read `accounted` after the check — which `SKILL.md`'s "when you are finished" section
does not say to do. **This run is the demonstration**: the page drew that rule at zero height for four
revisions, the tool was silent for all four, and a screenshot found it.

**I3 — a seated text node whose design fixes its width produces no hint of any kind.**
`2756:9449` ("Pick the plan that fits your start-up") is seated `matched` at confidence 1.0.
`stated` says `sizing: {h: 'fixed'}`, box 368 × 96. `observations` reads the page element at
**737.05 × 48** at the same width. At revision 1068, `unsent: []` and the region answers **6 hints in
total, none at that node** — no `growth`, no `type`, no `lines`, and no `unexpressible` entry either.
The `growth` channel did fire at the same revision for the two container nodes that state `fixed`
against a page that fills. A 2× width difference at a node the design fixes is reported nowhere.

**I4 — two frames of one responsive pair state different words, and the check charges the page.**
The mobile frame states `SEO optimization`, `Monthly analytics`, `2x Calls Per Month`,
`License free assets`; the desktop frame states `SEO Optimization`, `Monthly Analytics`,
`2x Calls per Month`, `License free Assets` — four pairs, same content, different casing. The bands
are disjoint (`governs` reads 375–1439 for the mobile frame and 1440–∞ for the desktop one), so
`overclaimed` is empty by design and no page rule can satisfy both. The check answers four `text`
departures with `suspect: 'page'`, which `check-answer.md` fixes for every kind but `escape` and
`bleed`. The per-frame reading is correct; what no field says is that the two statements contradict
each other, so the caller is told to fix a page that cannot be fixed.

### Page

**P1 — eight containers took the flex default where the design states `start`.** `flow` departures at
`2277:14525`, `2277:14561`, `2277:14563`, `2277:14564`, `2277:14568`, `2547:17741`, `2547:17743` and
the Button, each `align: start` against a page stretching. Closed with `items-start`; 19 departures
fell to 2.

**P2 — a mobile rule carried into the desktop band.** `justify-center`, written for `2359:91`
(mobile, `justify: center`), was unprefixed, so at 1440 the page centred where `2277:14560` states
`start`. Closed with `xl:justify-start`.

**P3 — `text-xl` leads at 28px where the design binds `font/lineheight/xl` = 30px.** One `type`
departure per card, `leading` naming the variable. Closed with `leading-[30px]`: the project declares
no `--text-xl--line-height`, and `stated` reads the length `unnamed` with `--spacing` 26px away, which
is the reading that says write the literal or add a token.

**P4 — the left column states `fixed` and the page fills. Open.** `growth` at `2277:14563`,
`2287:92` (desktop, 228px) and `2359:140` (mobile, 248px), each `states: fixed`, `builds: fill`,
`discriminates: true`. The only closure is transcribing a width, which this repo forbids, so it stays
open and **the tool is right to hold it**. Two notes measured beside it: the mobile pair is itself
inconsistent (the Starter card's left column fills at 375 and the Pro card's is fixed at 248, so one
page rule cannot satisfy both cards either), and the heading's own fixed width is the same statement
the instrument never made (I3).

**P5 — the vertical divider rendered at zero height, and no tool said so.** Radix's `Separator`
carries `data-[orientation=vertical]:h-full`, which resolves to nothing in a row whose height is its
content, so the rule was in the DOM at 1 × 0. Found by screenshot, not by the check (I2). Closed with
`data-[orientation=vertical]:h-auto` beside `self-stretch`, verified at 1440 and 375.

### Not findings, measured and set aside

- The badge, `/month` and `Button CTA` text nodes end `unpaired` because the design states a wrapper
  and a text node where the page renders one element. The `unexplained` crop for
  `I2547:17601;2547:491` compares the design's 44×20 text box against the page's 70×30 pill, which is
  that seat and not a page fault. Building wrapper elements to make them pair would be building for
  the instrument.
- `unevaluable` at 487px on the mobile frame ("states no reflow rule … is evidence at the 375px it was
  drawn at") is the documented width trap, not an absence to act on.
- `/team` answers 21 `flow` departures against the Team design read from **the Figma REST API**, where
  this run's frames were read from the agent's MCP. `quality.comparison` warns against reading across
  sources; the control's claim is the pairing (54 of 54, `unpaired: 0`), which holds exactly.
- My first projection of `unexplained` read `row.boxW` and reported every box null. The field is
  `box: {x, y, w, h}` and every row carries it. Read the field index before projecting an answer.

## What the tools told me to change, and what I had to find another way

Told me, and I acted on it: every alignment in P1 and P2 (`flow`, with the design's own `align` and
`justify` beside it), the leading in P3 (`type`, naming the bound variable), the colours and spacings
of the whole section (`stated`, which named `bg-primary`, `bg-background`, `--muted-foreground`,
`--card-foreground`, `gap-4`, `gap-6`, `gap-3`, `gap-2`, `rounded-full` and, for the card tints and
the 12px radius, `unnamed` with the nearest token and its distance, which is how `bg-blue-500/10`,
`bg-teal-400/20` and `rounded-[12px]` were written), and the icon (`drawn`, which named
`lucide-react#ArrowUpRight` with its import line, and refused to name `Check` because 12 of 16 assets
in the region share that name — the refusal states its reason, and the exported SVG beside it is a
lucide check stroke, which is how it was confirmed).

Found another way: the invisible divider (a screenshot), the breakpoint (the frames govern 375–1439
and 1440–∞, so no breakpoint the project has is the one the design states; `xl` was chosen to match
the newsletter page and is a page decision the tools neither asked for nor checked), and the heading's
measure (I3).

## Suites to run

Nothing in `packages/` changed. The commits touch `apps/examples/design-playground` and `docs/`:

- `turbo run typecheck --filter=design-playground-example`
- `pnpm lint` / `pnpm format` over the two commits
- no changeset: the package is private.
