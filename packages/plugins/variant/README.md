# @internal/plugin-variant

## Overview

Variant mode: overlay preview, page query and the variant doctrine. The package is private. Its engine part is
`src/variant.ts`, a `Plugin.define` from `@conciv/backend-plugin-api/effect` exported as `.` and `./server`; its
browser part is `src/plugin-experimental.tsx` (no UI yet: the panel is M-04 scope).

## Interface

- `defineVariantPlugin({capture?})` makes the engine plugin; the default export is `defineVariantPlugin()`.
  `capture` is a `CaptureProvider`, `(request: {anchor?, reason, sessionId}) => Promise<Capture | undefined>`,
  injected here because plugin options are JSON. `undefined` means the page declined. With no provider every
  `page_query` is declined. The rig passes a provider that answers with a fixture or a corpus capture; the
  panel-backed provider (with a Send card) is M-04 scope.
- `DOCTRINE` and `DOCTRINE_VERSION` (`'v0'`) are exported from `.`. The S-01 turn log records the version.
- Agent tools (direct, `codemode: false`): `overlay_preview` and `page_query`. `spec_context` and `spec_record` are
  `@internal/plugin-napl`'s.
- Plugin rpc `variant` (`src/rpc.ts`): method `keep` and event `preview`, which the engine publishes as
  `rpc.variant.preview`. `keep` is never an agent tool. Its handler is M-04 scope: here it answers
  `{outcome: 'refused', refusal: 'receipt-missing'}` to every valid input.
- `./contracts/tools` holds the I-10 schemas (0.16-owned).

## Invariants

- A workspace is in Variant mode when `variant.napl` exists at the engine's directory (`ctx.location.directory`). The
  plugin decides it on every session turn: its `session.prompt` hook (before the turn's tool snapshot) and its
  `session.context` hook look for the file, and when the answer changed they reload the tool and skill registries, so
  the transforms below replay. A `variant.napl` created after boot gives Variant mode on the next turn, and removing it
  gives the registries back. The `variant` rpc is registered at load whatever the mode; outside Variant mode the
  transforms do nothing and the `context` hook returns.
- In Variant mode the tool set is an allowlist (`src/tool-allowlist.ts`): exactly `discover_tools`,
  `execute_typescript`, `overlay_preview`, `page_query`, `skill`, `spec_context`, `spec_record` and `wait_jobs` (code
  mode's continuation tool). The plugin:
  - removes every other tool from the tool registry, whatever its namespace or permission, and the skill `page`,
    through `tool.transform` and `skill.transform`, then adds `overlay_preview` and `page_query`. Removing them from
    the registry takes them out of the code-mode catalogue and out of reach of a call, whether or not a tab is open:
    the page plugin allows its tools per session when a tab opens, and that allow does not bring back a tool that is
    not registered. A `session.context` hook alone could not do it, because code mode tools are not in the request's
    tool list;
  - adds the doctrine to `system` on every model request.
- The plugin must be listed after every plugin that adds tools. Transforms replay in registration order, so a plugin
  that loads later registers its tools again. The `session.context` hook looks at the registry first and fails the
  turn, before any model request, with `variant: <n> tools outside the Variant allowlist are still registered (<id>);
  list the variant plugin after the plugins that add tools`.
- The page plugin has a built-in tool `page_query` (the DOM query). In Variant mode that one is removed and this
  package's `page_query` takes its name, as I-10 names it. Everything else the page plugin registers is gone.
- The tool list a Variant session offers, with the page plugin and the napl plugin loaded (pinned in
  `test/it/variant-session.it.test.ts`; the real page plugin with a tab open gives the same list):
  `discover_tools`, `execute_typescript`, `overlay_preview`, `page_query`, `skill`, `spec_context`, `spec_record`,
  `wait_jobs`. No
  tool name contains `keep`.
- `overlay_preview` reads `src/overlay.ts` and calls `compileOverlaySource` (`@internal/overlay/compile`). It returns
  `{ok: true, overlayHash, a11yWarnings, sensitiveWarnings}` or `{ok: false, errors: [{path, message}]}` with the
  compile errors as they are. A missing file is one error with the path `src/overlay.ts`. On success it publishes
  `rpc.variant.preview` with `{sessionId, overlay, warnings: {a11y, sensitive}}`; on failure it publishes nothing. `attribution`
  is validated by the I-10 schema and has no other use in v0.
- The guard's capture is the last one `page_query` returned in the same session; another session's capture never feeds
  the guard. Without one, guard v0 does nothing, as
  `compileOverlaySource` documents.
- `page_query` hands the provider `{anchor?, reason, sessionId}`, validates what comes back with `CaptureSchema` and
  fails with `page_query: the capture provider returned an invalid capture` when it does not parse. A provider that
  throws fails the call with its message.
- Every tool takes its I-10 schema as its input, so the engine refuses a violating input before the handler runs.
- The doctrine is one string in `src/doctrine.ts` and its first line carries `DOCTRINE_VERSION`. Any change to its
  text is a new version. `test/unit/doctrine.unit.test.ts` pins that it names every op kind and `setAttr` name of
  `@internal/overlay`.
- The package loads by name under plain Node: `@internal/overlay` is a `devDependencies` entry that `tsdown.config.ts`
  bundles into `dist/variant.js`, and `oxc-parser` and `parse5` are `dependencies`.

## Side Effects

- `build` script (`package.json`): writes dist/ and `src/.generated/css.ts`.
- `overlay_preview` reads `src/overlay.ts` in the engine's directory. Nothing in this package writes a file.

## Verification

- `turbo run test --filter=@internal/plugin-variant` (builds first), `turbo run typecheck --filter=@internal/plugin-variant`,
  then `pnpm lint` and `pnpm format` at the repo root. The suite needs no napl binary: the napl plugin is loaded for
  its two spec tools, and none of them is called.
- `test/it/variant-session.it.test.ts` drives a real engine with the scripted model: the tool list, the doctrine, the
  page tools and skill that are gone, a plain workspace that is untouched, and the fail-closed order check.
  `test/it/variant-tools.it.test.ts` drives `overlay_preview`, `page_query` and `variant.keep` the way the agent and
  the panel reach them. `test/unit` holds the doctrine and the allowlist predicate. The page plugin is stood in for by
  `test/utils/page-stand-in.ts`, which registers tools with the same namespace, permission and skill shape; the real
  one is not a dependency of this package.
- The contract schemas keep their own fixtures and test (`test/fixtures/i-10`, `test/unit/tools.unit.test.ts`).
