# /team, built from its design

A clean-room run of the design plugin against
`https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/Shadcn-Space?node-id=2683-1097` (Team Section)
and a new `/team` route in `apps/examples/design-playground`. Nothing about the design was read
except through `external_design_get`, `external_design_query`, `external_design_check` and
`external_design_components`. The Figma REST API was not called by hand, the
`plugin:figma:figma` MCP tools were not called at all, and no asset was downloaded. Every number
below came back from a live call on this branch.

## The page

`apps/examples/design-playground/src/routes/team.tsx`, new. Built from `accounted` for the tree,
`external_design_query from: 'stated'` for every length, colour and type statement, and
`from: 'drawn'` for the artwork. It reuses the project's own `Badge` and `lucide-react`'s `Globe`;
the LinkedIn mark is inlined from the SVG `drawn` answered, because `lucide-react@1.73.0` exports no
`Linkedin` (the catalog was right to answer `local: null` there, and right to answer `Globe` for the
globe).

What the design states and what the page was built to, at 1440px:

| design node             | design states                             | page builds                            |
| ----------------------- | ----------------------------------------- | -------------------------------------- |
| `2652:3040` banner      | column, gap 64, padding 96/80             | `gap-16 px-20 py-24`                   |
| `2682:18887` badge      | 58 x 28, radius 999, border 1px `#e5e7eb` | `Badge variant="outline" px-3 py-1`    |
| `2785:1712` headline    | 524 x 96, 48px/48, tracking -1, centre    | `w-[524px] text-5xl tracking-[-1px]`   |
| `2652:3098` card row    | row, gap 24, 4 x 270 inside 1152          | `flex gap-6` + `flex-1`                |
| `2652:3099` card        | column, gap 24, 270 x 468                 | `flex flex-1 flex-col gap-6`           |
| `2652:3104` name        | 24px/32, weight 500, tracking -1          | `text-2xl font-medium tracking-[-1px]` |
| `2652:3105` role        | 14px/20, weight 400, `#4b5563`            | `text-sm text-muted-foreground`        |
| `2662:1011` icon anchor | hug, padding 8, radius 999                | `rounded-full p-2`                     |
| `I2662:1011;…` icon     | 16 x 16, stroke 0.8333, `#030712`         | `size-4` + `strokeWidth={1.25}`        |

The four avatars are the one thing the page does not carry: see finding 4.

## The verdict

`external_design_get` on the design, then `external_design_check` on region `2683:1097`, both in one
program, `limit: 40`:

```
verdict      broken
departures   7      (1 type, 4 growth, 2 escape)
readings     17     (16 carried, 1 left)
unexplained  14     (2 "unscored" at 21304 and 16184 differing pixels, 12 "unstated" at 54-123)
unpaired     0
accounted    54, every row state "on-page", 24 units
declared     4, all "corroborated"
hints        43
measured     1440, 527, 717, 769, 825, 859, 886, 916, 973, 1021
unserved     []
unanswered   []
intervals    10, all 10 unevaluable
pairing      {read: "stored", revision: "164", age: 3767}
unsent       readings 16/+1, readings.seen 40/+3, pixels.pairs 40/+26
```

The first check of the page answered 24 departures. Seventeen of them named a utility outright, and
acting on them is what moved the verdict:

- 16 `growth` on the eight icon anchors — `{axis: "width"/"height", states: "hug", builds: "fixed",
  authored: {authored: "utility", utility: "size-8"}}`. Replacing `size-8` with `p-2` closed all 16.
- 1 `radius` on `2652:3125` — `{corners: {utility: "rounded-full"}}`. Replacing `rounded-[135px]`
  with `rounded-full` closed it.

That is the instrument working, and it is the most useful thing it did all run. The seven that
remain are:

- 1 `type` on the badge text — finding 8, not closable from the page.
- 4 `growth` on the avatar frames, `{axis: "width", states: "fixed", builds: "fill"}`. The design
  states 270 as a length fixed at the node; the page fills what its `flex-1` card leaves it. The
  departure itself says it "hands over no instruction to fix the length", and writing 270px onto a
  child of a 270px card is the hand-sizing `AGENTS.md` forbids. Left as it is.
- 2 `escape` on `2652:3113` — finding 9, a number nothing draws.

Of the 14 `unexplained`, the two large ones (21304 and 16184 differing pixels, both `says:
"unscored"`) are avatar frames and are finding 4. The other twelve are 54-123 pixels each on icon
paths, every one `says: "unstated"`.

## Where the tools left me guessing

### 1. The skill's "No page to call in" section is right, and it worked

Recording this first because it is what the previous run burned five minutes on. Reading
`SKILL.md` before anything else, the sequence it gives — `list_tabs`, then no tab on my worktree, then
`docs/agents/dev-server.md` for the server, then `node node_modules/@conciv/cli/dist/bin.js auth link
http://localhost:3031/team --json` from the host's own directory, then a persistent-profile
Playwright holder — got from nothing to

```
{"tab":"tab_7f478742-0de1-46a6-8ef5-2ea16d86d423","state":"visible","branch":"feat/the-team-section-is-built-from-its-design",
 "root":"/Users/omri/.herdr/worktrees/aidx/feat-team-section-built/apps/examples/design-playground","href":"http://localhost:3031/team"}
```

in about three minutes and one wrong call, and that call was wrong because I ran the CLI path from
the repo root, which the section explicitly warns against. Both the "from the host's own directory"
note and the `pnpm exec conciv` warning earned their place. Nothing in that section needs changing.

### 2. `accounted` answers `unchecked` on every row of an unbuilt page, and the skill tells you to

act on `unmatched`

`SKILL.md`, "A region that pairs to nothing", step 2: "Build the `unmatched` rows: of the four states
(`on-page`, `covered`, `unmatched`, `unchecked`) that is the only one that is work."

Measured on the empty `/team`, `external_design_get({design, page: null, region: null, document: null,
limit: 60})`:

```
accounted  54 rows, state: {unchecked: 54}
unpaired   0
hints      1
```

Zero `unmatched`. And `references/absences.md` line 22 says of `unchecked`: "nothing was established
at all. It claims nothing whatever: an inventory full of `unchecked` is a statement about this tool
and never evidence that a page is empty."

So the state the skill's procedure tells you to act on is one an unbuilt page does not answer, and
the state it does answer is one the reference says claims nothing. The one hint was the honest
answer — `{kind: "setup", need: "page", run: "no call changes this one: the page renders no
counterpart of the region, so build one…"}` — but the inventory a reader was sent to is unusable as
written.

Worked around: the rows still carry `key`, `name`, `role`, `parent` and `units`, so I rebuilt the
tree from those and ignored `state`. That worked completely. The fix is probably one sentence in
`SKILL.md` saying so.

### 3. `external_design_query` answers its rows in `results`

`references/rows.md` is titled "The columns external_design_query answers" and says "One row per
node of that frame" in every section; the tool description says "Every row of one answer is ordered
totally". The field is `results`:

```
Object.keys(answer)  ["results","total","next","unevaluable","unread","design","served","unreached"]
```

One wasted call, reading `q.rows?.length` as `undefined` beside `total: 66`.

### 4. `drawn` cannot hand over an image fill as an image

The headline finding of this run. The four avatars are the whole visual weight of the section and
the page does not carry them.

`external_design_query from: 'stated'` reads each avatar as two paint layers:

```
2652:3101  fills [{color: "#4928fd", alpha: 1, layer: "solid", named: {names: "unnamed", why: "… the step that
                    states #4928fd here is a color token of #4928fd the theme does not name yet"}},
                  {layer: "image", source: "480d8c6a041d54a46ffeec29fd85d3ba750b8b91", fit: "none", repeat: false}]
```

So the design states a photograph, and names its `imageRef`. `references/rows.md` on `drawn` says
exactly what should happen next: "`url` carries a link in `url`, with `expires` saying in words how
long Figma serves it for and `reason` saying why it is a link and not markup, which is what the
original behind an image fill is, resolved through `/v1/files/:key/images` against the `imageRef` the
design states".

`external_design_query from: 'drawn'` answers 12 rows and not one of them is that. Each avatar comes
back as its enclosing frame, `draws: "vector"`, with:

```
2652:3100  obtains {obtains: "svg", bytes: 2198592, …}
2652:3112  obtains {obtains: "svg", bytes: 2010944, …}
2652:3124  obtains {obtains: "svg", bytes: 1181269, …}
2652:3136  obtains {obtains: "svg", bytes: 2220679, …}
```

Those are Figma's renders of the frame with the photograph embedded as
`xlink:href="data:image/png;base64,…"` — measured, `svg.includes('base64')` is `true` and
`svg.length` is `2198592`. No row carries `url`, no row carries `unobtained`, and the `image` fill
`stated` reported is never addressed by a row of its own, because a row of `drawn` "is one graphic
unit and never a fragment of one, which is the same unit `accounted` counts" — and the unit here is
the frame, whose `draws` is `vector`.

A 2.2 MB base64 string cannot be written into a route file, and finding 5 is why it cannot leave the
sandbox either. So there is no route from the tools to those four pictures.

Worked around, and it is a real workaround rather than a fix: stripping the base64 inside the
sandbox (`svg.replace(/base64,[A-Za-z0-9+/=]+/g, 'base64,<CUT>')`) leaves the path data, which is
small and is the mask geometry:

```
2652:3100  two stacked 270x168 blocks: M0 62.1503C0 27.8256 26.9565 0 60.2091 0H209.791C243.043 0 270 27.8256
           270 62.1503V105.85C270 140.174 243.043 168 209.791 168H60.2091C26.9565 168 0 140.174 0 105.85V62.1503Z
2652:3112  arch: M0 135C0 60.4415 60.4416 0 135 0C209.558 0 270 60.4416 270 135V335.7H0V135Z
2652:3124  capsule: <rect width="270" height="336" rx="135"/>
2652:3136  three stacked 270x112 blocks, radius 60.2091 x 41.4335
```

The page draws those four shapes at those four radii in the solid colour the design states under
each photograph. The structure, the geometry and the palette are the design's; the photographs are
absent. `external_design_check` reports their absence accurately — `media` weighed 30240 pixels with
21304 differing, and the four avatar `pixels.pairs` are the four largest differences in the answer —
so nothing here is hidden. It is just not buildable from these tools.

### 5. `page_eval` truncates to ~200 characters and says nothing

Independent reproduction of the previous run's finding 1, measured here:

```ts
await external_page_eval({code: '"x".repeat(5000).length + ":" + "y".repeat(5000)'})
// JSON.stringify(result).length  214
// JSON.stringify(result).slice(-40)  'yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy…"}'
```

`5000:` arrives, proving the page computed the whole string, and then roughly two hundred `y`s and a
`…` (U+2026). Nothing in the answer says it was cut. `external_design_check` has `unsent` for
exactly this and names what it held, what it left and the route to the rest; `page_eval` answers a
string that is not the string.

This is what closes off finding 4: `page_eval` is the only way bytes leave the Code Mode sandbox,
`discover_tools` with an empty `toolNames` lists no file-read or file-write capability in any
namespace, and so a 2.2 MB asset the tools can see is one no caller can put anywhere.

### 6. `design_components` does not list this project's components, and `unresolved` is empty

`SKILL.md` says to call `external_design_components({limit: 30})` "before writing any component". It
answered:

```
components  [["kit","HeadContent",null,"import {HeadContent} from '@tanstack/react-router'",1],
             ["kit","Scripts",null,"import {Scripts} from '@tanstack/react-router'",1],
             ["kit","StartClient",null,"import {StartClient} from '@tanstack/react-start/client'",1],
             ["kit","StrictMode",null,"import {StrictMode} from 'react'",1]]
rest        0
unresolved  []
obtain      {state: "established", shared: {destination: "@/components/ui", …}}
```

Four components, all framework plumbing nobody builds a page from, `rest: 0` so nothing was cut by
the limit, and `unresolved: []` so nothing failed to resolve either.

The project declares `Badge`, `Button`, `Card` and `Separator` in
`apps/examples/design-playground/src/components/ui/`, and they are in live use:

```
src/routes/pricing-02.tsx:3:import {Badge} from '@/components/ui/badge'
src/routes/pricing-02.tsx:4:import {Button} from '@/components/ui/button'
src/routes/pricing-02.tsx:5:import {Card} from '@/components/ui/card'
src/routes/pricing-02.tsx:6:import {Separator} from '@/components/ui/separator'
```

The tool's own description says the app tier is "every import the bundler resolves inside the
project, through a path or an alias alike". Two routes import four components through that alias and
none of them is listed, in either tier, with `unresolved` empty. Meanwhile the same answer's
`obtain.shared.destination` is `@/components/ui` — the folder holding the four it did not list,
quoting `components.json aliases.ui = @/components/ui` as its evidence for the path.

So the one call the skill makes a precondition of writing a component answered that this project has
no components of its own, and pointed at the directory where they are.

Worked around by reading `src/components/ui/` myself. `Badge`'s `outline` variant is
`border-border text-foreground` over a `rounded-full border px-2 py-0.5 text-xs` base, which is the
design's badge once `px-3 py-1 text-sm` are passed, so the page uses the project's component rather
than markup of its own. Followed literally, the catalog would have had me write a second badge.

### 7. `seeds` says the routes name no component it knows

```
seeds {mode: "uniform", source: null, routes: [],
       unseeded: "the routes this project states name no component this catalog knows"}
```

Five file-based routes, `@conciv/plugin-tanstack` loaded, `tanstack_route_manifest` available in the
same namespace listing. So `role` is `null` on all four rows and the page/part split the
description promises never happens. Reproduces the previous run's finding 11 unchanged.

### 8. The face probe calls a loaded font unloaded, and `check()` disagrees with it

The one `type` departure that survives:

```
{kind: "type", design: {model: "fom", key: "I2682:18887;2547:739"},
 typeface: {states: {family: "Google Sans", style: "Regular"},
            asks: {renders: "family", family: "Google Sans"},
            draws: {drew: "unread", why: "this document declares a face for Google Sans that it has not
                    finished loading, so which face drew here is not settled and no face is named as absent:
                    a width measured now would read a face that is on its way as one that is not there"}}}
```

Measured on the same page at the same moment:

```
document.fonts.status                              "loaded"
document.fonts.check("400 14px 'Google Sans'")     true
document.fonts.check("500 24px 'Google Sans'")     true
[...document.fonts].map(f => f.family+"/"+f.weight+"/"+f.status)
                                                   "Google Sans/400/unloaded,Google Sans/400/unloaded,…"
```

The previous run found a version of this where the probe asked for the upright face of an
italic-only webfont. This is a different mechanism and a worse one: `check()` answers `true` for the
exact family and weight the design names, and the departure fires anyway, so the probe is reading
`FontFace.status` — which stays `unloaded` for a face the browser never had to fetch — rather than
asking `check()`. `--font-sans` is `'Google Sans'` and the whole page is set in it, so this is not a
reading any page in this project can close.

### 9. A node's stated radius disagrees with the same node's drawn geometry

`stated` on `2652:3113`, Ana Belić's avatar:

```
radius {top-left: {px: 899.0999145507812, named: {names: "utility", className: "rounded-full"}},
        top-right: {px: 899.0999145507812, …},
        bottom-right: {px: 0, named: {names: "unnamed", why: "the design states border-radius off --radius, the
                       nearest token the project has, so no token of the project names it"}},
        bottom-left: {px: 0, …}}
```

`drawn` on its parent, same design, same call sequence:

```
<path d="M0 135C0 60.4415 60.4416 0 135 0C209.558 0 270 60.4416 270 135V335.7H0V135Z" fill="#FFAF68"/>
```

That is a 135px arc, not an 899px one. 899.1 is Figma's corner-smoothing number; 135 is what the
file draws and what the exported picture the check compares against shows. The check then raises two
`escape` departures against the number nothing draws:

```
{kind: "escape", property: "border-top-left-radius", design: {key: "2652:3113"},
 states: {authored: "nothing-nameable"}, built: {authored: "nothing-nameable"}, read: null, departure: null,
 why: "the project names radius with --radius, the nearest of them further from the 899.0999145507812px the
       design states than one step of the scale it belongs to, so no token of the project names it"}
```

The page builds `rounded-t-[135px]`, which matches the drawing. Both `escape` departures stand, both
with `departure: null` and `read: null`, so the answer is at least honest that it established no
difference — but it is asking for a radius six and a half times the one its own asset answers, and a
reader who follows `stated` over `drawn` draws the wrong shape. Note the contrast with `2652:3125`,
where the check named `corners: {utility: "rounded-full"}` and was right, and the page changed to
match.

### 10. `declared` reads 4 while the route file carries no stamp

```
declared [{says: "corroborated", design: "2682:18885", node: "/S0QHjA/4PCfgw/z2ZKdg/F8KnQw",
           confidence: 0.9940680775413843, margin: 0.72016752269654}, … 4 in all]
```

and

```
grep -c data-conciv-fom apps/examples/design-playground/src/routes/team.tsx   0
document.querySelectorAll("[data-conciv-fom]").length                         4
document.querySelectorAll("[data-conciv-site]").length                        66
```

The description says the pass "writes `data-conciv-fom` onto that element's own JSX opening beside
`data-conciv-site`", which reads as a write to the source file; it is a serve-time transform, and
`data-conciv-site` is not in the file either. The answer is self-consistent, and a reader who greps
the route for the stamp the description promises concludes the pass did nothing.

Second half of the same finding: 4 of 54 nodes earned a claim, all four in the header subtree, none
in any of the four cards. The description names three preconditions and the answer never says which
one the other fifty failed. The previous run saw this as an empty list; this is the partial-list
version of the same silence.

### 11. The colour answers were good, and said so in words

Worth recording as a positive. Every one of the four avatar colours answered:

```
{color: "#4928fd", alpha: 1, variable: null, nearest: null,
 named: {names: "unnamed", why: "the design states #4928fd for background-color and the page was not read for
         background-color, so neither a departure nor an agreement is established here; the project names no
         color token within 1 delta E of #4928fd, and none within the 10 delta E beyond which two colours are
         not one colour to a reader, so the step that states #4928fd here is a color token of #4928fd the theme
         does not name yet"}}
```

That is exactly the answer a caller needs: no token, not even a near one, and the step named. Per
the brief I did not add a token; the four are written as bracket values
(`bg-[#4928fd]`, `bg-[#ffaf68]`, `bg-[#f6e683]`, `bg-[#31bff3]`) and are the one place the page
holds a literal colour.

The badge border is the near-miss case and it answered just as well:

```
{color: "#e5e7eb", nearest: {token: "--border", authored: "var(--border)", deltaE: 2.0997719394969536},
 named: {names: "unnamed", why: "… there are two steps that close it: a color token of #e5e7eb the theme does
         not name yet, or the design taking --border, which sits within one notation of #e5e7eb and renames the
         value rather than repainting it"}}
```

The page takes `--border`, through `Badge variant="outline"`. The text colours all answered
`{names: "utility", className: "text-card-foreground", deltaE: 0.006}` and
`{names: "utility", className: "text-muted-foreground", deltaE: 0.0019}`, which is the ladder working
as advertised.

### 12. `hints` reads 43 on a page with 7 departures

`SKILL.md`'s read order calls `hints` "what the page does not honour". The final `get` answers
`hints: 43`; the check of the same region at the same moment answers 7 departures and 17 readings.
Reproduces the previous run's finding 8. A reader who believes the read order treats 43 as 43 faults.

### 13. The width trap, unchanged

One 1440px desktop frame, so `intervals` is 10 entries and all 10 are `unevaluable`, while `measured`
reads `[1440, 527, 717, 769, 825, 859, 886, 916, 973, 1021]`. Nothing about this page's behaviour
below 1440 was judged by anything in this run, and the answer says so.

### 14. One absence with no reason, not reproducible

In a single `from: 'drawn'` call that read all four avatars in one loop, the fourth row
(`2652:3136`) answered no `obtains.svg` — `typeof svg` was `"undefined"` and `String(svg).length`
was 9 — while the first three in the same answer carried their strings. Three immediate retries all
answered `{obtains: "svg", bytes: 2220679}` with a string. No `unobtained` was present in the one
bad answer, which is what `unobtained` exists for. Recorded because it is unexplained, not because
it is reproducible.

### 15. The brief's styling rules name a different project's rules

The brief asks for UnoCSS classes, spacing numbers from `packages/uno-preset/README.md` and colours
from `packages/ui-kit-system/src/tokens.css`. `apps/examples/design-playground` is React with
Tailwind v4 and a shadcn token set in `src/styles.css`; it has no UnoCSS and no `ui-kit-system`.
Followed literally none of the three applies to the file under change, so the page follows the file's
own conventions and the sibling `about-us.tsx`, which is what the design tools' own `named` answers
assume too — every `className` they suggested (`gap-16`, `gap-6`, `rounded-full`, `pt-2`,
`text-muted-foreground`) is a Tailwind class from this project's vocabulary. Same conclusion as the
previous run's finding 17.
