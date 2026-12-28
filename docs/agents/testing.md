# Testing

The rules are this section; where the old tests are and the
rulings the rewrite still carries are in `docs/specs/test-rewrite-after-port.md`.

## Where a test lives

- Every package and app has `test/unit`, `test/it`, `test/e2e`, `test/fixtures` and `test/utils` (an empty one holds a
  `.gitkeep`). The file name carries its folder's kind:
  - `test/unit/x.unit.test.ts`: plain vitest in node (or happy-dom) that starts nothing: functions, models, reducers,
    machines.
  - `test/it/x.it.test.ts`: node, starts real things: an engine, files, git, a CLI.
  - `test/e2e/x.e2e.test.tsx`: vitest browser mode (Chromium), mounts the app or a plugin; a perf file is
    `test/e2e/x.perf.e2e.test.tsx`.
  - Helpers and fakes in `test/utils`, fixture files in `test/fixtures`.
- The repo-root `e2e/` holds the real-host suites (Playwright Test, the built widget bundle in real host apps, real
  harness CLIs). Playwright exists only there (`conciv/playwright-test-in-e2e`). Never jsdom.
- A test lives in the package whose code it tests, and only there: an engine behaviour in `backend-defaults`, a shell
  behaviour in `frontend-defaults`, a plugin's tools and screens in that plugin's package. Nothing tests another
  package's internals.
- A behaviour lives in the cheapest place that proves it, and only there: unit, then it, then e2e (browser mode), then
  the root `e2e/` host app. Happy-dom is for code that mounts nothing.
- Only `packages/cli`'s own tests and the root `e2e/init` suite spawn the CLI. The one
  package that depends on `@conciv/cli` is `@conciv/unplugin`, and it never runs it: `bin-shim.ts` links the CLI's bin
  into the engine's `PATH` so the agent the engine starts can run `conciv`.
- A framework app under `e2e/` holds ONE test: the user signs in and the widget opens with no error in that framework.
  It gets a second test only for something that broke in that framework, named in its title. Behaviour that needs the
  real built widget in a real browser but is not about a framework (reload, real windows and downloads, the file
  chooser, focus between host page and widget, real CLIs) is tested once, in the one e2e host app. A plugin's own
  journeys, a real engine or a real pty included, stay in that plugin's `test/e2e`: nothing plugin-related goes in
  the root `e2e/`.
- Never add tests under `apps/examples/*` (demos). Exception: `apps/examples/tanstack-start` carries demo tests so the
  in-chat test runner has something to run.
- Every published package snapshots its public API in `test/unit/api.unit.test.ts` (`grab`, with one source file,
  folds it into its one test file): tsnapi's `snapshotApiPerEntry` writes each export's runtime surface and types, read
  from the built `dist`, to `test/unit/__snapshots__/tsnapi/`. Any API change fails it. After an intended change,
  rebuild, run that file with `-u` and commit the snapshot diff with the code; `-u` refuses a removed or narrowed
  export unless `TSNAPI_ALLOW_BREAKING=1` is set.

## The test utilities

The point of the test utilities: a plugin tests EVERYTHING about itself from its own package, against
the real engine or the fake one, in node or the browser, with the same calls. The utilities provide every fake a
plugin needs; a plugin's `test/utils` holds only that plugin's own sample data, never a
re-implementation of engine or shell behaviour. If a plugin's test has to live anywhere else, the utilities are
missing something: add it there. Nothing else is exported; a new export or option on any of them needs the
maintainer's yes.

- `@conciv/backend-test-utils` (published): `test`, `TestLLM`, `pluginDirectory`.
  `test` is vitest's `test` extended with a `createEngine` fixture:

  ```ts
  import {test as it, TestLLM} from '@conciv/backend-test-utils'
  import page from '../../src/page.js'

  it('the agent reads the page', async ({createEngine}) => {
    const engine = await createEngine({}, {plugins: [page]})
    await engine.reply(TestLLM.text('done'))
    await engine.session.send('Look at the page')
  })
  ```

  `createEngine(config, start)` starts the REAL engine (`createBackend` from `@conciv/backend-defaults/backend`) on a
  free port, with the simulation's scripted model. `config` is the product's own
  `ConcivConfig`; `start` is only what is not product config (`plugins`, `directory`, `timeouts`, `harnesses`, `env`,
  `fs`, `clock`, `tokensPerSecond`). The engine ships no plugin: a test passes the plugins it needs in
  `start.plugins`. Replies are scripted with `engine.reply(...)`, which takes only `TestLLM` replies (`text`,
  `toolCall`, `failAfter`, `hang`); `engine.gate()` holds a reply. The fixture stops every engine its test started when
  the test ends, pass or fail; a test never stops one itself. `start.plugins` takes plugin objects or package names
  (a name loads that package's `.` export from the package under test).
  The same `test` works in browser mode: the package's `browser` export condition gives a fixture whose engine lives
  in node and is reached through vitest browser commands (`concivCreateEngine`, `concivSend`, `concivToolCall`,
  `concivEvent`, `concivClockTick`, ...), which `concivTest({browser: true})` registers from
  `@conciv/backend-test-utils/vitest` when the package under test has it. In browser mode only data crosses: a
  function reply (other than `hang()`), a `start.harness` or a plugin object is refused; plugins go by package name.

- `@internal/engine-kit` (private): the engine kit itself, taking `createBackend` as an argument so it depends on
  neither backend-defaults nor backend-test-utils. `backend-test-utils` bundles it; `backend-defaults` uses it from its
  own `test/utils` (it cannot depend on backend-test-utils, which depends on it). Nobody else imports it.
- `@internal/frontend-test-utils` (private): it depends on
  `@internal/frontend-defaults`, the real shell, so a test renders the shell users get.
  - `renderInTestApp({plugins, engine})`: a minimal host with one plugin's parts and the shell's chrome off, for a
    plugin's own screens.
  - `renderTestApp({plugins, engine})` (`@internal/frontend-test-utils/app`): the full shell from frontend-defaults
    with the given plugins, for journeys through the chat. `engine` is the fake engine, a real engine from
    `createEngine` (bound to its address and token over the real `@conciv/client` connection), or `'none'`;
    `renderInTestApp` takes the same two.
  - `createExtensionTester(...)`: one extension (a tool card, a tab) on its own.
  - `useFakeEngine(engine?)`: the fake engine the render uses.
- `@internal/test-utils`: `createFakeEngine()` and `FakeLLM`. The fake engine is built with oRPC's
  `implement(contract)` on the real contract (`@conciv/protocol`), reached through an in-memory link, and answers like
  the real engine: sessions and paging, past CLI sessions, compaction, harness models, run events, permission asks,
  plugin bundles (`servePluginBundle` in `@internal/frontend-test-utils/app` serves a plugin's built bundle as the
  engine does, so the shell loads it through its real loader). Per-procedure handlers can be overridden for one test,
  and `plugins: {<id>: handlers}` answers a plugin's own rpc. When the fake cannot do something a test needs, extend
  the fake to match the real engine; never drop the step.
- A plugin's own fakes ship from the plugin
  as a `./test-utils` subpath, e.g. `@internal/plugin-page/test-utils` (`pageTestPlugin`, the page
  built-in as the test app renders it) and `@conciv/plugin-test-runner/test-utils` (`createTestRunState`). Other
  plugins' tests import them; nothing re-creates them.
- `@internal/vitest-config`: `concivTest({environment?, browser?})` in the package's `vitest.config.ts`, or in its
  `vite.config.ts` when the package has a Vite app config (then no `vitest.config.ts`), adds the `unit` and `it` projects, and with `browser: true` the `browser` and `perf` ones.
  `conciv()` (`@conciv/unplugin`) adds nothing under vitest. `test/unit` runs in node unless the package passes
  `environment: 'happy-dom'`; one file may override it with a first-line `// @vitest-environment happy-dom`. vitest
  collects tests only from `test/{unit,it,e2e}/**`.
- Every package's `test` script is plain `vitest run`. `concivTest()` adds a `globalSetup` that gives the run its own
  home (removed after) with none of the developer's secrets and none of their `CONCIV_*` variables but
  `CONCIV_LOG_LEVEL` and `CONCIV_LOG_REDACT`, which a test engine reads so a failing test can be debugged at a
  higher level from the shell, while a level the test pins itself still wins; it keeps the developer's Playwright
  browsers folder.
- A package lists the test utilities it uses in its own `devDependencies`, and that must close no loop (a plugin
  dev-depends on `@internal/frontend-test-utils`, never the reverse).

## How a test is written

- Tests do what a user does: queries by role, label and text, `user-event` (never `fireEvent`, except
  `fireEvent.keyDown` with `isComposing` for the IME guard). No CSS, DOM or geometry reads (`toHaveCSS`,
  `getComputedStyle`, `page.evaluate` reads), no class or id locators, no test-ids.
  `conciv/no-geometry-in-tests` enforces this and names the replacement for the shape it finds: a rect standing in
  for presence is `toBeVisible`, a rect against a number wants the component to state the fact, as the launcher tab
  states the edge it is docked at with `data-edge`. A site the rule cannot answer for carries its own
  `oxlint-disable-next-line` with its own reason; there is no file-level exemption, so the reason is read where the
  geometry is. The 2026-12-08 approval that let two launcher files read boxes is withdrawn: the launcher group and
  the panel's borders state what a reader sees instead (`data-edge`, `data-corner`, `data-quadrant`, `data-label`,
  `data-panel-side`, `data-panel-at`, `data-drag-from`, `data-lit`, `data-at`, and `aria-valuenow` for every length),
  and a claim with no word yet earns one in the product rather than a rect in the test. Two reads survive, each under
  its own per-line reason and neither asserting anything: the press point a drag starts from and the iframe's offset
  (`test/utils/launcher-place.ts:rectOn`), and the per-frame sampling behind `test/utils/frames.ts`, which the launcher
  and panel motion journeys use to prove a dragged part travels along its path instead of jumping. Read a stated fact
  at a stated rest, never a value the product has stored but not yet painted: `data-edge` and `aria-valuenow` are both
  true from the first frame of a morph, so a recording started on them samples a part still in flight. The shell says
  when it is morphing (`data-morphing` on the launcher group, from `placement.ts`'s `morphing`), and a test waits for
  that to clear before it reads. A morph is `element.animate` and a CSS-transitioned thickness or colour is an
  `Animation` too, so `getAnimations()` proves both; only the drag-follow, written as inline `left`/`top` per frame,
  has nothing behind it to await.
- Assert with the jest-dom matchers (`toBeVisible`, `toHaveAccessibleName`, `toBeDisabled`, ...), never
  `toBeDefined()` or `toBeTruthy()` on a Testing Library query. One visible match is `getByRole(...)` then
  `toBeVisible()`.
- **In a browser test, hold a locator, never an element.** `page.getByRole(...)` is lazy and re-queried on
  every use; `screen.getByRole(...)` returns the node that exists at that instant. Capture one while the DOM
  is still moving — a card swapping, a panel closing, a row remounting — and every later use is a detached
  node: the click lands on nothing, focus never arrives, and the next assertion waits out its timeout for a
  change that cannot happen. The same applies to a non-retrying assertion on a captured element
  (`expect(el).toHaveFocus()`), which cannot see that its own handle went stale.
  This is the repo's most common flake, and it only fails on a loaded machine, so it passes locally and
  reds CI: it turned `main` red in #1664, and four sites in `shell.e2e.test.tsx` in #1659. Capture an
  element only to assert it is the _same_ one later (`expect(screen.getByRole(...)).toBe(earlier)` proves a
  part was not remounted), and never to act on.
- **A story's play function has no locator, so it re-resolves instead.** `storybook/test` offers `within`,
  `userEvent` and `waitFor` and no lazy locator, so the rule above cannot be obeyed in a story as it stands:
  every query there returns the node that exists at that instant. Write each lookup as a function and call it
  inside the retry, so the text query, the walk to its container and the role query all run against the DOM
  that is there at the moment they are used:

  ```ts
  const assistantMessage = (text: string) => findAssistantMessage(c.getByText(text))
  const actionBar = (text: string) => within(assistantMessage(text)).getByRole('toolbar', {name: 'Message actions'})
  await waitFor(() => expect(actionBar(LATEST_REPLY)).not.toHaveAttribute('data-autohide'))
  ```

  A `waitFor` whose body asserts on an element captured before it retries nothing — the handle is already
  stale, and the retry re-reads the same dead node until it times out. Pointer events need the same care:
  `userEvent.hover` spans several ticks, so hover what a fresh query returns, and prefer the part that owns the
  handler (a message root) over the text inside it, which is the half that gets replaced.

- **Two things move the DOM under a held element while the page looks still.** A virtualized list replaces its
  rows as the window shifts, so a row, its container and the scroll element a test captured are all replaced
  rather than mutated. And a `lazy` component behind a `Suspense` swaps its fallback for the real one when the
  chunk lands: `Markdown` (`ui-kit-chat/src/styled/markdown.tsx`) paints
  `<div class="whitespace-pre-wrap">{content}</div>` until `markdown-renderer` resolves, and the renderer then
  re-emits that same text split across elements. One mechanism, two symptoms: a held node detaches, so
  `closest()` returns `null` and a captured toolbar never updates; and a whole-string `getByText` stops matching
  the text it matched a moment ago, which Testing Library reports as "the text is broken up by multiple
  elements". Both are easiest to observe when the machine is loaded enough for the chunk or the re-render to
  arrive mid-test, which is why they often pass on a quiet laptop and red CI — but load changes the rate, not
  the mechanism: the same ordering mistake is there on a fast machine and simply wins the race more often. See
  #1729 for the detach symptom. A virtualized list replaces its scroll container too, not only its rows, so a
  helper that holds the log element across awaits and then reads `scrollTop` off it is the same mistake one
  level up.
- **A test that failed intermittently is read before it is re-run.** Re-running is not diagnosis: it tells
  you a rate, not a cause, and a rate cannot be acted on. Read the failure output first — it names the
  matcher, the locator and the line, and the step trace above it gives every locator with its duration, so
  the one that hung is the one before the error. Then read the test around that line, and check the rules
  above: the flakes found so far were all visible in the source once someone looked. Only then run it
  again, and only to confirm a cause you already have. Counting failures across fifteen runs of a package
  established nothing that reading two assertions did not give in a minute.
- **Amplify an intermittent failure to deterministic before you measure a fix.** A candidate tested
  against a 2-in-16 signal needs sixteen runs to say anything and still mostly measures the machine: a
  day spent that way produced "6/16 against 3/14, so it is harmful" and "5/6 against 4/6, so nothing can
  be claimed", neither of which was about the code. Find the knob that makes it fail every time — repeat
  the action within one run, add load, widen the window the failure needs — and the arithmetic stops
  mattering. Two experiments on a 5-in-6 repro found a cause that thirty throttled runs had not: forty
  eight arrivals with no pause gave no failure at all, and the same test with a 250ms pause failed almost
  every run, always on the first arrival, which says asynchronous and one-shot and names the handler. An
  amplifier that changes which code path runs is not one: seeding past `VIRTUALIZE_THRESHOLD` evicted the
  rows the assertions read, breaking the test rather than the bug.
- **A reference that is authoritative on a contract is not a list of suspects.** Reading a dependency's
  source tells you what it promises and where this repo deviates; it does not tell you which deviation
  causes the failure in front of you, and the two feel like one thought. A virtual-core audit of the
  thread's scroll adapter named four deviations, every one of them real against the documented contract.
  Measured against the failure, one pair changed nothing (3/12 and 2/7 against a ~17% baseline) and two
  made it worse (`_willUpdate()` before `setOptions`, 3 failures in 3 runs; snapshotting `getItemKey`
  with the count, 6/16 against 3/14). Fix a deviation because the contract says so and say that is why;
  when you claim it fixes a failure, measure it, and treat a candidate that arrives from a document rather
  than from the failure as needing more evidence, not less.
- **A query that retries for presence does not retry for state.** `expect(await screen.findByText('x'))
  .toBeVisible()` waits until the element exists, then checks visibility once, so anything animating in
  fails. Use `await expect.element(locator).toBeVisible()`, which retries both.
- No mocks or stubs (`vi.fn`, `vi.mock`, `vi.spyOn`, `vi.stubGlobal`, `vi.stubEnv`, fake modules). A fake is a real
  implementation the product accepts (the scripted harness, the fake engine, an in-memory store). Config goes through
  Effect `ConfigProvider` or the product's config, never env writes.
- No sleeps and no per-call timeouts. A product timer a test must cross becomes an option the product reads, default
  unchanged; fake timers are allowed.
- One `describe` per user flow, consecutive steps in one test; inputs as `it.each`/`it.for` tables.
- Tests never write app state outside their temp dirs, and never add `afterEach`/`onTestFinished` for a kit resource:
  the fixtures and the render helpers clean up.
- Budgets (`conciv/test-file-budget`): a package lacking one of the five folders fails; a test file outside
  `test/unit`, `test/it` and `test/e2e` fails; a name whose kind is not its folder fails; never more test files than
  source files; a test file is at most 1,000 lines.
- Test budget (`"conciv": {"testBudget": N}` in each package's own `package.json`, absent is 0; `conciv-publish
  check-test-budget`): it counts test cases. It is a review gate, not a counter to bump. Before you raise a number: (1)
  list every new test case over budget, by file and name; (2) for each, name the existing test you checked and why it
  does not cover this; (3) fold it into an existing journey when one fits; (4) only a survivor gets a raised number, and
  the PR body carries the account for the maintainer.

## Running

- One package: `turbo run test --filter=<pkg>`; one file: `pnpm vitest run <file>` in that package.
- The calm perf gate (frame-gap budgets) is `pnpm --filter @internal/frontend-defaults test:perf`, kept out of
  `pnpm test`; run it locally in Chromium and Firefox before merging a chat-plane change.
- Flame graph of a slow test: `NODE_OPTIONS='--cpu-prof --cpu-prof-dir=/tmp/prof' pnpm vitest run <file>`; each test
  process writes a `.cpuprofile`. Open it in Chrome DevTools (Performance, Load profile) or speedscope.
- `e2e/` suites load the PREBUILT widget bundle (`packages/app/dist/conciv-widget.global.js`): rebuild it
  (`pnpm turbo run build --filter=@conciv/app`) before running them, or you test stale code. Use `browser.newPage()`,
  not `newContext()`, and never wait for Playwright `networkidle` on a page with the live widget; wait for
  `domcontentloaded` or a UI signal.
