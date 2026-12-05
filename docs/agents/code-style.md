# Code style

Lint (`.oxlintrc.json`, the `conciv/*` rules), oxfmt and the commit hook enforce much of this; the root `AGENTS.md`
repeats only what they do not catch.

- Functions, not classes. (Sole exception: `DelegatingTextAdapter` behind `makeTextAdapter`
  in `packages/harness/src/adapters/adapters.ts`, which the library's typing forces.)
- No IIFEs unless explicitly required.
- No identifier ending in "Of" (`conciv/no-of-suffix`): name a function with a verb first that says what its body does,
  e.g. `readApprovalAsk`, not `approvalAskOf`. Files copied from opencode in `packages/backend-app-api/src`,
  `packages/frontend-plugin-api/src` and `packages/frontend-defaults/src/runtime/{plugin,persistence}` keep the source's names, as do the files ported from ui-sdk in `packages/ui-kit-system/src/agent`.
- Zero code comments in TS/JS (only tool directives like `@ts-`/`eslint-` survive). The
  `conciv/no-comments` lint rule autofix-DELETES anything else, so don't write comments and let lint
  strip them; write self-explanatory code.
- TypeScript is strict (`noUncheckedIndexedAccess`, `verbatimModuleSyntax`, NodeNext). Avoid
  `any`/`as`/`@ts-ignore`.
- Solid: no raw `createSignal`/`createEffect` in new code; use `createMemo`, `createResource`, solid-query,
  or `@solid-primitives/*`; if none fits, say why in the PR and get maintainer sign-off. React (`apps/site`): no `useEffect`/`useLayoutEffect`. Full review laws:
  `.github/skills/code-review/SKILL.md`.
- Styling is UnoCSS classes only, from the preset's existing tokens: no new `.css` files or rules, no arbitrary
  values where a token exists (breakpoints use the named container variants `@xs`/`@sm`/`@md`/`@lg`, never
  `@[360px]`; motion uses the preset `anim-*` shortcuts).
- oxfmt: no semicolons, single quotes, no bracket spacing, trailing commas, printWidth 120.
