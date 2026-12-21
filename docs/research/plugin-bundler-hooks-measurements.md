# Measurements: a lifted bundler hook on Vite and on Turbopack

Readings from running servers in this worktree, branch `feat/plugin-definition-split`. Every number below is a
readout, not a reasoning; where something could not be measured it says so. All probes were reverted and every server
was stopped by its own pid.

## Q1 — build-time I/O inside a Turbopack loader

**Measured in** `apps/examples/nextjs-app` (Next 16.4.3, Turbopack), with the built loader
`packages/unplugin/dist/nextjs/prelude-loader.js` patched to append one record per worker to
`/tmp/q1-loader.ndjson`, then restored.

```sh
rm -rf .next
CONCIV_HOME=/tmp/q1-home pnpm exec next dev --port 31800      # exited 1 on the npm security advisory, as documented
CONCIV_HOME=/tmp/q1-home nohup pnpm exec next dev --port 31800 &   # pid 56753
curl -s --max-time 120 http://localhost:31800/                # http 200
```

One of two identical records, one per loader worker:

```json
{
  "resourcePath": "…/apps/examples/nextjs-app/instrumentation.ts",
  "pid": 56773,
  "ppid": 56772,
  "argv1": "…/.next/dev/build/chunks/pool_entry-[turbopack-node]_transforms_webpack-loaders_ts_21971j8nic2qx._.js",
  "readFileBytes": 113456,
  "importMetaUrl": "file:///…/packages/unplugin/dist/nextjs/prelude-loader.js",
  "dirnameType": "undefined",
  "requireFromImportMeta": "function",
  "cwd": "…/apps/examples/nextjs-app",
  "conciv_env_options": "{\"plugins\":[\"./node_modules/@conciv/plug",
  "unpluginImport": "object",
  "unpluginKeys": "esbuild,rollup,vite,rolldown,webpack,rspack,rsbuild,farm,unloader,bun,raw",
  "bootKeys": "makeEngineBooter",
  "engineFromBoot": "undefined",
  "stateDir": "…/apps/examples/nextjs-app/.conciv",
  "serverJson": "THREW: Error: ENOENT: no such file or directory, open '…/.conciv/server.json'"
}
```

`ps` on those pids: `56772 next-server (v16.4.3)`, `56773 node …pool_entry-[turbopack-node]_transforms_webpack-loaders…`
— the loader runs in a child process of the dev server.

Works in the loader: synchronous `readFileSync` of a path inside a plugin's package (113,456 bytes of viewport's
emitted early half), `import.meta.url` resolving to the loader's own file, `createRequire(import.meta.url)`,
`process.cwd()` as the app directory, and `process.env.CONCIV_OPTIONS`, so the resolved config does cross into the
worker.

Cannot: `__dirname` is `undefined` (the loader is ESM). The engine is unreachable by three separate routes, each
measured — a different process, so `import('../index.js')` returns a fresh unplugin factory whose only keys are
bundler adapters; `core/boot.js` exports nothing but `makeEngineBooter`; and `.conciv/server.json`, the
out-of-process route, throws `ENOENT` because the Next app has no such file at all.

**Conclusion.** A lifted hook can do file I/O and resolve paths relative to itself inside a Turbopack loader, but it
has no `__dirname` and no engine — not a stale engine: no handle and no address to find one. Anything needing the
engine must be computed in the config, where resolution works, and passed to the loader as options.

**Not measured.** Whether Turbopack honours a promise returned from the loader; only synchronous reads were proven.

## Q2 — does `enforce` order the injected page code?

**Measured in** `e2e/vite-react` with two injecting plugins, `@conciv/plugin-viewport` and the `early-boom` fixture.
Each early half pushes its position into `globalThis.__order` (patched in the gitignored build artifact and in the
untracked `.conciv-e2e` plugin copy). Server started on 31801 with
`pnpm exec vite --port 31801 --strictPort --force`; the page was read with a throwaway Playwright script in `/tmp`.

| run | change                                                          | `globalThis.__order`                                                                                                     |
| --- | --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| A   | baseline, config order `viewport … early-boom`, both `'pre'`    | `early-boom:module, early-boom:beforeRegister, viewport:module, viewport:beforeRegister, probe-dep:module, app:main.tsx` |
| B   | early-boom's emitted `definition.enforce` → `'post'`            | identical to A, and identical again on a second page load in the same server                                             |
| C   | config entries reversed (`early-boom … viewport`), both `'pre'` | `viewport:module, viewport:beforeRegister, early-boom:module, early-boom:beforeRegister, probe-dep:module, app:main.tsx` |

The transformed app module in run C shows the mechanism:

```js
import '/node_modules/conciv-early/plugin-viewport.js?v=ac7d51f3'
import '/node_modules/conciv-early/early-boom.js?v=ac7d51f3'
import '/node_modules/conciv-early/app.js?v=ac7d51f3'
```

**Conclusion.** `enforce` does not order injected page code at all: flipping it to `'post'` changed nothing, because
`preludeSpecifiers` never reads it — `enforce` reaches only the host, which orders `beforeRegister` inside the widget.
What breaks the tie is config order, reversed, with the built-in always last: `preludeSpecifiers` returns
`[built-in, ...config order]` and `addPrelude` folds with `prelude.reduce(withRuntimeImport, code)`, where each
prepend puts its line on top, so the last specifier is evaluated first. It is deterministic and stable — identical
across two loads in one server and across runs with the same config. Unlike the old engine-list path it is controlled
in one place, so making `enforce` decide would be a sort in `prelude.ts` over the `definition.enforce` each emitted
early half already exports. The present fold puts the built-in's early half — the page plugin's React bridge — last
of the three.

**Not measured.** Ordering between two early halves that both want to patch the same global; only their evaluation
order was read.

## Q3 — does the prelude beat code inside an optimized dependency?

**Measured in** the same `e2e/vite-react` runs, with a throwaway package `node_modules/probe-dep/` recording what it
sees at module scope, imported from `src/main.tsx`. Vite served it from `/node_modules/.vite/deps/probe-dep.js?v=…`,
confirmed pre-bundled from the page's own resource timings.

```json
"probeDep": {
  "viewportHandle": true,
  "earlyMarkers": ["early-boom", "viewport", "conciv.page"],
  "orderBefore": ["early-boom:module", "early-boom:beforeRegister",
                  "viewport:module", "viewport:beforeRegister", "probe-dep:module"]
},
"optimizedProbe": ["http://localhost:31801/node_modules/.vite/deps/probe-dep.js?v=b02ebd0d"]
```

The served `src/main.tsx`, which is why:

```js
import '/node_modules/conciv-early/early-boom.js?v=58a30607'
import '/node_modules/conciv-early/plugin-viewport.js?v=58a30607'
import '/node_modules/conciv-early/app.js?v=58a30607'
import {seenAtModuleScope} from '/node_modules/.vite/deps/probe-dep.js?v=b02ebd0d'
import __vite__cjsImport4_react from '/node_modules/.vite/deps/react.js?v=684d189b'
import __vite__cjsImport5_reactDom_client from '/node_modules/.vite/deps/react-dom_client.js?v=1fa0f67c'
```

**Conclusion.** The early half wins. An optimized dependency's chunk never passes through the transform and does not
have to: the injected imports are prepended to the app module that imports it and sit ahead of every dependency
import in the rewritten source, so by ESM evaluation order all three early halves have run before the optimized
dependency's body. The same readout settles something stronger, never measured on Vite before: React itself is
imported after the early halves in that module, so the page plugin's bridge does get its hook in before React's
module body runs.

**Not measured.** A dependency reached from outside the app's own scripts. `isAppModule` claims only scripts under the
project root and outside `node_modules`, so a dependency pulled in by something else has no injected import above it;
that case was not constructed.
