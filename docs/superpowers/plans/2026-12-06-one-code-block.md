# One Code Block Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every code block and diff in conciv, streaming or complete, renders through one component on `@pierre/diffs` with the Highlights backend, on the page, with no worker and no Shiki.

**Architecture:** `@conciv/solid-diffs` owns the backend choice (`preferredHighlighter: 'highlights'`) and gains a streaming wrapper over `FileStream`; its worker pool goes. `@conciv/ui-kit-chat` renders a streaming markdown code block, a compact snippet's code block and a mermaid fallback through its existing code block components, and its own Shiki worker goes.

**Tech Stack:** SolidJS, `@pierre/diffs` 1.6.2 (`File`, `FileDiff`, `FileStream`, `createCSSVariablesTheme`, `registerCustomTheme`, `preloadHighlighter`), `@pierre/highlights` 0.3.0 (pulled by diffs; its Wasm is embedded as base64, so no URL to resolve in any host bundler), Vitest browser mode.

**Spec:** `docs/specs/one-code-block.md`

## Global Constraints

- `@pierre/diffs` stays `1.6.2`. Do not add `@pierre/highlights` as a direct dependency unless a task needs its API; if one does, pin `0.3.0`, the version diffs depends on, so only one copy of its Wasm ships.
- No `shiki` or `@shikijs/*` import or dependency remains in `packages/` or `apps/storybook` (`apps/site` and `apps/site-snippets` are out of scope).
- No `Worker`, `?worker`, `?worker&inline` or worker pool remains for code highlighting.
- The code colours do not change: the theme keeps the name `conciv-code`, the prefix `--shiki-`, and the defaults in `ui-kit-chat/src/theme/code-theme-tokens.ts`; the `--shiki-token-*` values in `ui-kit-chat/src/theme/tokens.css` and the `shiki-paintless` rule in `uno-preset/src/code-surface.ts` stay.
- Executors and their subagents never run tests (no vitest, e2e, storybook tests, browser checks): they run typecheck, build, lint and format only. The orchestrator runs every test, every fails-without-the-change check, and the browser video after reading the full diff. Steps below that say "run" a test are the orchestrator's.
- Repo rules (AGENTS.md): functions not classes, no IIFEs, no module-level state in new code, no raw `createSignal`/`createEffect` in new Solid code unless no primitive fits (say why in the PR), no `as`/`any`, UnoCSS classes only, no code comments.
- Test budgets do not grow: `@conciv/ui-kit-chat` 2, `@internal/frontend-defaults` 138; extend existing journeys.
- Every commit: local only, no push, no PR. Gates before each commit: `env TURBO_CONCURRENCY=70% turbo run typecheck --filter=<pkg>` and `turbo run test --filter=<pkg>` for each touched package, `pnpm lint`, `pnpm format`, `fallow audit --format json --quiet --explain --gate-marker agent`.

## Review Focus

1. **A fence whose text is rewritten mid-stream** (the markdown re-parses, so the new text does not start with what was sent): the streamed block shows the new text, not the old text with the new appended. Test in Task 2.
2. **A fence in a language Highlights does not know** (` ```chart `, ` ```foo `) or with no language: it renders as plain text inside the code block, with no error. Test in Task 2 (streamed) and Task 3 (complete).
3. **A streaming block that unmounts mid-stream** (the user stops the reply, or switches session): no `FileStream pipe error` in the console and no tokens written into a detached node. Test in Task 2, in the stop journey.
4. **A complete reply with many code blocks** (a saved session reopened): every block colours, with no worker, and the page stays responsive. Checked by the existing perf gate in Task 4.
5. **The theme switch** (light and dark, `themeType: 'system'`): streamed and complete blocks follow it the same way. Checked in Task 4's browser proof.

---

### Task 1: solid-diffs uses Highlights, with no pool

**Files:**

- Create: `packages/solid-diffs/src/highlighter.ts`
- Modify: `packages/solid-diffs/src/code-block.tsx`, `file-diff.tsx`, `patch-diff.tsx`, `solid-diffs.tsx`
- Delete: `packages/solid-diffs/src/worker-pool.ts`
- Modify: `packages/ui-kit-chat/src/theme/code-theme-tokens.ts`, `packages/ui-kit-chat/src/theme/code-theme.ts`, `packages/ui-kit-chat/src/styled/thread.tsx:82,659-662`
- Test: `packages/frontend-defaults/test/e2e/pane.e2e.test.tsx` (journey "a reply with a diagram")

**Interfaces:**

- Produces, from `@conciv/solid-diffs`:
  - `withHighlights<Options extends {preferredHighlighter?: HighlighterTypes}>(options: Options | undefined): Options & {preferredHighlighter: 'highlights'}` (internal, in `highlighter.ts`)
  - `preloadCodeHighlighter(theme: string): void`, calling pierre's `preloadHighlighter({themes: [theme], langs: [], preferredHighlighter: 'highlights'})` and ignoring a rejection
  - re-export `createCSSVariablesTheme` and `type DiffsTheme` from `@pierre/diffs`
- Removes: `primeHighlightWorkerPool`, `DiffsRenderOptions`, `withHighlightWorkerPool`.

- [ ] **Step 1: Extend the test.** In "a reply with a diagram", after the existing `code.getByText('const total = 1 + 1')` line, assert the complete block is tokenized: `await expect.element(code.getByText('const', {exact: true})).toBeVisible()`.
- [ ] **Step 2: Run it.** `pnpm vitest run test/e2e/pane.e2e.test.tsx -t "a reply with a diagram"` in `packages/frontend-defaults`. Expected: PASS on main too (Shiki tokenizes `const` today); this guards the swap.
- [ ] **Step 3: Implement.**
  - `SolidCodeBlock`, `SolidFileDiff`, `SolidPatchDiff`: build options once with `createMemo(() => withHighlights(props.options))`, pass that memo to `syncRender` and to the constructor, and construct directly in `setRef` (`new File(options(), undefined, requestRender)`, then `hydrate`), without the pool.
  - `code-theme-tokens.ts`: `concivCodeTheme(): DiffsTheme` returns `createCSSVariablesTheme({name: CODE_THEME_NAME, variablePrefix: '--shiki-', variableDefaults: VARIABLE_DEFAULTS, fontStyle: true})` from `@conciv/solid-diffs`.
  - `code-theme.ts`: register with the `'diffs'` type: `registerCustomTheme(CODE_THEME_NAME, () => Promise.resolve(concivCodeTheme()), 'diffs')`.
  - `thread.tsx`: `warmHighlightBackends` keeps `warmHighlighter()` (Task 2 removes it) and replaces `primeHighlightWorkerPool({theme: codeTheme()})` with `preloadCodeHighlighter(codeTheme().dark)` (`codeTheme()` registers the theme first, so the name resolves).
- [ ] **Step 4: Run the test and the gates.** Same command: PASS. `turbo run test --filter=@internal/frontend-defaults`: PASS. In the browser (Step 5 of Task 4 covers it fully), a tool card shows coloured code and DevTools shows no worker.
- [ ] **Step 5: Commit.** `feat(solid-diffs): code and diffs render with the Highlights backend on the page, with no worker pool`

### Task 2: a streaming code block streams through FileStream; conciv's Shiki highlighter goes

**Files:**

- Create: `packages/solid-diffs/src/code-stream.tsx`
- Modify: `packages/solid-diffs/src/solid-diffs.tsx` (export it)
- Modify: `packages/ui-kit-chat/src/tools/styled/code-diff-view.tsx`, `packages/ui-kit-chat/src/tools/styled/code-block.tsx`
- Modify: `packages/ui-kit-chat/src/styled/markdown-renderer.tsx`, `packages/ui-kit-chat/src/styled/markdown.tsx:60-62`, `packages/ui-kit-chat/src/styled/thread.tsx:83,659-662`
- Delete: `packages/ui-kit-chat/src/styled/highlight-worker.ts`, `packages/ui-kit-chat/src/styled/highlight-shared.ts`
- Test: `packages/frontend-defaults/test/e2e/pane.e2e.test.tsx` (journey "stopping and sending again", first test)

**Interfaces:**

- Consumes: `withHighlights` (Task 1).
- Produces:
  - `SolidCodeStream(props: {file: FileContents; options?: FileOptions<undefined, undefined>; class?: string; style?: JSX.CSSProperties}): JSX.Element` from `@conciv/solid-diffs`.
  - `CodeBlockStream(props: {file: CodeFile}): JSX.Element` from `ui-kit-chat/src/tools/styled/code-block.tsx`, the streaming counterpart of `CodeBlockContent`, lazy-loaded from `code-diff-view.tsx` like `CodeView`, with the same `PlainCode` Suspense fallback and the same classes as `CodeBlockContent` inside a `CodeBlock`.

- [ ] **Step 1: Extend the test.** In "the user stops a streaming reply…", after `streamedCode.getByText('const total = 1')` and while `Responding…` is still visible, assert the streamed block is tokenized: `await expect.element(streamedCode.getByText('const', {exact: true})).toBeVisible()`. After the Stop click, assert no console error was logged (use the journey's existing console capture if the file has one; otherwise `expect.element(...)` checks alone and the browser proof covers the console).
- [ ] **Step 2: Run it.** Expected: PASS on main (the Shiki worker tokenizes it today); it guards the swap.
- [ ] **Step 3: Implement `SolidCodeStream`.** Render a plain `<div class style>` wrapper; `FileStream` appends its own `diffs-container` into it. State per mounted component (no module state): the `FileStream`, the stream's `ReadableStreamDefaultController<string>`, and the text already sent.
  - Start: `new FileStream(withHighlights({...props.options, lang: props.file.lang}))`, a `ReadableStream<string>` whose `start` keeps the controller, then `fileStream.setup(stream, wrapper)` and enqueue the full current contents.
  - Update (on `props.file.contents` change): if the new text starts with the sent text, enqueue only the rest; otherwise `cleanUp()` the `FileStream`, empty the wrapper, and start again from the full text.
  - Unmount: call `fileStream.cleanUp()` (it aborts the pipe and disposes the tokenizer).
  - `setup` rejects when the backend cannot load (no WebAssembly SIMD, e.g. Safari before 16.4); catch it and show the contents as plain text in the wrapper, so the block never stays empty.
  - Reacting to `props.file.contents` needs an effect into an imperative renderer, as `render-sync.ts` already does; use `createRenderEffect` with `on(...)` and say so in the PR.
- [ ] **Step 4: Wire the markdown.**
  - `FenceCard`'s streaming branch renders `<CodeBlockStream file={{name: props.language || 'text', lang: fenceLanguage, contents: code()}} />` in place of `<CodeBlockViewport><StreamedCodeBody …/></CodeBlockViewport>`; the complete branch keeps `CodeBlockContent`. Both get the same `file` shape, so the switch at the end keeps the same look.
  - Delete from `markdown-renderer.tsx`: `MAX_CACHE_ENTRIES`, `createBoundedCache`, `highlights`, `latestStreamedCode`, `backendReadyTick`, `cacheKey`, `HighlightBackend`, `DeferredHighlight`, `createWorkerBackend`, `createBackend`, `ensureBackend`, `warmHighlighter`, `cachedHighlight`, the `CodeToken`/`CodeLine` types, `trimTrailingNewlines`, `hastStyle`, `hastText`, `lineTokens`, `highlightedLines`, `rawLines`, `lineText`, `withRawRest`, `reuseToken`, `reuseLine`, `reuseLines`, `STREAMED_CODE`, `StreamedCodeRows`, `StreamedCodeBody`, and the `warmHighlighter()` call in `FullMarkdown`; drop the now-unused imports (`once`, `ReactiveMap`, `createSignal`, `Index`, `HastElement`).
  - `markdown.tsx`: delete `warmHighlighter`. `thread.tsx`: `warmHighlightBackends` becomes only `preloadCodeHighlighter(…)` (rename it `warmCodeHighlighter`).
  - Delete `highlight-worker.ts` and `highlight-shared.ts`.
- [ ] **Step 5: Review Focus tests** (same journey file, no new test case):
  - Rewritten fence (Focus 1): in "a reply with a diagram", the gated partial reply already streams; add a second `FakeLLM.partialText` step to the same reply whose fence text changes earlier characters, and assert the streamed block shows only the new text (`streamedCode.getByText(<new line>)` visible, old line gone).
  - Unknown language streamed (Focus 2): stream a ` ```foo ` fence in the same partial reply and assert its text is visible inside a `group` with its label.
- [ ] **Step 6: Run the tests and the gates.** `turbo run test --filter=@internal/frontend-defaults` and `--filter=@conciv/ui-kit-chat`: PASS. `pnpm --filter @internal/storybook test` (or the repo's storybook test command): the `markdown.stories.tsx` and tool card stories PASS.
- [ ] **Step 7: Commit.** `feat(ui-kit-chat): a streaming code block streams through pierre's FileStream, and conciv's own Shiki highlighter is gone`

### Task 2b: bump @pierre/diffs to 1.7.2 (Highlights 0.6.0)

Decided with the maintainer: the latest Highlights. `@pierre/diffs` pins it, so the bump is `@pierre/diffs` 1.6.2 to 1.7.2, which brings `@pierre/highlights` 0.6.0. The APIs this plan uses (`FileStream`, `createCSSVariablesTheme`, `registerCustomTheme`, `preloadHighlighter`, `getSharedHighlighter`) are unchanged between the two; `File` and `FileDiff` gained options, and patch parsing moved to `@pierre/patches`.

**Files:** every `package.json` that names `@pierre/diffs` (`packages/solid-diffs`, and any other `grep -rln '"@pierre/diffs"' packages apps --include=package.json` finds), `pnpm-lock.yaml`.

- [ ] **Step 1:** set `@pierre/diffs` to `1.7.2` in each; `pnpm install`; check `pnpm why @pierre/highlights` shows only `0.6.0`.
- [ ] **Step 2:** typecheck and build every package that imports `@pierre/diffs` or `@conciv/solid-diffs`; fix type breaks at their call sites.
- [ ] **Step 3:** the orchestrator runs the tests of `@conciv/solid-diffs`, `@conciv/ui-kit-chat`, `@conciv/ui-kit-chat-tools`, `@internal/frontend-defaults` and the storybook stories with diffs (`file-diff.stories.tsx`, `code-block.stories.tsx`, the tool card stories).
- [ ] **Step 4: Commit.** `chore(solid-diffs): @pierre/diffs 1.7.2, so code highlights with @pierre/highlights 0.6.0`

### Task 3: compact snippets and mermaid fallbacks use the code block; Shiki's language list goes

**Files:**

- Modify: `packages/ui-kit-chat/src/styled/markdown-renderer.tsx` (`MermaidDiagram`, `MarkdownRenderer` compact branch, `highlightableLanguage`, `languageName`)
- Test: `packages/frontend-defaults/test/e2e/pane.e2e.test.tsx` ("a reply with a diagram"), `packages/frontend-defaults/test/e2e/sessions.e2e.test.tsx` ("past sessions the CLI started"), `packages/frontend-defaults/test/fixtures/past-sessions.ts:28`

**Interfaces:**

- Consumes: `CodeBlockContent` (existing), `FenceCard` (existing).

- [ ] **Step 1: Change the tests.**
  - Code now renders in pierre's shadow DOM, which Testing Library's `within(...)` does not see; use `page.getByRole(...).getByText(...)` locators (they pierce shadow roots) for any code text, including `pane.e2e.test.tsx:59` (`within(reply).getByText('this is not a diagram')`).
  - Mermaid: replace the `PRE`-element matcher for "this is not a diagram" with: the failed diagram is a code block, `page.getByRole('article', {name: 'Reply to: Draw both'}).getByRole('group', {name: <mermaid label>})` contains `getByText('this is not a diagram')`, and there is still exactly one `graphics-document`.
  - Compact snippet: the session picker's excerpt is the transcript message that matched (`SessionOption` in `frontend-defaults/src/composer/session-selector.tsx`; the fake engine returns the first message containing the term). In `fixtures/past-sessions.ts:28` make the footer reply `'Moved the links into one row\n```css\nfooter { display: flex }\n```'` (no other test reads it). In "past sessions the CLI started", after the `links` search finds "Tidy the footer", assert `page.getByRole('option', {name: /^Tidy the footer, Edited/}).getByText('display', {exact: true})` is visible.
- [ ] **Step 2: Run them.** Expected: both FAIL on the current code (the failed diagram is a bare `<pre>`; the snippet's fence is a bare `<pre>` with no tokens).
- [ ] **Step 3: Implement.**
  - `MermaidDiagram`: when there is no drawing (loading or failed), render `<FenceCard language="mermaid" code={props.code} />` in place of the `<pre aria-busy>`; keep `aria-busy` on the wrapper while `busy()`.
  - Compact `MarkdownRenderer`: pass a `highlightCode` that returns a view rendering `CodeBlockContent` with `file={{name: language || 'text', lang: language, contents}}` and no `CodeBlock` wrapper, so the snippet has no header and no Copy button (a button inside a combobox option is not allowed).
  - `highlightableLanguage`: delete; pass the fence language through (Highlights renders an unknown language as plain text).
  - `languageName`: the header label is the fence's language as written, lowercased, and `'text'` when empty, with no name map (decided with the maintainer; TanStack, streamdown and `@pierre/words` do the same). Delete the `shiki/langs` import.
  - Update every test and story that names a code group by the Shiki display name: `pane.e2e.test.tsx:61,211` (`'TypeScript'` becomes `'ts'`; the streamed `'JavaScript'` group of the rewritten-fence assertion becomes `'js'`), `ui-kit-chat/src/styled/markdown.stories.tsx:142-143`, `ui-kit-chat-tools/src/styled/tools/discovered-apis-card.stories.tsx:91`.
- [ ] **Step 4: Unknown language, complete (Focus 2).** In the diagram journey's complete reply, add a ` ```foo ` fence and assert its text is visible inside `group` `'foo'`.
- [ ] **Step 5: Run the tests and the gates.** PASS.
- [ ] **Step 6: Commit.** `feat(ui-kit-chat): a compact snippet and a mermaid fallback show the code block, and code blocks need no Shiki language list`

### Task 4: Shiki leaves the build; proof

**Files:**

- Modify: `packages/ui-kit-chat/package.json` (drop `shiki`, `@shikijs/langs-precompiled`), `apps/storybook/package.json` (same, if nothing else imports them), `apps/storybook/src/storybook/main.ts:59-78`, `packages/unplugin/src/core/vite.ts:372-390` (`EMBED_LATE_DISCOVERED_DEPENDENCIES`), `pnpm-lock.yaml`
- Create: `.changeset/one-code-block.md`

- [ ] **Step 1: Remove the Shiki entries** from both dependency lists and both `package.json`s; `pnpm install`.
- [ ] **Step 2: Late-discovered dependencies.** Run the tanstack-start example in dev (`pnpm turbo run build --filter=@conciv/app` first per AGENTS.md if needed), open a reply with a code block, and watch the Vite log. If Vite reports new dependencies optimized and reloads, add the reported entries (for example `'@conciv/solid-diffs > @pierre/diffs > @pierre/highlights'`) to `EMBED_LATE_DISCOVERED_DEPENDENCIES`. Expected after: no reload.
- [ ] **Step 3: Check nothing is left.** `grep -rn "shiki\|@shikijs" packages apps/storybook --include='*.ts' --include='*.tsx' --include='package.json' | grep -v node_modules | grep -v /dist/` prints only the `--shiki-*` CSS variable names and `shiki-paintless`. `grep -rn "worker" packages/solid-diffs/src packages/ui-kit-chat/src` prints nothing about highlighting.
- [ ] **Step 4: Changeset** `.changeset/one-code-block.md`, patch for `@conciv/app` (and any other published `@conciv/*` package touched: `@conciv/solid-diffs`, `@conciv/ui-kit-chat`, `@conciv/unplugin`): "Every code block, streaming or complete, renders with @pierre/diffs on the Highlights backend; no highlight worker is downloaded." Check: `pnpm conciv-publish check-changesets --require-coverage --base origin/main`.
- [ ] **Step 5: Leftovers from Tasks 1–2.**
  - `SolidCodeStream`: keep the setup promise with the `setUp` marker and return it, so an overlapping fetch does not read `ready` while the setup it skipped later rejects.
  - The plain `<pre>` fallback gets the same padding as the highlighted layout.
  - `preloadCodeHighlighter` logs a rejection instead of dropping it.
  - The double space in `CodeStreamView`'s and `CodeBlockStream`'s class strings.
  - `packages/solid-diffs/tsconfig.json`: drop the `vite/client` types if nothing needs them now.
- [ ] **Step 6: Browser proof, as a video** (the orchestrator; `playwright-cli video-start`, one `video-chapter` per case), saved under `/private/tmp/claude-501/s/343446125706/scratchpad/one-code-block/`. Screenshots are not enough. On the tanstack-start example with a real agent reply streaming:
  - a TypeScript and a Python block coloured while streaming and the same when complete;
  - a fence in an unknown language and one with no language, as plain text;
  - a fence rewritten mid-stream showing only the new text;
  - Stop pressed inside a code block, the block intact and no console error;
  - a failing mermaid diagram falling back to the code block next to one that draws;
  - a tool card with code and a diff card, coloured;
  - the session picker search with a code snippet;
  - light and dark (Focus 5);
  - DevTools with no worker; bytes transferred for the reply on `origin/main` and after.
  - The perf gate: `pnpm --filter @internal/frontend-defaults test:perf` PASS (Focus 4).
- [ ] **Step 7: Gates and commit.** All gates; `pnpm build:affected`. Commit `chore: shiki leaves the widget build and storybook`.

## Execution notes

- Order matters: Task 1 before 2 (`withHighlights`), Task 2 before 2b, 2b before 3 (the renderer file is rewritten in 2).
- The executor reports, per task: the diff, the gates it ran, and why each new assertion fails without the change. The orchestrator runs the tests and records the video.
