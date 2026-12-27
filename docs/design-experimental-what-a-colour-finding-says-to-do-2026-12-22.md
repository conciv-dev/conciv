# What the colour findings tell a reader to do — 2026-12-22

Finding 3 of `docs/design-experimental-what-is-missing-2026-12-22.md` says the one family the tool
reports confidently asks the reader to change nothing: 15 of the 19 violated places ended
`leave color on --foreground until the design is checked`. This is what reading those six findings as
the developer who has to fix the page established, and what changed because of it.

## The six findings, read as instructions

Asked through the tools on the four graded pairs (`pnpm run grade`, head `63564e1e5f`), `/pricing-01`
at 1440 answers 33 causes of which six are violated: five colour `escape`s over 18 places, and one
`flow` the judgement of 2026-12-22 labels **false**. The `paint` the live document counts as the sixth
is, on this commit, an `escape` too.

Of the five, two name the arrow button (`2540:7864`, `2540:7871`), which §4 of that document shows is
contradicted by the tool's own crop. The other three carry 15 places and are the judgement's largest
real family — _"colour: the kit's gray ramp against shadcn's neutrals … 84 of the 85 real findings are
this family, `--foreground` and `--muted-foreground` named exactly"_. A person judged them **real
departures of the page**, not design errors.

So the tool's instruction and the judgement's label point in opposite directions on 84 of 85 real
findings. The instruction is the side that is wrong.

## Why the inference was unfounded

`resolveColour` concluded `suspect: 'design'` from one fact: the project names a colour token within
1 delta E of what the page renders and none within 1 delta E of what the design states. That is a fact
about the project's vocabulary. It is not evidence about which side is wrong, and it is the exact
shape every real departure takes in which a design introduces a colour the project has not tokenised —
which is to say, the shape of the family the judgement calls real.

Measured on the playground project (`apps/examples/design-playground`), the design's bound values sit
far outside the project's ramp and are not typos:

| the design states | bound to                        | nearest project token | delta E |
| ----------------- | ------------------------------- | --------------------- | ------- |
| `#030712`         | `foreground`, `card-foreground` | `--foreground`        | 4.8     |
| `#4b5563`         | `muted-foreground`              | `--muted-foreground`  | 13.9    |
| `#ffffff`         | `other-colors/white/white-100`  | `--background`        | 0.014   |

Every one of them is **bound to a variable of the design's own**. A design that states a colour
through its own variable is as deliberate as a page that states one through its token; nothing in a
project's inability to express a value says the design chose it by mistake.

## What the escape says now

- `suspect: 'design'` is narrowed to the case the evidence supports: the design states a colour
  through **no variable of its own** while the page states a token. A design's unbound literal is the
  design escaping its own token system; that, and only that, is now called the suspect side.
- Where the design binds the value, `suspect` is `undecided` and the answer says
  _"the design states #030712 through a variable of its own, so which of them is wrong is not
  established here"_.
- No arm tells a reader to leave anything until the design is checked. Every arm ends with the change
  the project would have to make to state what the design states: _"stating #030712 here takes a color
  token of #030712 the project does not name"_, with the nearest token it does name and its distance.

The grade is unmoved — real 83/85, wrong node 0/3, false 8/27, unaccounted 0, 368 cases green — which
is the point: this changes what a finding says, not which findings exist.

## What this exposed and did not fix

A token's `role` is read **only from uses**: `rolesByName` walks `var(--x)` occurrences and takes
`readRoles(decl.prop)` of the declaration that holds them (`src/vocabulary/css-harvest.ts`). The
playground declares its colours in `:root` and uses them only as `--color-foreground: var(--foreground)`
inside `@theme inline`, whose property is a custom property and whose roles are therefore none. On the
graded pairs the dialect holds **19 tokens and 0 colour tokens**, so every colour escape in the corpus
reached its weakest arm and claimed _"the project names no color token within 1 delta E of either"_
about a project that names `--foreground` at **0** delta E of the value the page renders.

That claim now reads _"the project names no color tokens at all"_, which is true and which says what it
could not read rather than wearing the shape of a search that happened.

Giving a token a colour role from its declared value (`readLab(value) !== null`) was measured and
**not landed**: it moves the grade to false 4 and 9 paint findings nobody has judged (separator paints
at `src/components/ui/separator.tsx:12`, the arrow circle at `src/routes/pricing-01.tsx:61`), and it
resolves places to files for the first time. It belongs to a lane that can have those nine judged.

Also measured and not built: the design's bound variable name matches a project token name exactly in
three of the five escapes (`foreground`, `card-foreground`, `muted-foreground`), which would let the
answer say _both sides name this token and it holds a different value on each side, so the one change
is that declaration_ — one line of work for 15 places. No corpus fixture carries a bound variable
(`boundVariables` appears 0 times in `test/fixtures/corpus/figma3-tagged-nodes.json` and
`figma4-tagged-nodes.json`), so it cannot land with a channel that can fail, and a previous lane
measured that 33 of 43 bound variables name no project token under nine normalisations. It needs a
fixture before it needs code.
