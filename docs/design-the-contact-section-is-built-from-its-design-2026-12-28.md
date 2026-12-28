# /contact, built from its design, at two widths

A clean-room run of the design plugin against the Contact Section of
`https://www.figma.com/design/OeGlUQ32uOTCQS1uxqMzTL/Shadcn-Space`, drawn at two widths, and a new
`/contact` route in `apps/examples/design-playground`. Nothing about the design was read except
through `external_design_get`, `external_design_query`, `external_design_check` and
`external_design_components`, with one exception the brief allowed: three `get_metadata` calls to
confirm the frame ids and the device variants. The Figma REST API was not called by hand and no
asset was downloaded. Every number below came back from a live call on this branch, in tab
`tab_011e1b58-c52a-4393-b850-bb26ff8c14c0`, `http://localhost:3004/contact`.

Two things make this run different from the three before it. It passed **both** responsive frames in
one array, which no previous run did, so the responsive-band channel was exercised with real
evidence for the first time. And it was run under a rule that **no width and no height may be
written into the page** — not from the brief, not from `stated`, not from a frame. The second rule is
what most of the departures below are about.

## The frames

`get_metadata` on `3678:5033` and `3678:5034` confirms both, and a probe at the neighbouring
`3678:5032` shows the variant set is Mode x Device, not Device alone:

```
3678:5033  "Mode=Light, Device=Desktop"   1440 x 664
3678:5034  "Mode=Light, Device=Mobile"     375 x 1089
3678:5032  "Mode=Dark, Device=Mobile"      375 x 1089
```

So four variants, two devices by two modes; only the two Light ones were in scope.

## The page

`apps/examples/design-playground/src/routes/contact.tsx`, new. One file. It carries no `w-`, no
`h-`, no `max-w-`, no `min-h-` and no breakpoint pinned to a frame width. Everything the design
states as a length is built as a relationship instead:

| design states (`from: 'stated'`)                                              | page builds                                              |
| ----------------------------------------------------------------------------- | -------------------------------------------------------- |
| `3091:4951` banner: column, gap 48 / 32, padding 80 / 32-16                   | `flex flex-col gap-8 px-4 py-8 lg:gap-12 lg:p-20`        |
| `3246:6081` row, `justify: between`, `grow: true` (desktop only)              | `flex flex-col lg:flex-row lg:justify-between`           |
| `3246:6082` info column, `sizing {h: fixed}`, `pr-12`                         | `lg:flex-1 lg:pr-12` (no width written)                  |
| `3246:6087` phone+email row, `justify: between` (desktop only)                | `flex flex-col gap-4 lg:flex-row lg:justify-between`     |
| `3246:6088` label/value pair, column, gap 4 = `var(--spacing)`                | `flex flex-col gap-1`                                    |
| `3246:6097` hairline rule, `fill/fixed`, `#e5e7eb`                            | the project's `Separator`                                |
| `3246:6101` logo row, row, gap 32, five fixed 32-tall logos                   | `grid grid-cols-2 gap-8 sm:grid-cols-4`, `h-auto w-full` |
| `3246:6127` form card: radius 12, border 1px, padding 32 / 24                 | `Card` + `border-border p-6 shadow-none lg:p-8`          |
| `3246:6132` first/last name row (desktop), stacked (mobile)                   | `flex flex-col gap-4 lg:flex-row`                        |
| `I3448:7277;3448:7213` control: radius 8, px 12, py 8, shadow 0 1 2 #0000000d | `rounded-md px-3 py-2 shadow-xs`                         |
| `3246:6140` submit: `#3b82f6`, radius 8, px 20, text 14/20 w500               | `rounded-md bg-blue-500 px-5 py-2 text-sm font-medium`   |
| headline 36/40, weight 500 desktop / 600 mobile                               | `text-4xl font-semibold lg:font-medium`                  |

Colours came off the naming ladder exactly as it answered them: `text-muted-foreground`,
`text-card-foreground`, `bg-background`, `border-border` for the `#e5e7eb` strokes, and the two
colours no token names within 1 delta E written as the project's nearest named palette tokens
(`bg-blue-500`, `deltaE 1.65`; `text-teal-400`, `deltaE 2.20`). No token was added.

## The verdict

`external_design_get` with both frames in one array, then `external_design_check` once per region,
`limit: 40`:

```
3678:5033 (desktop)         3678:5034 (mobile)
verdict      broken         verdict      broken
departures   21             departures   15
  reach 7, escape 7,          type 2, reach 3, escape 4,
  type 2, growth 4, gap 1     growth 4, gap 1, pad 1
readings     28             readings     29
unpaired     25             unpaired     35
unexplained  21             unexplained  19
measured     18 widths      measured     17 widths
pairing      revision 172   pairing      revision 173
```

Of the 36 departures, **22 are closable only by writing a pixel width or height** (`reach` 10,
`growth` 8, `escape height` 4). They are left open, deliberately. Section 1 is about them. Two more
name the design as the suspect (`suspect: "design"`), four are `escape` rows where neither side has a
name, and the remaining eight are the font probe (2), two pairing collisions (gap, pad), and
unclosable native-control geometry.

### The intervals, which is the thing no previous run could report

Three runs before this one passed a single desktop frame and got `intervals: 10, all 10
unevaluable`. With both frames in one array:

```
count              13
unevaluableTotal   11
withHints          2

3678:5033 governs 1440-null | interval 1171-1442 | at 1440 | hints 40 | unevaluable 0
3678:5034 governs 375-1439  | interval 375-445   | at 375  | hints 40 | unevaluable 0
3678:5034 governs 375-1439  | interval 446-537   | at 491  | hints 0  | unevaluable 1
... nine more, 538-1111, every one hints 0 / unevaluable 1
```

So the channel works, and it works exactly twice: **at the two widths the frames were drawn at, and
nowhere else.** The eleven unevaluable entries all carry the same reason, which is the most precise
thing the instrument said all run:

> "Mode=Light, Device=Mobile states no reflow rule anywhere, so the design is evidence at the 375px
> it was drawn at and states nothing at 491px: an auto-layout squeezed to another width is this
> reader's arrangement and not the designer's, and where a design is responsive it says so in a
> second frame a re-layout cannot read"

That is correct and well said, but it means a second frame buys a second evaluated point, not a
continuum. A page that must be fluid between 375 and 1440 is judged at 375 and at 1440 and is
unjudged at every width in between, which is most of the widths real readers use. `SKILL.md` says
"Pass every responsive frame in one array"; what it does not say, and should, is that the bands
between the frames stay unevaluable however many frames you pass.

## 1. A design that states lengths against a page that must not write them

The brief's rule: never write a width or a height. The design states a length at nearly every frame.
Three departure kinds exist for that disagreement and all three fire. None of them is closable
without writing the number.

**`reach`**, 10 of them. Measured on `3246:6082`, the info column:

```
{kind: "reach", design: {key: "3246:6082"},
 why: "the design fixes a width at the node itself that what it holds does not fill, and the padding
       at each end that comes to it is what this project calls px-6, so the length follows from what
       it holds and that padding instea[d]..."}
```

and on `3246:6086`, `3246:6088`, `3246:6091`, `3251:528`:

```
why: "the design fixes a width at the node itself that what it holds already fills or overruns, so no
      padding comes to it and there is no padding step to answer in: the length to change is the
      length of what it holds, at the c[ost]..."
```

This is the best-behaved of the three: it does not demand the number, it says the length follows from
the content and the padding. The page already does exactly that. The departure still stands and still
counts against the verdict.

**`growth`**, 8 of them, the same shape the previous run left open on the team avatars:

```
{kind: "growth", design: {key: "3246:6140"}, states: "fixed",
 why: "the design states a width that is a length fixed at the node itself and the page states a
       width that fills what its parent leaves it, so the two arrive at that width differently and a
       length compared at one width would n[ot say so]"}
```

A submit button that fills its card is the correct build. The design drew it 402px wide because the
card was 466px wide on a 1440px canvas. Closing this means writing 402px, which is the hand-sizing
`AGENTS.md` forbids in the same breath the brief does.

**`escape` on `height`**, 4 of them, and this one is new — it is the instrument failing to read a
legitimately fluid height:

```
{kind: "escape", property: "height", design: {key: "3246:6102"},
 states: {authored: "nothing-nameable"}, built: {authored: "utility", utility: "h-auto"},
 why: "the design states a height that is a length fixed at the node itself and the rule the cascade
       leaves standing answers height with \"auto\", which this reader cannot read as a fill, a hug or
       a length, so it says nothing abo[ut it]"}
```

`h-auto` on an SVG with a `viewBox` is the one way to say "this height follows from this width and
the artwork's own proportion" — the purest statement of a relationship instead of a dimension in the
whole page. The reader has three categories (fill, hug, length) and `auto` is none of them, so the
most fluid thing the page does is the thing it cannot read. **`auto` deserves a fourth category**, or
at minimum a reason that says "the page states a proportion and this reader has no word for it"
rather than "says nothing about it".

The practical consequence: on this page `departures` cannot reach zero and `verdict` cannot reach
`done` while the no-dimensions rule holds, because 22 of 36 departures ask for a number the page is
forbidden to write. **The page is right and the report is the side at fault.** What would fix it is
not a new field but a way for a caller to declare the contract — that this page builds relationships
and not lengths — so that a `reach` whose own `why` says the length follows from the content can be
answered "yes, it does" instead of counted as a fault.

## 2. `external_design_components` surfaces the project's own components: #1787 holds

The regression the brief asked about is not there. `external_design_components({limit: 30})`:

```
tier app:
  Badge      src/components/ui/badge.tsx      imports 3  renders 5
  Separator  src/components/ui/separator.tsx  imports 2  renders 3
  Button     src/components/ui/button.tsx     imports 2  renders 2
  Card       src/components/ui/card.tsx       imports 1  renders 1
rest 0   unresolved []
```

Fourteen `kit` rows before them, `rest: 0`, nothing cut. The previous run's finding 6 is closed. The
page uses `Card` and `Separator` from that list.

Two smaller things in the same answer. The `importLine` it hands back for an app component is
`import {Badge} from 'src/components/ui/badge.tsx'`, which is not writable in this project: the alias
is `@/components/ui/badge`, which the same answer's `obtain.shared.evidence` quotes
(`components.json aliases.ui = @/components/ui`). The description says to make the path relative to
the file being written, and a relative path would work, but the answer knows the alias and does not
use it. And `seeds` is unchanged from the previous two runs:

```
seeds {mode: "uniform", source: null, routes: [],
       unseeded: "the routes this project states name no component this catalog knows"}
```

so `role` is `null` on every row and the page/part split never happens, with six file-based routes
present and `tanstack_route_manifest` in the same namespace.

## 3. The form parts the design needs: `Input` and `Textarea` answer nothing at all

```
external_design_components({show: 'Input'})     -> {components: [], available: []}
external_design_components({show: 'Textarea'})  -> {components: [], available: []}
external_design_components({show: 'Label'})     -> available: [{name: "Label", pkg: "radix-ui", version: "1.8.1",
                                                   importLine: "import {Label} from 'radix-ui'"}]
external_design_components({show: 'Select'})    -> available: [{... "radix-ui" ...}]
external_design_components({show: 'Checkbox'})  -> available: [{... "radix-ui" ...}]
```

`Input` and `Textarea` are empty on both lists, which is honest (nothing declares them, no dependency
exports them) but leaves `obtain` to answer where they belong, and `obtain` answers two different
things at once:

```
obtain.ifMissing  "Declare a named local component in the page file that needs it. Avoid repeated
                   inline markup and new shared files."
obtain.state      "established"
obtain.shared     {method: "For a shared addition, follow the components.json workflow identified by
                   the ui.shadcn.com schema.", destination: "src/components/ui", ...}
```

`SKILL.md` says `obtain` "says where a genuinely missing component belongs", singular. The answer
says the page file and `src/components/ui`, and nothing in it says which case is which. Worked
around by following `ifMissing`: the three controls are plain elements in the route file with one
shared `CONTROL` class string, no new files. A reader who follows `shared` instead adds four files to
the design system for one page.

## 4. The design's variables are unread, and the way out is a call this brief forbids

`external_design_get` answers one `unread` entry, quoted in full because it is the clearest statement
of a limit the instrument hit:

```
{facts: ["tokens"],
 reason: "... this read carried no variables table to spell them with, because it answered the design
          at OeGlUQ32uOTCQS1uxqMzTL/3678:5033: Figma answered 403: Invalid scope(s): ... This endpoint
          requires the file_variables:read scope could not be reached, so all 41 of the variables the
          72 binding nodes of this design state are unnamed here and the design is read as binding
          nothing at all",
 call: "/v1/files/:key/variables/local",
 instead: {mcp: "plugin:figma:figma", calls: ["get_metadata", "get_design_context", "get_variable_defs"],
           file: "OeGlUQ32uOTCQS1uxqMzTL", node: "3678:5033", pass: "document",
           tools: ["design_get", "design_query from: 'stated'"]},
 how: "uncarried"}
```

The answer is exactly right about what it cannot read and exactly right about who can. It is also
unusable here: the brief forbids `plugin:figma:figma` reads for building, so `document` was never
passed and 41 variables on 72 nodes stayed unnamed. What saved the run is that `named` falls back on
the project's own vocabulary and answered well without them — `text-muted-foreground`,
`var(--spacing)`, `gap-6`, `lg:gap-12` — so nothing was blocked. Worth recording that the token layer
of this design was invisible for the whole run and the page was still buildable.

## 5. `from: 'drawn'` silently omits graphics

The desktop logo row holds five logos (`get_metadata`: `3246:6102`, `6105`, `6108`, `6111`, `6123`).
`external_design_query({from: 'drawn', design: '...3678-5033', limit: 30})` answers 8 rows and four of
them are logos: `6102`, `6105`, `6108`, `6111`. `6123` is not among them. Asked for on its own:

```
external_design_query({from: 'drawn', design: '...3246-6123', limit: 4})
-> {total: 0, results: []}
```

`references/rows.md` is explicit that these are different answers: "A region that draws nothing at
all answers no rows, which is a different answer from a row that says `unobtained`: the first is a
design that draws no asset there and the second is an asset this answer could not get." This node is
a frame with two `Vector` children, so it draws something, and the answer is the one reserved for a
node that draws nothing. The same frame on the mobile side is worse: `3678:5034` answers 7 rows, with
both `logo-8` (`3251:553`) and the fifth (`3251:565`) missing.

Not reproducible as a one-off the way the previous run's finding 14 was: this is stable across
repeated calls and consistent between the two frames for `6123`/`3251:565`. Worked around by building
the four logos the tool does hand over; the fifth is absent from the page, as the design's fifth logo
has no route out of these tools.

## 6. `local` name matching produces false friends

Two of the eight `drawn` rows carry a `local` match that would put the wrong artwork on the page:

```
{key: "3246:6105", name: "Frame", draws: "vector", obtains: "svg", bytes: 6071,
 local: {names: "export", name: "Frame", importLine: "import {Frame} from 'lucide-react'"}}
{key: "I3448:7604;3448:7560", name: "Frame", draws: "vector", obtains: "svg", bytes: 176,
 local: {names: "export", name: "Frame", importLine: "import {Frame} from 'lucide-react'"}}
```

The first is a brand wordmark 146px wide; the second is the textarea's resize grip. Both are named
"Frame" in Figma because that is Figma's default layer name, and both match lucide's `Frame`, a
picture-frame icon. `rows.md` says the match "is a name match and nothing else"; it is right, and the
match is still wrong in both cases. The honest match in the same answer is
`chevron-down -> ChevronDown`, which is correct. A `local` on a layer carrying a default Figma name
("Frame", "Group", "Vector", "Rectangle") is worth suppressing, because those names say nothing about
what the node draws.

## 7. The font probe still calls a loaded face unloaded

The brief lists #1785 ("a face the browser has is no longer 'unread'") as landed. It does not hold on
this page. Both `type` departures at both widths are this:

```
{kind: "type", design: {key: "3251:488"},
 typeface: {states: {family: "Google Sans", style: "SemiBold"},
            asks: {renders: "family", family: "Google Sans"},
            draws: {drew: "unread", why: "this document declares a face for Google Sans that it has not
                    finished loading, so which face drew here is not settled and no face is named as
                    absent: a width measured now would read a face that is on its way as one that is
                    not there"}}}
```

Measured in the same page at the same moment:

```
document.fonts.status                               "loaded"
document.fonts.check("600 36px 'Google Sans'")      true
document.fonts.check("500 16px 'Google Sans'")      true
[...document.fonts].map(f => f.family+"/"+f.weight+"/"+f.status)
                                                    "Google Sans/400/unloaded, ... (all unloaded)"
```

Same mechanism the previous run diagnosed: the probe reads `FontFace.status`, which stays `unloaded`
for a face the browser never had to fetch, instead of asking `check()`, which answers `true` for the
exact family and weight the design names. Four departures across the two regions come from it and no
page in this project can close them.

## 8. One page element, two design nodes, two contradictory statements

The two frames pair independently, and nothing reconciles them. The same DOM node
(`.../ApequQ/krHqsw/1qjmAQ/DEXwRA`, the `<select>`) is paired by the desktop frame to the design's
Select control and by the mobile frame to the terms-and-conditions row:

```
desktop  {kind: "gap", target: {key: ".../DEXwRA"}, design: {key: "I3448:7532;3448:7422"},
          amount: {token: "--spacing", as: "calc(var(--spacing) * 2)"}, axis: "row"}
mobile   {kind: "gap", target: {key: ".../DEXwRA"}, design: {key: "3251:581"},
          amount: {token: "--spacing", as: "calc(var(--spacing) * 3)"}, axis: "row"}
mobile   {kind: "pad", target: {key: ".../DEXwRA"}, design: {key: "3251:581"},
          top: "none", right: "none", bottom: "none", left: "none"}
```

The desktop pair is right and the mobile pair is wrong, and the two ask for 8px and 12px of gap on
one element, plus the removal of the padding that element needs to be a text control at all. A caller
acting on both answers in sequence would oscillate. Neither answer says a second frame paired the
same element elsewhere, and `addressed` (15 desktop, 8 mobile) does not cover it. **Two frames in one
array need a cross-frame consistency check, or at least a note on a page element that two frames
claim differently.**

## 9. The naming ladder's breakpoint and the band's breakpoint disagree

`from: 'stated'` on the desktop frame names several values with a responsive prefix of its own:

```
3091:4951  gap  {px: 48, named: {names: "utility", className: "lg:gap-12"}}
3091:4951  padding.bottom {px: 80, named: {names: "utility", className: "lg:pb-20"}}
3091:4951  padding.top/left/right {px: 80, named: {names: "unit", multiple: 20, declaration: "--spacing: 0.25rem"}}
```

Two things at once. The ladder says `lg:`, which in this project is 1024px, while the same tool's
`intervals` says the desktop frame `governs {from: 1440, to: null}`. Those cannot both be right, and
the page had to pick: it followed the ladder (`lg:`), because the alternative is a breakpoint pinned
to 1440, which the brief forbids and which no project utility expresses. The page therefore applies
desktop relationships from 1024 up, 416px earlier than the band says. Worth settling in one direction.

And in the same node the four paddings are one value, 80px, named four times, three as `unit` and one
as `lg:pb-20`. Nothing distinguishes the bottom edge from the other three.

## 10. The check reports widths it could not carry, including the one the browser is at

Both regions answer eight `unserved` widths, all with the same reason:

```
{width: 1280, instead: 1280, reason: "the reading at this width did not fit in what one page reply
                                      may carry, so the page never sent it"}
```

1280 is the viewport the browser is actually at. `instead: 1280` names the width that answered in its
place, which for the 1280 entry is itself. The field is doing what it says — naming what was not
measured rather than hiding it — but a cap that drops the live viewport's own reading, and names
itself as the substitute, reads as a bug rather than a budget.

## 11. Reproduced unchanged from the previous run

- **`accounted` on an unbuilt page is all `unchecked`.** `external_design_get` on the empty `/contact`
  answered 126 rows, `{unchecked: 126}`, `unpaired: 0`, `hints: 2`. `SKILL.md` step 2 says to build the
  `unmatched` rows; there were none, and `references/absences.md` says an inventory full of `unchecked`
  "claims nothing whatever". Worked around the same way: the rows still carry `key`, `parent`, `name`,
  `role` and `units`, so the tree was rebuilt from those and `state` ignored. That worked completely.
- **`page_eval` truncates at roughly 200 characters with no notice.** The font-face list above came back
  cut at `"Google..."` with a U+2026 and nothing saying so.
- **`hints` is not a fault count**, and this run is a clean demonstration: the final `get` answers 169
  hints while the two checks answer 21 and 15 departures. #1788's wording change is visible in the
  answer and the number still invites the old misreading.

## 12. What worked, recorded as such

- The colour ladder, again. Every colour resolved to a project word or said precisely why it could not,
  with `nearest` and a `deltaE`: `#e5e7eb -> --border, deltaE 2.10`, `#3b82f6 -> --color-blue-500,
  deltaE 1.65`, `#2dd4bf -> --color-teal-400, deltaE 2.20`. The page needed no new token.
- #1786 holds. No node answered a corner-smoothing radius; the card's radius departure is an honest
  `escape` against `--radius`, not an 899px arc.
- #1789 holds. The two colour `escape` departures carry `suspect: "design"` and say which side is the
  likelier one to be wrong.
- `external_design_check` closed a real fault. The badge text first answered
  `{kind: "text", says: "We can help", renders: "• We can help", difference: "different-words"}`,
  because the dot glyph sat inside the text element. Moving it into a sibling `<span>` closed it on both
  regions. That is the instrument finding something a reader would not have.
- The "No page to call in" runbook worked a fourth time, in about four minutes: `list_tabs`, no tab on
  this worktree, `turbo run dev --filter=design-playground-example` (port 3004, 3003 was another
  session's), `node node_modules/@conciv/cli/dist/bin.js auth link http://localhost:3004/contact --json`
  from the host directory, persistent-profile Playwright holder. One wrong call, resolving the CLI from
  the repo root instead of the host directory, which the section warns about.

## 13. Where the brief's rules meet this project

Unchanged from the previous run and recorded for completeness: the brief asks for UnoCSS classes,
spacing from `packages/uno-preset/README.md` and colours from `packages/ui-kit-system/src/tokens.css`.
`apps/examples/design-playground` is React with Tailwind v4 and a shadcn token set in `src/styles.css`,
with no UnoCSS and no `ui-kit-system`. The page follows the file's own conventions and the sibling
routes, which is also what the design tools assume: every class their `named` answers suggested
(`gap-6`, `lg:gap-12`, `pt-2`, `pl-5`, `text-muted-foreground`, `h-auto`) is a Tailwind class from this
project's vocabulary.

One consequence of the no-dimensions rule worth stating plainly: the design draws its five logos 32px
tall in a single row that overflows its column at both widths. The page cannot state 32px, so the logos
take their width from a grid and their height from their own proportion, which at a 1280px viewport
renders them about 20px tall. That is a visible difference from the design, it is the rule working as
intended, and it accounts for a large part of the `unexplained` pixels (the largest mobile region is
45,822 differing pixels, `says: "unscored"`).
