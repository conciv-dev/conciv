# The tests replay our own answers; the journeys should drive the real thing

107 test files, 417 cases, and four bugs shipped today that every one of them was structurally incapable of
seeing. This is the argument for replacing them with user journeys against the real extension and a real
page, and the honest account of what that costs.

## The two kinds of fixture, which are not the same thing

`test/fixtures/playground/` holds both, and the distinction decides everything:

|                                                                                                | what it is                                                                 | legitimate? |
| ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | ----------- |
| `*.get_design_context.json`, `*.get_metadata.json`, `*.get_variable_defs.json`, `*.export.png` | the Figma MCP's answers, verbatim — `get_metadata.json` is Figma's own XML | **yes**     |
| `*.measure.json.gz`, `*.shot.json`, `*.shot.png`                                               | our tool's reading of a page, frozen                                       | **no**      |

A Figma file is the **subject** under test, the way a sample image is the subject for an image library.
Recording it is how you hold the input still. Recording _our own answers about it_ is how a tool stops being
able to fail.

Everything that went wrong today lives on the second row:

- a stored pairing served after the code that made it changed — the corpus has one revision, so it never
  showed
- the desktop door clamping exports to 1024 — the recordings were made before the clamp mattered
- the width guard measuring the paired node's box rather than the layout width — no recorded run ever set a
  width
- a 9× per-interval repeat — the corpus has one interval per pair and a live page has ten

None of these is a test that was missing. Each is a test that **could not exist** on replayed output.

## What a journey is

One journey, end to end, no recorded answers on the page side:

1. a real dev server, the real plugin loaded from `dist/`
2. a real page open in a real browser, the widget authorized
3. the real Figma source — the schema as-is, held as JSON beside the test, the one thing still fixed
4. the real tools called the way an agent calls them: `design_get`, `design_check`, `design_query`
5. an assertion about what the tool **said**, in the words it says it in

The Figma source stays a fixture because it is the input. Everything downstream of it is produced fresh.

## The journeys worth having

Named for what a person does, not for a function:

- **A departure is found and shown.** Point it at the page, ask for the check, assert a departure names the
  design fact and the page fact, and that its pictures include a difference image that is not an empty mask.
  This is the one that four separate bugs defeated today and that nothing in the suite asserted.
- **A deliberate change is caught.** Edit one value in the page — a radius, a colour, a face — ask again,
  assert the tool names _that_ node and that property. Change it back, assert it stops. **This is the thesis
  harness done right**: the same differential logic it already has, on a real page instead of a corpus.
- **A departure that was fixed stops being reported.** The complement, and the one that catches a tool
  reporting from a cache.
- **The answer says what it could not do.** Take away the Figma key, or the viewport, or the page, and assert
  the answer names the door and the reason rather than going quiet.
- **An agent can drive it without having written it.** The honest test of a tool meant for agents.

## Where a journey lives: in this package, not in `e2e/`

The first research pass pointed at `e2e/`, where thirteen Playwright suites already run against consumer
apps. That was wrong for this, and the repo's own rule says why:

> A test lives in the package whose code it tests, in the cheapest place that proves it: unit, then it,
> then browser e2e, then the root `e2e/` host app. — `AGENTS.md`

The root `e2e/` is the **last** rung, for proving a consumer app integrates the widget. These journeys test
this plugin's own tools, so they belong here, and the tier already exists:

```
packages/plugins/design-experimental/
  vite.config.ts        → concivTest({browser: true})
  test/e2e/             → 7 files already running in a real browser
```

`test/e2e/shot.e2e.test.ts` reads `document.body`, builds `HTMLElement`s and decodes PNG bytes — a real
page in a real browser, driven by vitest, inside this package. A design journey is another file beside it,
not a new suite somewhere else.

That is the whole answer to "how do we test properly with only Figma fixtures": **the browser tier is
already here, already in CI through `pnpm test`, and already proving things about real pages.** What has
been missing is not a harness. It is journeys written at that tier instead of assertions written against
recorded output.

### The two things that are genuinely new

1. **A journey calls the tools, not the internals.** The seven files in `test/e2e/` today call
   `shotPage`, `readKeyedElements` — functions. A journey calls `design_get` and `design_check` the way an
   agent does, and asserts on what the answer _says_. That is the difference between testing a part and
   testing the product.
2. **A Figma source that is not a recording of our own reading.** Keep the MCP payloads as they are —
   `get_design_context.json`, `get_metadata.json`, `get_variable_defs.json` are Figma's own — and serve
   them from a stub door, so the design is fixed and everything downstream is produced fresh. This is the
   one thing that stays a fixture.

### What this buys that 417 replayed cases did not

Every defect shipped today would have been caught by the first journey alone, because each produced a wrong
**answer** while every replayed assertion still passed:

- the stale pairing: ask twice across a code change, read what the second answer says
- the 1024 clamp and the width guard: assert a difference image exists and is not an empty mask
- the per-interval repeat: count what one real page answers, where a corpus has one interval

## What must survive, and it is one thing

The thesis harness (`test/it/design-thesis.it.test.ts`, 14 cases) is the only instrument that caught a bad
fix today: a change scored `false 4 → 1` on the grade while silencing ten of twelve deliberately injected
deviations, and only that file saw it. Its logic — **inject a known deviation, assert the channel reports at
that node and nowhere else** — is exactly the second journey above.

So it does not get deleted; it gets **moved onto a real page**. Anything that replaces the suite has to keep
that differential shape or it will accept a change that quietly trades recall for precision, which is a
mistake this project has already made once and rejected once.

## What this costs, stated before anybody is surprised by it

- **Time.** 417 replayed cases run in about thirty seconds. A journey needs a dev server, a browser and a
  Figma round trip; a handful of them is minutes, not seconds.
- **Credentials in CI.** A real Figma read needs `FIGMA_API_KEY`. A journey that silently degrades when the
  key is absent is worse than no journey: it has to fail loudly, or skip loudly.
- **Flake.** Real browsers and real networks are not deterministic. A flaky journey will be muted within a
  week, and a muted journey is a deleted journey that still costs CI time.
- **Unit tests are not the problem.** A pure machine — `reuseMachine`, `comparabilityMachine`, the delta
  machine — is tested honestly today, because its input is given and its output is computed. The thing to
  delete is the replayed _integration_, not every test in the package.

## The grade

The grade is the sharpest case of the second row: it replays four recordings and scores them against a list
a person wrote about the implementation that exists. It cannot score a page anyone builds next, which is why
`docs/design-does-the-tool-help-2026-12-24.md` is blocked on parameterising it.

Two readings, and the choice is the maintainer's:

- **Delete it.** Its six predictions become six journeys of the second kind, each asserting the tool names a
  specific departure at a specific node. The number `6 named of 6` stops existing and nothing is lost that
  was not already a person's judgement written down.
- **Keep it as the only replayed thing.** It is the one place a regression in _scoring_ can be caught
  cheaply, and today it did hold `real` steady while four fixes landed around it.

The first is cleaner and this document argues for it. The second is defensible only if it is explicitly the
single exception, labelled as such, and never grows.

## The order

1. Write one journey — a departure found and shown, against the real page — and watch it pass.
2. Write the second — a deliberate change caught, then reverted — and watch it fail when the change is in
   and pass when it is out. A journey that cannot fail is not yet a test.
3. Only then delete the replayed integration tests it supersedes, by name, in the commit that adds its
   replacement.
4. The grade decision last, when there are journeys to carry what it was carrying.

Deleting first and writing after is how a package ends up with no tests and a plan.
