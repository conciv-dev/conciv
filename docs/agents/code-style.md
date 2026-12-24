# Code style

Lint (`.oxlintrc.json`, the `conciv/*` rules), oxfmt and the commit hook enforce much of this; the root `AGENTS.md`
repeats only what they do not catch.

- Functions, not classes. (Sole exception: `DelegatingTextAdapter` behind `makeTextAdapter`
  in `packages/harness/src/adapters.ts`, which the library's typing forces.)
- No IIFEs unless explicitly required.
- At most two parameters. A function that wants a third takes one call bundle instead, named for what the
  bundle is rather than `Options` or `Args`: `ensureAgentRow(scope, {nativeId, harnessKind})`, not
  `ensureAgentRow(scope, nativeId, harnessKind)`. Nothing lints this yet, so it is on the reader of a diff.
- No identifier ending in "Of" or "In" (`conciv/no-of-suffix`): name a function with a verb first that says what its
  body does, e.g. `readApprovalAsk`, not `approvalAskOf`. The rule lints both suffixes, but only in the directories it
  is not exempt from, so in an exempt directory the "In" half is on the reader of a diff, the way the two-parameter
  rule is. The files in `packages/backend-app-api/src`, `packages/backend-plugin-api/src`,
  `packages/frontend-plugin-api/src`, `packages/protocol/src/schema`,
  `packages/frontend-defaults/src/runtime/{plugin,persistence}`, `packages/frontend-app-api/src/{plugin,persistence}`
  and `packages/ui-kit-system/src/agent` keep the names they have. A verb with a particle is already verb-first and is
  allowed by name (`popIn`, `swapIn`, `loggedIn`, `onFocusIn`), and the names that predate the "In" half, `imagesIn`
  and twenty-one others, are listed as `PREEXISTING_PLACE_NAMES` in `packages/oxlint-plugin/src/vocabulary.js`:
  renaming one means deleting its entry, and nothing new may join that list.
- Zero code comments in TS/JS (only tool directives like `@ts-`/`eslint-` survive). The
  `conciv/no-comments` lint rule autofix-DELETES anything else, so don't write comments and let lint
  strip them; write self-explanatory code.
- TypeScript is strict (`noUncheckedIndexedAccess`, `verbatimModuleSyntax`, NodeNext). Avoid
  `any`/`as`/`@ts-ignore`.
- Solid: no raw `createSignal`/`createEffect` in new code; use `createMemo`, `createResource`, solid-query,
  or `@solid-primitives/*`; if none fits, say why in the PR and get maintainer sign-off. React (`apps/site`): no `useEffect`/`useLayoutEffect`. Full review laws:
  `.github/skills/code-review/SKILL.md`.
- Styling is UnoCSS classes. Colors come from tokens and a value the theme has is its class (breakpoints use the
  named container variants `@xs`/`@sm`/`@md`/`@lg`, never `@[360px]`); a one-off value is fine as a bracket in its
  component. Add to the preset only what two packages share. No new `.css` files or rules. Spacing and size numbers
  come from the lists in `packages/uno-preset/README.md` (over 56 a size is named, never a number), an icon takes an
  `icon-*` step and never a `size-*`, and no part is hand-sized to fit another.
- oxfmt: no semicolons, single quotes, no bracket spacing, trailing commas, printWidth 120.
