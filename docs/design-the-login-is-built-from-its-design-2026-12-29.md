# The login is built from its design

Ninth acceptance run of the design-pairing instrument, and the first on the completed keyless
contract: #1848 taught the skill to hand Figma MCP answers back, #1850 made `external_design_check`
accept them, #1851 guards that the skill only quotes values the code can answer. The page is
`/login` in `apps/examples/design-playground`, built from Figma `OeGlUQ32uOTCQS1uxqMzTL`,
**Login 1**, frames `3678:6002` (Device=Desktop, Mode=Light, 1440x780) and `3678:6001`
(Device=Mobile, Mode=Light, 375x700), both passed to `external_design_get` in one array.

Measured against `origin/main` at **d39f4e2e02** ("a check takes the document a get took", #1850).
`git rev-parse HEAD` answered `d39f4e2e0298ab39b293a30c4c2223a08e932f74`, which is
`origin/main` after `git fetch origin main`, so the branch needed no rebase; `git rebase
origin/main` was declined only because the working tree had the run's own edits in it. Every number
below was read off a live call against `http://localhost:3061/login`, in two headless authorised
pages at 1440x1000 and 375x900.

The **Mode=Dark** variants of both frames exist in the same component set and were **not built and
not measured**. They are out of this run's scope; the page renders in the light theme.

## Instrument or page?

**8 of 20 findings are the instrument talking about itself. 12 are about the page or the design.**

|                                                | FAQ (#1812) | Testimonials | Bento   | Footer | Hero    | this run    |
| ---------------------------------------------- | ----------- | ------------ | ------- | ------ | ------- | ----------- |
| findings, instrument / page                    | 13 / 8      | 11 / 10      | 8 / 10  | 8 / 11 | 7 / 13  | **8 / 12**  |
| page faults the instrument found and I closed  | 0           | 3            | 4       | 2      | 4       | **3**       |
| departures at the end, desktop + mobile        | 1           | 1            | 73      | 0      | 2 + 0   | **0 + 1**   |
| hints at an evidential width, at the end       | 0           | 40 + 40      | 40 + 40 | 0 + 0  | 67 + 56 | **8 + 14**  |
| `unserved` / `unanswered` on the final `get`   | 24 / 2      | 8 / 2        | 0 / 0   | 0 / 0  | 0 / 0   | **0 / 0**   |
| widths or heights written to close a departure | 0           | 0            | 0       | 0      | 0       | **0**       |
| design nodes seated, desktop / mobile          | —           | —            | —       | —      | 120/110 | **14 / 22** |

> **That last row compares two different doors and must not be read as a trend.** The Hero run
> predates #1850, so its check could not accept a `document` and read the design through the Figma
> REST API, which **expands instances**: 129 nodes. This run handed its MCP answers back, and the
> MCP returns **instances opaque**: 33 nodes. 120 of 129 and 14 of 33 are counts of different
> things, and seating did not collapse from 93% to 42% — the denominator changed meaning.
>
> `nodes`, `seated`, `missed` and `quality.score` are all door-dependent this way.
>
> **A first version of this note claimed `accounted` is not, and that was wrong.** It reads 54
> through both doors here, but an investigation established that equal totals cannot establish
> comparability: accounting units can coincide across different trees because several vector paths
> count as one graphic, while missing children, words, paint or render bounds all move them. The
> same MCP node keys produced **zero** accounting units from metadata alone and **two** once design
> context was supplied — so `accounted` depends on which answers were handed back, not only on which
> door answered.
>
> Instance expansion is also only one of five differences between the doors: a wrapper without
> bounds survives MCP parsing where REST promotes its children, MCP rounds geometry where REST keeps
> fractional coordinates, and REST excludes subtrees without render bounds where MCP reports those
> bounds unread.
>
> The two controls have read 0 of 54 and 54 of 54 in all six runs, which is evidence that they are
> stable in practice on this design — not proof that the field compares across doors in general.

**The brief predicted departures in channels earlier runs never saw, and that is not what
happened.** It chose a login screen because `control`, `stroke`, `radius`, `fill` and `effect` have
never produced a finding in five runs. After this run they still have not, and the reason is now
measured rather than guessed:

- the design states a fill, a stroke, a radius and a drop shadow on the card, and the page builds
  all four from the tokens the reader itself names (`--card`, `--border`, 12px, `shadow-xs`), so the
  two agree under names both sides use and **an agreement writes no hint** — that is the documented
  behaviour, not a gap;
- every node whose paint the project _cannot_ name exactly — the two social buttons, the two inputs,
  the checkbox — is **unpaired**, so the one place those channels had something to say was never
  read. Nine of 33 design nodes at desktop and eight of 30 at mobile are refused that way, with a
  clear top-scoring uncontested candidate sitting free (I2).

So the five channels are silent for two different reasons, one correct and one a seating failure,
and the run's value is that the two can now be told apart.

**The run's largest finding is not about the design tools at all.** The keyless contract instructs
the caller to hand `get_metadata`, `get_design_context` and `get_variable_defs` back verbatim as
`document`. In Code Mode the only way to carry those bytes into the sandbox is
`external_page_eval`, and **it clips every string at 200 characters and every array at 50 entries**,
silently. A 16 442-character `get_design_context` answer arrives as 201 characters and the design
tool reports `Invalid Character \`…\`` — which reads as a fault in the design. The first five calls
of this run read 2 design nodes out of 33 because of it (I1).

## Verdict, GOSPA and intervals at both widths

Final `external_design_check`, one region each, each paired from the tab at that region's own width:

```
3678:6002  Device=Desktop, Mode=Light                   verdict "unsettled"
  pairing  {read: "stored", revision: "362"}
  quality  {score: 0.7028603296352388, distance: 9.805609122037119, nodes: 33,
            seated: 14, kept: 14, localisation: 0.3056091220371193,
            missed: 19, invented: 0, fit: 0.9781707769973487, decided: 0.6213164721385022}
  departures 0   tentative 0   lost []   unpaired 19
  measured [375, 1440]   unserved []   transportCut 0   unexplained []   unsent []

3678:6001  Device=Mobile, Mode=Light                    verdict "broken"
  pairing  {read: "stored", revision: "363"}
  quality  {score: 0.8347850080530064, distance: 4.956449758409811, nodes: 30,
            seated: 22, kept: 22, localisation: 0.9564497584098103,
            missed: 8, invented: 0, fit: 0.9565250109813722, decided: 0.6060956409218199}
  departures 1   {flow 3678:6001 suspect "page"}
  tentative 0   lost []   unpaired 8
  measured [375, 1440]   unserved []   transportCut 0
  unexplained 4   unsent [{field: "pixels.pairs", total: 21, held: 20, left: 1, reach: "limit"}]
```

`intervals` on the final `external_design_get` (`limit: 60`, `repair: true`), one call per region
from the page at that region's own width:

```
3678:6002  governs 1440-end    width 1440  hints 8  {flow: 7, growth: 1}
                               unevaluable 0   unserved []   unanswered []   pending []
3678:6001  governs 375-1439    width 375   hints 14 {flow: 12, pad: 1, growth: 1}
                               unevaluable 0   unserved []   unanswered []   pending []
```

`measured` is reproducible. Two consecutive checks of the desktop region, the second pinned, with
nothing between them, answer byte-identically:

```
design_check(3678:6002)            rev 362  score 0.7028603296352388  seated 14  measured [375,1440]
design_check(3678:6002, pin: true) rev 362  score 0.7028603296352388  seated 14  measured [375,1440]
```

`served` answered `{readerFormat: 2, readerStatus: "current", designSource: "the Figma MCP the
agent holds", age: 0, read: "fresh"}` on **every** `external_design_get`, every
`external_design_check` and every `external_design_query` with `from: 'stated'` of this run, once
the document was carried whole. Nothing answered `the Figma REST API`, nothing answered `unreached`
after the first call, and `unevaluable` was `[]` on every `stated` and every `edges` query.

## What was built

`/login` renders the section as one dark full-bleed band with a huge translucent ring behind it at
desktop, and a white card centred in it: the Shadcn mark, a two-line title, two social buttons, a
rule-flanked "or sign in with", an email and a password field, a checked "Remember this device"
beside "Forgot Password?", a dark Sign in button, and a "Don't have an account? Create an account"
line. One file, `apps/examples/design-playground/src/routes/login.tsx`, 139 lines, of which 6 are
the two path strings the Logo export carries for its knocked-out `sh`.

Three assets were downloaded from the `get_design_context` links into
`apps/examples/design-playground/public/login/` and are used unmodified as `<img>`:
`google.svg` (16x16), `github.svg` (16x16) and `backdrop.svg`, which is the frame export of
`3448:9061` carrying `Ellipse 2783` as one path with `fill="white" fill-opacity="0.1"`.

Reused rather than rebuilt: `Button` from `@/components/ui/button` (`variant="outline"` is exactly
the design's social button — `border bg-background shadow-xs`, `h-9 px-4 py-2`, `rounded-md` = 8px,
`gap-2` = 8 — and `size="lg"` is the CTA's `h-10 rounded-md`), and `Checkbox` from `radix-ui`, which
`external_design_components` lists at `tier: "kit"` with the import line to write. Nothing was added
to any shared package.

**No width and no height is written in any class, bracket or `calc`.** A scan of the file for
`w-[`, `h-[`, `size-[`, `max-w-[`, `min-w-[` and `calc(` returns nothing. The numbers in the file
are:

- `width="40" height="40"` and `viewBox="0 0 40 40"` on the Logo `<svg>`, and `width="12"
  height="12"` on the check — each the intrinsic box its own export carries;
- `size-4` on the two social icons and `size-4` on the checkbox, which are the 16x16 the design
  states and the playground's own convention (`team.tsx:73`);
- `h-9` on the two `<input>`s. **This is the one place the file writes a box.** The design states
  `h: 36` fixed on the Input node, Figma draws the 1px stroke inside that 36 and CSS adds it, so
  padding plus line-height alone compute 38. `h-9` is the same 36 that `Button size="default"`
  carries for the social buttons the design draws beside them; it was chosen before any measurement,
  for consistency with the control the kit already has, and it is recorded here rather than hidden;
- `rounded-[12px]` on the card and `rounded-[4px]` on the checkbox — radii, not boxes. The project's
  `--radius` ladder gives 8 (`rounded-md`), 10 (`rounded-lg`) and 14 (`rounded-xl`), so 12 and 4 are
  one-off brackets in their component;
- `tracking-[-1px]` on the title and `ring-[3px]` on the focus ring.

Every place the design fixes a layout dimension is a relationship instead:

- the band is `px-4 py-8 lg:p-20`, which is the design's 16/32 at mobile and 80 at desktop, and the
  frame below it `lg:px-16` — 1440 - 160 - 128 = **1152**, and the page measures the wrapper at
  **1280x622 @80,80** against a stated 1280x620 @80,80;
- at mobile the card is `w-full` inside `px-4`, which is 375 - 32 = **343**, the design's own 343,
  and its content box is the card's `px-6` = **293** against a stated 295 (P4);
- the two 1px rules the design draws as 154.5-wide and 88-wide vectors state `sizing: {h: "fill"}`,
  so the page writes `h-px flex-1 bg-border` and lets the row divide what the text leaves;
- the two frames the desktop design states and the mobile design does not (`3448:8861`,
  `3448:8862`) are `contents lg:flex`, so at mobile they have no box at all and the card is a direct
  child of the band, which is the tree the mobile frame states (P2);
- the social buttons are `flex-col gap-3 lg:flex-row` with `w-full lg:flex-1`, which is the design's
  column at 375 and its row of two equal fills at 1440.

Measured against the frames, after the three page fixes below:

|           | design @1440     | page @1440           | design @375    | page @375      |
| --------- | ---------------- | -------------------- | -------------- | -------------- |
| root      | 1440x780 @0,0    | 1440x782 @0,0        | 375x700 @0,0   | 375x702 @0,0   |
| band      | 1440x780 @0,0    | 1440x782 @0,0        | 375x700 @0,0   | 375x702 @0,0   |
| frame     | 1280x620 @80,80  | 1280x622 @80,80      | —              | —              |
| card      | 524x620 @458,80  | 473.3x622 @483.4,80  | 343x636 @16,32 | 343x638 @16,32 |
| card body | 428x524 @506,128 | 375.3x524 @532.4,129 | 295x572 @40,64 | 293x572 @41,65 |
| title     | 428x32 @506,192  | 375.3x32 @532.4,193  | 295x32 @40,128 | 293x32 @41,129 |
| input     | 428x36 @506,402  | 375.3x36 @532.4,403  | 295x36 @40,360 | 293x36 @41,387 |
| CTA       | 428x40 @506,576  | 375.3x40 @532.4,577  | 295x40 @40,560 | 293x40 @41,561 |

`scrollWidth` equals `clientWidth` at 375 and at 1440, so nothing overflows the viewport. The
consistent +2 on every height and the -2 on every mobile width are P4. The -50.7 on every desktop
width is P3.

## Instrument — 8

### I1. `external_page_eval` clips every string at 200 characters and every array at 50 entries, so the keyless contract cannot be honoured through Code Mode without chunking. NEW, and the finding of the run.

The design skill says, of `document`:

> Pass all three answers verbatim, including prose, as `document` on every `external_design_get`,
> `external_design_check` and `external_design_query` with `from: 'stated'`.

Every design tool is a Code Mode capability, so the only door those bytes have into the sandbox is
`external_page_eval`. Measured, with the probe run verbatim:

```ts
external_page_eval({code: "return {a: 'x'.repeat(150), b: 'y'.repeat(199), c: 'z'.repeat(200),
                                   d: 'w'.repeat(201), arr: Array.from({length: 5}, () => 'q'.repeat(180))}"})
-> {a: 150, b: 199, c: 200, d: 201, dTail: "ww…", arr: [180,180,180,180,180]}
```

A 201-character string comes back 201 characters long and ends `…`: 200 characters kept and an
ellipsis appended. An array of 92 strings comes back as 50 of them joined with a `… 42 more`
marker. A value nested two levels below the result object is replaced outright:

```
{"desktop":{"meta":{"__conciv":"array","size":20,"preview":"Array(20)"}, …}}
```

What that does to the contract: `get_metadata` for `3678:6002` is 3 504 characters and
`get_design_context` is 16 442. Handed back the way the skill says, **both arrive as 201
characters.** The consequences, each measured:

- `external_design_query({from: 'stated'})` answered **`total: 2`** — the `<symbol>` line and the
  `main-content` line, which are the only two complete elements inside the first 200 characters of
  the metadata XML — against 33 once the document was carried whole;
- `external_design_get` answered `accounted: 0`, `unpaired: 4`, and one `setup` hint per region;
- the `unread` entry blamed the design:

  > `{"facts": ["text","fills","autoLayout"], "reason": "get_design_context answered code the parser
  > refused, so the design was read from get_metadata and get_variable_defs alone; the first thing it
  > refused is: Invalid Character \`…\`", "how": "unparsed", "detail": "Invalid Character \`…\`"}`

  The `…` in that message is the clip marker, not a character of the design. The design's text does
  contain one non-ASCII character — `’` in `Don’t have an account?` — and replacing it with `'`
  changed nothing, which is how it was ruled out;

- one `fom-dom` edge came back with `leftKey: "34…\n<symbol id="` — a design node whose key is a
  fragment of the truncated XML;
- `unreached` said `the design names 3678:6001 and the get_metadata answer the caller handed in
  states 3678:6002`, because only one of the two truncated metadata strings survived the sort.

The bisect that found it: ten syntactically varied JSX snippets under 200 characters all parsed;
the same shape padded to 4 097, 8 107, 12 085, 16 063, 20 092 and 30 088 characters all answered
`Invalid Character \`…\``, and `code.length` read **201 inside the sandbox** for every one of them.

**What would show this is not an instrument finding.** That the clip is in the design tools rather
than in `page_eval`. It is not: the design tools' own answers come back whole through the same
channel — the three `unread` reasons of this run are 950, 1 040 and 480 characters and every one of
them arrives complete, and the `growth` `why` quoted in I5 is 700. Only `external_page_eval`'s
result is clipped.

The workaround that made the run possible, and which every future run needs: write the six answers
to a file the dev server serves, chunk each into 200-character pieces grouped 40 to a key, fetch
them with `page_eval` and rejoin in the sandbox. Verified round-trip:
`[3504, 16442, 1679, 2918, 15926, 1597]` characters in, the same six lengths out, and
`JSON.parse` of the two variable tables answering 45 and 42 keys. **This is a defect of the Code
Mode page bridge and it is what an `instead` cannot close**, because `instead` names calls to make
and says nothing about how their answers get back in.

### I2. A design node whose top-scoring `fom-dom` candidate is free and uncontested is refused `unjoined`, and the seat is left empty. NEW.

`3448:8871`, the left social button, 208x36 in the design, at revision 361 with the card at the
design's own 524 so geometry was not in the way. Its eight `fom-dom` ballots, best first:

```
3Rz0nQ/U9Vf8Q   s=2.78  chosen=false  {structure:0, geometry:2.5148961840772386, label:0.26492611813503114, family:0, extent:0}
pDlPgg/tevFzA   s=2.109 chosen=false
yLZgsw/6-Cphg   s=1.487 chosen=false
1Mp72g/3Rz0nQ   s=1.413 chosen=false
pDlPgg/Q7wLYQ   s=1.369 chosen=false
U9Vf8Q/cR9C8w   s=1.331 chosen=false
```

`3Rz0nQ/U9Vf8Q` is the `<button>` the design node was built as — the right answer — it leads the
field by 0.67, nothing else took it, and the edge row reads:

```
3448:8871  orphan  refusedWhy "unjoined"  ecc=1.07
```

`references/rows.md` defines that: "`unjoined` means the node scored candidates and remained
unpaired with no top candidate taken by another node." So the word is accurate and the outcome is
still a free seat with a clear leader left empty. The same shape holds for `3448:8872` (ecc 1.09),
`3448:8878` (2.97), `3448:8879` (1.14) and `3448:8881` (3.75) at desktop, and for `3448:8057`
(1.40), `3448:8058` (2.04), `3448:8064` (0.92), `3448:8065` (1.24) and `3448:8067` (3.56) at mobile.

**What would show this is not an instrument finding.** That the page renders something the design
does not state at those nodes, so the refusal is earned. It does not hold: at mobile the design's
social button is 295x36 @40,209 and the page's `<button>` is 293x36 @41,209; the design states
`fills #ffffff / Outline/Background`, a 1px `#e5e7eb` inside stroke, radius 8, a
`0,1,2 #0000000d` drop shadow, `gap 8`, `px 16`, `py 0`, `align center`, `justify center`; the page
computes `rgb(255,255,255)`, `1px oklch(0.922 0 0)`, `8px`, `rgba(0,0,0,0.05) 0 1px 2px 0`,
`gap 8px`, `padding 0 16px`, centred both ways. Ten statements, ten agreements, one pixel of box
difference, and no seat.

These ten nodes are every surface in the design whose paint the project cannot name within one
delta E, and they are therefore the only nodes that could have produced a `stroke`, `radius`, `fill`
or `effect` finding. **This refusal is why the five channels this run was chosen for are empty.**

### I3. `refusedWhy: "unbuilt"` — "the page renders nothing the design node states" — on nodes whose page element carries every statement they make. NEW.

At desktop revision 353 the card and its two wrappers and its body were all refused:

```
3448:8864  orphan  refusedWhy "unbuilt"  {"eccentricity": 4.079849836295218}
3448:8863  orphan  refusedWhy "unbuilt"  {"eccentricity": 4.01061236614901}
3448:8862  orphan  refusedWhy "unbuilt"  {"eccentricity": 4.211688515541444}
3427:26759 orphan  refusedWhy "unbuilt"  {"eccentricity": 3.387658051196817}
3678:6002  orphan  refusedWhy "unbuilt"  {"eccentricity": 3.392730639491923}
```

`references/rows.md`: "`unbuilt` means the page renders nothing the design node states." But
`3448:8863` scored **eight** `fom-dom` ballots in that same revision, one of them the `<form>` it
was built as, and `from: 'stated'` states for it `fills [{color: "#ffffff", variable: "card",
named: {names: "token", token: "--card"}}]`, a 1px `#e5e7eb` inside stroke bound to `border`,
`radius 12` on all four corners named `rounded-[12px]`, a `0,1,2 #0000000d` drop shadow and
`padding 48` on all four sides. The page's `<form>` computes `oklch(1 0 0)`,
`1px oklch(0.922 0 0)`, `12px`, `rgba(0,0,0,0.05) 0px 1px 2px 0px` and `48px`.

**What would show this is not an instrument finding.** That "renders nothing it states" is written
when the edge cover finds nothing, a different question from whether ballots were cast. The
ballots were cast, in the same revision, for the right element, and the row's own documented
sentence is about the page. A reader handed `unbuilt` goes looking for code that does not exist.

### I4. A pair scored `equivalent` at 0.979 is filed `state: "lost"` with `runs: 0, missing: 1` in the revision that scored it. NEW.

Mobile revision 354, five rows, each with a `rightKey` and no `refusedWhy`:

```json
{
  "kind": "fom-dom",
  "leftKey": "3448:8049",
  "rightKey": "/S0QHjA/LJDhgQ/SbPFLA/-Ik_UQ/H1T9yw/5jIoHQ",
  "state": "lost",
  "runs": 0,
  "missing": 1,
  "relation": "equivalent",
  "confidence": 0.9794056039157243,
  "margin": 1,
  "reason": "vote",
  "reasonDetail": {"eccentricity": 3.104745462976698},
  "refusedWhy": null,
  "revision": "354"
}
```

and the same for `3448:8050` (0.9794), `3448:8060` (0.9531, `reason: "residue"`), `3448:8062`
(0.9531) and `3678:6001` (0.9787), each with a `fom-src` twin carrying the source place
(`src/routes/login.tsx:74:13` for the card). The page object is observed in that very revision:

```
/S0QHjA/LJDhgQ/SbPFLA/-Ik_UQ/H1T9yw/5jIoHQ   dom form w375 box=343x638@16,32 boxless=null
```

`references/rows.md` and the skill call `lost` "previous pairs the stabiliser still tracks", but
`runs: 0` says this pair ran in no revision at all, so it is not a previous pair; it is this run's
pair, filed as lost the moment it was made. `external_design_check` then reported all five in
**both** `lost` and `unpaired`, and counted them in `quality.missed: 13`.

**What would show this is not an instrument finding.** That a previous revision had paired them and
this one genuinely lost them. It does not: `runs: 0` is the row's own answer, and the two revisions
before it (351, 353) are desktop revisions under a different frame, which the store keeps apart.

### I5. The design root seats on the page's band, and the departure is then filed against the band with `suspect: "page"` for doing what the design states. Standing — the Hero run's I6, now with a departure attached.

The one departure of the final mobile check:

```json
{
  "kind": "flow",
  "target": {"model": "dom", "key": "/S0QHjA/LJDhgQ/SbPFLA"},
  "design": {"model": "fom", "key": "3678:6001"},
  "axis": "column",
  "wrap": "none",
  "align": "start",
  "justify": "start",
  "suspect": "page"
}
```

with the reading

```json
{
  "cause": {
    "kind": "flow",
    "states": {"align": "start", "axis": "column", "justify": "start", "wrap": "none"},
    "answer": {
      "answered": "scored",
      "verdict": "violated",
      "observed": "axis=column, wrap=none, align=center, justify=center"
    }
  },
  "weighs": {"weighed": "pixels", "pairs": 1, "pixels": 43666, "differing": 0},
  "place": {"placed": "source", "source": {"file": "src/routes/login.tsx", "line": 66, "column": 7, "component": "div"}}
}
```

`login.tsx:66` is the band — the page's counterpart of `3448:8044`, the design's `main-content`,
which states exactly `align: center, justify: center`. The design's root `3678:6001` seated on it
(`3678:6001 -> LJDhgQ/SbPFLA c=0.979`) and `3448:8044` is left `unbuilt` with `ecc=4.28`, while
`<main>`, which does state `column/start/start`, carries nothing. The same misseat produces the
`pad` reading beside it — `states {top: none, right: none, bottom: none, left: none}`,
`observed "32px"` — which is the band's own `py-8`, read on the root.

The desktop region does the same thing: `{kind: "flow", design: "3678:6002", target:
"LJDhgQ/SbPFLA", suspect: "page"}`, and `3427:26759` orphaned `unbuilt` with `ecc=3.4`.

**What would show this is not an instrument finding.** That the page gives the solve nothing to
tell the two apart. It gives it the fill: both elements are 375x702 @0,0, and only the inner one
paints `#030712`, which is what `3448:8044` states and `3678:6001` does not.

### I6. A `flow` departure whose pixel pass saw zero differing pixels sets `broken`. NEW, and the brief's proved-negative in a second shape.

> **Investigated after this run. The proved negative now holds for both values, on data rather than
> on two rows.** This finding prompted a check of whether `nothing` could be demoted where
> `undistinguished` could not: the genuine revision-286 fault carries `undistinguished`, so a
> demotion keyed on `nothing` alone looked safe.
>
> It is not. A scan of **11,110 findings across 139 revisions, 606 matching rows across 75
> revisions**, found **14 real and 10 silent** faults carrying `saw: "nothing"` — among them Bento
> revision 309 row 24166, a real width discrepancy. Rows 22261 and 22770 were confirmed still
> `undistinguished`.
>
> Both values carry real faults and silent ones alike, so no demotion keyed on pixel evidence can
> separate them. **No fix was written.** Three attempts now: two written and reverted, one not
> written because the evidence said not to, and this one not written because 606 rows said not to.
> A fourth needs a discriminator outside the pixel pass entirely.

The mobile departure of I5 carries `weighs: {weighed: "pixels", pairs: 1, pixels: 43666,
differing: 0}` and `pixels.saw: "nothing"`, and it is the only departure, and it is what takes the
region from `unsettled` to `broken`. The brief records the case where the evidence reads
`undistinguished` and the verdict still reads `broken`; here it reads **`nothing`** — 0 of 43 666
weighed pixels differ — and the verdict still reads `broken`. The genuine fault and the silent one
carry the same verdict, as recorded, and no fix was attempted.

The `growth` reading on the same region shows the design tools getting this right at the same
moment, which is why the contrast is worth recording: `3448:8049` states a fixed width where the
page fills, `discriminates: false`, `pixels.saw: "undistinguished"` with 629 of 51 114 differing,
and it answers `advisory` and is **no departure**.

### I7. The naming ladder reads `--radius` and not `--radius-md`, so a radius the project names exactly is reported as unnamed. NEW.

`from: 'stated'` on `3448:8871`, four corners, each:

```json
{"px": 8, "named": {"names": "unnamed",
  "why": "the design states border-radius off --radius, the nearest token the project has, so no
   token of the project names it, and the design binds this to radius/radius-8"}}
```

The playground declares `--radius: 0.625rem` and, in its `@theme inline` block,
`--radius-md: calc(var(--radius) - 2px)` — **exactly 8px**, written `rounded-md`, which is what the
page uses and what `Button` already carried. The ladder read the base variable and stopped. The same
`why` is answered for `3448:8884` and for every other radius-8 node of the design.

**What would show this is not an instrument finding.** That `--radius-md` is a derived value rather
than a token the project names. It is declared beside the others in `src/styles.css` and generates
a utility; `rounded-[12px]` on the card, which genuinely has no token, is named `utility
rounded-[12px]` by the same reader, so the reader can see the utility space.

### I8. GOSPA is bit-identical across page edits that changed what the page paints. Standing — the Hero run's I7, third run.

Mobile, across three edits — the social buttons' `py-2` to `py-0`, the card's `filter:
drop-shadow(0 1px 1px)` to `box-shadow: 0 1px 2px`, and the band's fill class renamed:

```
revision 354  score 0.7575116251229084   seated 17  missed 13
revision 355  score 0.7575116251229084   seated 17  missed 13   (after all three)
revision 358  score 0.7575116251229084   seated 17  missed 13   (after the backdrop repair, P1)
```

Sixteen identical digits across three edits, one of which — P1 — took the CTA's measured difference
from **16 158 of 16 248 pixels to 414**. Desktop moved by 1.06e-6 over the same edits
(0.7028592695476936 to 0.7028603296352388). The documented reason holds — GOSPA is over the seats a
pairing took and refused, and the seats did not change — and it remains the case that **GOSPA is not
a number to read a paint repair by**.

## Page or design — 12

### P1. The backdrop painted over the whole card, washing every dark pixel with 10% white. Page fault, found by `unexplained`, closed.

The design's `3448:9061` is the first child of `main-content` and sits behind everything. The page
had it as `<img className="absolute inset-0 size-full">` inside a `relative` band whose other
children were not positioned — and in CSS paint order a positioned element paints above every
non-positioned descendant's background, so the 10%-white ring painted over the card, the inputs and
the Sign in button. The page still _looked_ right, because white plus 10% white is white.

What gave it away was `unexplained`, on the CTA:

```json
{
  "design": {"model": "fom", "key": "3448:8884"},
  "box": {"x": 507, "y": 577, "w": 426, "h": 40},
  "pixels": 16248,
  "differing": 16158,
  "registered": {"put": "measured", "dx": -1, "dy": -1, "atZero": 222, "atOffset": 322},
  "expectedByChance": 0,
  "says": "honoured",
  "contradicts": [
    {"kind": "flow", "answer": {"verdict": "honoured", "observed": "axis=row, wrap=none, align=center, justify=center"}}
  ]
}
```

99.4% of the weighed pixels differing on the largest control of the page, and `says: "honoured"` —
the channel saying in its own words that something differs here that no statement describes. The
two crops it kept settle it on sight: the page's Sign in button is visibly lighter than the
design's. Closed with `lg:relative` on the content wrapper, which is the design's own paint order.
Measured after:

```
3448:8884   differing 414 of 16248   (was 16158)
```

and the seven other `unexplained` regions of that revision — `3448:8877` 5 153, `3448:8870` 1 375,
`3448:8865` 1 017, `3448:8873` 306, `3448:8880` 190 — fall to 0 at desktop and to four rows at
mobile. **This is the Hero run's P1 in a second shape, and the same channel caught it.**

### P2. Two wrapper boxes the mobile frame does not state cost mobile five seats. Page fault, found, closed.

The desktop frame states `3448:8861` and `3448:8862` between the band and the card; the mobile frame
states neither — its card is a direct child of `main-content`. The page rendered both as real boxes
at every width, so at 375 it offered the solve seven ancestor levels for the design's four, and the
four topmost design nodes were all refused:

```
3448:8050  orphan/unbuilt  ecc=5.03      3448:8049  orphan/unbuilt  ecc=4.36
3448:8044  orphan/unbuilt  ecc=4.28      3678:6001  orphan/unbuilt  ecc=4.27
```

Closed by giving both wrappers `contents lg:flex`, so below 1024 they generate no box and the page's
tree is the four levels the mobile frame states. Measured, the same page otherwise:

```
before   seated 17 of 30   missed 13   score 0.7575116251229084   hints 9    verdict "unsettled"
after    seated 22 of 30   missed  8   score 0.8347850080530064   hints 14   verdict "broken"
```

The same change at desktop was run first as a counterfactual and moved nothing — `display: contents`
against two real flex boxes gave a byte-identical 0.7028592695476936 and the same 19 orphans — so it
is a mobile fact and not a general one.

### P3. One number in this design is not derivable, the page refuses to write it, and that costs twelve desktop seats. Open, and this is the run's cost.

`3448:8862` states `boxW: 564` with `sizing: {h: "fixed"}`. Everything inside it follows: the card
is `flex` of 564 - 40 = **524**, its body is 524 - 96 = **428**, and the two social buttons are
fills of (428 - 12)/2 = **208**. Nothing in the design derives 564: the band's 1280 content box
minus `px-16` is 1152, and 564 is not a fraction, a sum or a remainder of it. The page writes no
width, so the card hugs its content — **473.3**, which is the max-content of the social-button row —
and every box inside it is 50.7px narrower than the design's.

The brief forbids writing a width, and the width was not written. The counterfactual was run to
price it, with `lg:w-[564px]` on that one node and nothing else changed:

```
without    form 473.3x622 @483.4,80   seated 14 of 33   missed 19   score 0.7028603296352388
           verdict "unsettled"   departures 0   hints 8  {flow: 7, growth: 1}
with       form 524x622   @458,80     seated 26 of 35   missed  9   score 0.8375289823088782
           verdict "broken"       departures 3   hints 18 {flow: 14, pad: 1, growth: 2, bleed: 1}
```

Twelve seats, ten hints and three departures ride on one bracket. The three departures it bought are
I5's `flow`, a `growth` on `3448:9061` (`states "fixed"`, `builds "fill"`, `discriminates: true`,
`authored {utility: "w-full"}`, suspect page) and P8's `bleed`. **The width is not in the shipped
page**, and this is the one finding of the run that the brief's own rule produced.

It is worth stating plainly what the two rules collide over. The design skill says a `growth`
departure is closed "at the padding, the gap or the children that length is a sum of" and never by
transcribing the length. On `3448:8862` there are no such terms: it holds one child, its padding is
20, and the 564 is the free parameter. A login card is an element whose measure is chosen and not
derived, and this vocabulary has no way to say so.

### P4. Figma's inside stroke and the CSS border box differ by one pixel a side, everywhere. Open.

Every box of the page is 2px taller than the design's and, at mobile, 2px narrower inside the card.
Figma keeps a frame's size and paints a 1px inside stroke within it; CSS with `box-sizing:
border-box` keeps the size only when a height is written, and the width of a child is reduced by the
parent's border. So the card is 343 wide in both (a width its parent gives it) and 638 tall against
636, and its content box is 293 against 295.

It is visible, measured, in the `unexplained` row for the mobile social row:

```
3448:8056  293x84 @41,209   differing 2167 of 20112   says "honoured"
```

and in the difference crop the check kept, which is the two buttons' borders drawn as two outlines
one pixel apart with the icon and the centred text shifted with them. The same cause gives
`3448:8063` 4 116 of 43 666.

Closing it means `box-sizing: content-box` on every bordered node, or writing `px-[23px]` where the
design says 24. Neither was done.

### P5. The card's shadow is blur 2 and `get_design_context` writes blur 1. Design-source disagreement, closed from `stated`.

`get_design_context` wrote the card as `drop-shadow-[0px_1px_1px_#0000000d]`, and wrote every other
surface of the same design as `shadow-[0px_1px_2px_0px_#0000000d]`. `get_variable_defs` names the
effect once — `shadow/xs: Effect(type: DROP_SHADOW, color: #0000000D, offset: (0, 1), radius: 2,
spread: 0)` — and `from: 'stated'` resolves the card to

```json
{"layer": "drop-shadow", "x": 0, "y": 1, "blur": 2, "spread": null, "color": "#0000000d", "alpha": 0.050980392156862744}
```

so the two MCP answers disagree with one another and the plugin's reader is the one that is right.
The page takes `shadow-xs`, which is Tailwind's `0 1px 2px 0 rgb(0 0 0 / 0.05)` to the digit. Worth
knowing: a page built from `get_design_context` alone would have the card's shadow wrong and nothing
would say so.

### P6. The social buttons carried the kit's `py-2` where the design states `py 0`. Page fault, found, closed.

`3448:8871` states `padding {top: 0, right: 16, bottom: 0, left: 16}` and `Button`'s default size is
`h-9 px-4 py-2`. The computed box is 36 tall either way, because `h-9` fixes it, so nothing moved;
`py-0` was written so the page states what the design states rather than arriving at the same box by
another route. Measured: no change to any box, and no change to GOSPA (I8).

### P7. The Logo is a 147x40 component clipped to its 40x40 disc, and two of its glyphs are knocked out white. Project finding, standing — the Hero run's P6.

The Logo instance is 40x40 in both frames and `get_design_context` renders it with `size-[40px]` over
a 147x40 export whose `preserveAspectRatio` is `none`. The export's own bytes say what the design
actually shows there: a `<circle cx="20" cy="20" r="20" fill="#030712"/>` and twelve `<path>`s, of
which **the first two are `fill="white"`** — the `s` at x 20.8–29.3 and the `h` at x 30.6–39.9, both
inside the disc — and the other ten start at x 44.7 and are clipped away. The page draws a
`viewBox="0 0 40 40"` svg holding the circle and those two paths verbatim, `fill-primary` on the
circle and `fill-background` on the glyphs, and ships the knockout correct on the first build.

### P8. The backdrop frame runs 6px past the bottom of the frame it sits in. Design finding, named by the instrument.

Under the P3 counterfactual, where the backdrop seats at all:

```json
{"kind": "bleed", "design": {"model": "fom", "key": "3448:9061"},
 "frame": {"model": "dom", "key": "/S0QHjA/LJDhgQ/SbPFLA"}, "edge": "block", "to": "viewport",
 "why": "the design runs past the bottom of the root frame it sits in, by a measure this finding
  does not repeat", "suspect": "design"}
```

`get_metadata` gives it `width="1440" height="786"` inside a 780-tall `main-content`, centred at
`top: calc(50% + 3px)`, so it overhangs 3px at each end. The page renders it `absolute inset-0
size-full`, which is the band's extent and not the design's, because 786 is a height. The design's
own `clipsContent` hides the overhang, so nothing is visible either way; the instrument named the
side correctly without being asked.

### P9. The rules are fills, and their colour is the one the project cannot name. Page finding, open.

`3448:8874` and `3448:8876` state `kind: "vector"`, `boxW: 155`, `boxH: 1` and
`sizing: {h: "fill"}`, so the 154.5 and 88 in the exports are what the row left them and not lengths
to write. The page draws `<div className="h-px flex-1 bg-border" />`. The pixels then disagree
almost entirely:

```
3448:8060  88x2 @41,326   differing 174 of 176   says "unstated"
3448:8874  154x2          differing 307 of 308   says "unstated"
registered {"put": "unread", "reason": "one of the two crops of this pair carries no edge of its
 own, so nothing in them states whether they were cut of the same thing, and an offset of zero here
 would claim they agree where nothing was read"}
```

The cause is P11: the design paints `#e5e7eb` and `--border` is `oklch(0.922 0 0)`, 2.1 delta E
apart, which on a 1px line is every pixel of it. `says: "unstated"` is correct — the nodes are
unpaired at desktop, so no statement was read over them — and the `registered` sentence is the tool
declining to claim a registration it could not make on a one-pixel crop, which is the right answer.

### P10. `#e5e7eb` has no token within one delta E, and none was invented. Design finding, standing.

```
"named": {"names": "unnamed", "why": "the design binds border-color to a variable, so the two were
 compared at 3.5 delta E rather than 1 and they are apart by more than one notation of one token;
 the design states #e5e7eb for border-color and the page was not read for border-color, so neither a
 departure nor an agreement is established here; the project names no color token within 1 delta E
 of #e5e7eb, the nearest it names being --border at 2.1 delta E, so there are two steps that close
 it: a color token of #e5e7eb the theme does not name yet, or the design taking --border, which sits
 within one notation of #e5e7eb and renames the value rather than repainting it"}
```

The token set is closed, so no token was added and the page renders `--border`. Note the second
clause — "the page was not read for border-color" — which is the Footer run's I8 recurring: it
recurs here only because `3448:8871` is unpaired (I2), and on `3448:8863`, which _is_ paired, the
same `#e5e7eb` reads as `{"names": "token", "token": "--border", "authored": "var(--border)",
"binds": "border"}` with no departure. #1841 holds wherever a seat was taken.

### P11. What the design states and the project names, in full. No token was invented.

`get_variable_defs` answered **43 names for the desktop frame and 42 for the mobile one, every one
with a value**, including the two earlier runs reported as unnamed:
`"Other colors/white/white-10": "#ffffff1a"` and `"border": "#e5e7eb"`. The run used:
`card` → `--card`, `border`/`input`/`Outline/Border` → `--border`, `muted-foreground` →
`--muted-foreground`, `primary`/`Other colors/grey/primary`/`Default/Background`/`Ghost/Content`/
`Outline/Content`/`card-foreground` → `--primary` and `--foreground` (the reader names `#030712`
`bg-foreground` at 0.006 delta E), `Default/Content` `#f9fafb` → `--primary-foreground`,
`background`/`Outline/Background` → `--background`, `shadow/xs` → `shadow-xs`, and the padding
scale `0/2/4/6/8/12/16/20/24/32/48/64/80` → the project's own `--spacing` multiples. The only
literal in the file is inside `backdrop.svg`, which is the design's own export.

### P12. The Dark variants are out of scope. Stated, not hidden.

Both frames belong to a component set with a Mode=Dark variant. The page is built in the light theme
and was never measured against them. The playground's `styles.css` carries a `.dark` block, so the
dark work is a theme toggle and a second pair of checks rather than a rebuild.

## The two controls, on this commit

Both were run against **d39f4e2e02**, with the Team Section design
`https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/Shadcn-Space?node-id=2683-1097`, by navigating
the same 1440px tab with `external_tanstack_navigate`, calling
`external_design_get({design, page: null, region: null, document: null, limit: 200})` and counting
with `external_design_query({from: 'edges', route, design, where: 'kind == "fom-dom"', limit: 200})`.

**Negative control — Team design against `/about-us`: 0 of 54 accounted, 0 seated. No regression.**

```
route      /about-us
edges      total 66   states {orphan: 66}   unevaluable []
accounted  54         states {unmatched: 54}
unpaired   66
regions    [{region: "2683:1097", verdict: "unsettled"}]
intervals  width 1440 -> 1 hint, kind "setup"; 16 further widths -> 0 hints each
unsent     []
```

Every one of the 66 `fom-dom` edges is `orphan` and `unevaluable` is empty, so the count establishes
itself. **Nothing above zero. The maintainer's verified zero holds.**

**Positive control — the same design against `/team`: 54 of 54 on-page, 70 of 70 edges matched.**

```
route      /team
edges      total 70   states {matched: 70}   unevaluable []
accounted  54         states {on-page: 54}
unpaired   0
regions    [{region: "2683:1097", verdict: "done"}]
intervals  width 1440 -> 44 hints; 8 further widths -> 0 hints each
```

`verdict: "done"` on the first call, no repair and no second `get`. Both denominators reproduce the
Footer and Hero runs exactly — 66 edge rows on `/about-us` and 70 on `/team` for one 54-node design.

**And #1837 was exercised directly.** A `where` over a column `edges` does not carry fails by name:

```
external_design_query({from: 'edges', route: '/team', …, where: 'fomKey == "2683:1097"'})
  -> unknown column "fomKey" in where for edges. Available columns are kind, leftObject,
     rightObject, leftKey, rightKey, state, runs, missing, relation, confidence, margin, reason,
     reasonDetail, movedFrom, movedWhy, coverId, coverLevel, refusedTests, refusedConfidence,
     refusedMargin, refusedWhy, seq, revision, at.
```

## What the completed keyless contract did, measured

- **#1848 / #1850 / #1851, the document hand-off — HELD, once the bytes arrive.** `served.designSource`
  answered `the Figma MCP the agent holds` on every `external_design_get`, every
  `external_design_check` and every `external_design_query from: 'stated'` of the run. Nothing fell
  back to the REST door and no 403 appeared anywhere. `from: 'stated'` named every fill, stroke,
  radius, effect, auto-layout rule and bound variable of 33 desktop and 30 mobile nodes with
  `unevaluable: []`, which is the whole of what the five earlier runs went to the REST API for.
- **The denial the five earlier runs filed does not exist on this path.** `get_variable_defs`
  answered 43 and 42 named variables directly, including `border: #e5e7eb` and
  `Other colors/white/white-10: #ffffff1a`. There is no `unread` entry about `file_variables:read`
  anywhere in this run.
- **Three `unread` entries remain, and all three are honest statements about the MCP, not defects.**
  `{facts: [opacity, reflow, constraints, ink], how: "uncarried"}` — `get_design_context` writes no
  utility for them; `{facts: [tokens], how: "uncarried"}` — the defs table is flat, with no
  collection, scope or owning node; and `{facts: [sizing], how: "unspoken"}`, which names the nine
  nodes it affects: `3448:9062, 3448:8866, 3448:8875, 3448:8881, 3448:8882, 3448:8883, 3501:898,
  3501:901, 3501:902`, "it wrote one for 24 of the 33 nodes of this design and none for the other
  9". None of the three carries an `instead`, which is correct: no further call closes them.
- **#1832 / `measured` — HELD.** Two consecutive checks, the second pinned, answer byte-identical
  `score`, `seated`, `measured` and `departures`.
- **#1816, pairs read outward from the design root — HELD.** `invented: 0` on every check of both
  regions at every revision of the run.
- **#1815, the narrow frame measured at its own width — HELD.** 375 is in `measured` on every call,
  including the first against an empty `/login`.
- **#1819, a query says which frame its rows are of — HELD.** Every `edges` and `stated` answer
  carried `design: {file: "OeGlUQ32uOTCQS1uxqMzTL", node: …}` with `unasked: [{node: <the other
  frame>}]`.
- **#1839, a refusal names who contested it — HELD.** Every `contested` orphan carries `contestedBy`
  with the candidate key, the design node that took it and `"reason": "vote"` or `"carried"`;
  measured on `3448:8882`, `3501:901`, `3448:8068`, `3501:1078` and `3448:9062`.
- **#1837, a `where` over a column the source cannot carry fails by name — HELD.** Quoted above.
- **#1842, a score that moves on an unedited page says what was measured — NOT EXERCISED.** The
  score did not move on an unedited page; it also did not move on an edited one, which is I8.
- **#1831, a departure with nothing to attribute says undecided — NOT EXERCISED.** No `escape`
  departure occurred, because no `escape` hint was written at all (I2).

## What I would fix first

1. **I1.** `external_page_eval` clips strings at 200 characters and arrays at 50 entries without
   saying so, and the documented keyless contract runs through it. Until that is fixed or the skill
   tells callers to chunk, every run that follows the skill literally reads two design nodes and is
   told the design has an invalid character in it. The cheapest repair is in the message rather than
   the bridge: a clipped value should say it was clipped.
2. **I2.** Ten design nodes across the two frames — every painted control of this screen — are
   refused `unjoined` with their correct page element leading the ballot by a clear margin and taken
   by nobody. This is the whole reason the `control`, `stroke`, `radius`, `fill` and `effect`
   channels are still unexercised after six runs, and no page change reaches it: at mobile the
   geometry is exact to one pixel and ten of the design's statements agree with the page's computed
   style.
3. **I3 and I4 together.** A node with eight ballots is refused `unbuilt`, whose documented sentence
   is that the page renders nothing it states; a pair scored `equivalent` at 0.979 in this revision
   is filed `lost` with `runs: 0`. Both send a reader to look for the wrong thing, and both are one
   word away from being readable.
4. **I5.** The design root takes the band's seat at both widths, the band's own node is left
   `unbuilt`, and the only departure of the mobile region is then filed against the band for doing
   what the design states for it. The fill tells the two apart and the solve does not use it.

## The calls, in order

1. `git fetch origin main`; `git rev-parse HEAD` answered **d39f4e2e0298ab39b293a30c4c2223a08e932f74**,
   which is `origin/main`, so no rebase was needed.
2. `TURBO_CONCURRENCY=70% pnpm exec turbo run dev --filter=design-playground-example -- --port 3061`;
   `node node_modules/@conciv/cli/dist/bin.js auth link http://localhost:3061/login --json` from the
   host directory; a Playwright persistent profile at `/tmp/login-run/profile` holding two pages at
   1440x1000 and 375x900. Authorised first time. **The two tabs came back from `list_tabs` in the
   reverse of the order they were opened, again**, and only one of them was listed on the first
   call, so `innerWidth` was read in each before either was trusted.
3. **Six Figma MCP calls**: `create_session`, then `get_metadata`, `get_design_context` and
   `get_variable_defs` for each of the two frames — every call `instead` names, for every frame,
   made before the first design read. Two screenshots came back with the design contexts and were
   used as the visual target.
4. `external_design_get` with both URLs and the six answers as `document` → two design nodes, one
   `setup` hint per region, and an `unread` entry blaming the design (I1).
5. The I1 bisect: ten shape probes, seven size probes, the `’` counterfactual, and the
   200-character / 50-entry measurement.
6. The chunked document file, verified round-trip, then `external_design_get` with both frames in
   one array → 50 `accounted` rows, 24 `on-page`, both bands governed.
7. Build, then `external_design_get({repair: true})` and `external_design_check` per region, from
   the tab at that region's own width, across revisions 345–363.
8. Four counterfactuals, each run rather than assumed: `display: contents` against real boxes at
   desktop (no change), `lg:w-[564px]` at desktop (P3, reverted), `display: contents` at mobile
   (P2, kept), and the backdrop's paint order (P1, kept).
9. `from: 'edges'`, `from: 'ballots'`, `from: 'culled'`, `from: 'observations'`, `from: 'unexplained'`
   and `from: 'runs'` for I2–I5, counted by key presence and with `unevaluable` checked empty on
   every one.
10. The two controls: `external_tanstack_navigate` to `/about-us`, `external_design_get` and
    `from: 'edges'` on `2683:1097`, then the same for `/team`, then back to `/login`; plus the #1837
    typo check.
11. `page_screenshot` at both widths, four crop pairs read off the check's own image store, and a
    headless Playwright pass at 1440x1000 and 375x900 that confirmed the red outlines in the
    `page_screenshot` images are the plugin's overlay and not the page.
