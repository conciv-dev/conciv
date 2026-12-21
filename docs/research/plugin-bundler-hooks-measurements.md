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

## Q4 — can a file written inside a Turbopack loader be read by the engine in the same run?

**Measured in** `apps/examples/nextjs-app`, with the built loader patched to write
`<project>/.conciv-probe/loader.json` on every call — a run id, the pid, a count of loader invocations, a timestamp,
the last resource it saw, and the run id it found in any file already there. The reader was an external `cat` and
`stat` on the same filesystem the dev server process sees, which answers what a plain-file reader in the engine would
see; nothing was read from inside the engine process itself.

Cold start, `.next` removed, first page load:

```json
{
  "runId": "1797814687640-85052",
  "pid": 85052,
  "invocations": 12,
  "writtenAt": "2026-12-21T00:58:39.345Z",
  "lastResource": "…/apps/examples/nextjs-app/app/probe-module.ts",
  "sawPrevious": "1797814687640-85052"
}
```

Second page load, same server: the file is byte-identical — `invocations` still 12, `writtenAt` unchanged. The
loader did not run again.

Same server, file deleted, third load with a changed query string: the file is **not** recreated
(`cat: …/loader.json: No such file or directory`).

Dev server restarted with `.next` kept, file still deleted, page served `http 200`: the file is **not** recreated —
`.conciv-probe/` is an empty directory dated from the cold run.

**Conclusion.** Within one cold run the publication works: the loader writes and a reader on the engine side can read
it immediately. Across anything else it does not. Turbopack serves cached loader output, so a second load in the same
server, and a restart with `.next` kept, both produce a page with no loader call at all — and therefore no file. An
engine-side reader cannot rely on a file a lifted hook writes: it is present only until the cache is warm, and absent
with no signal after that. A design that publishes a hook's result back to the engine needs the engine to own the
write, or to treat a missing file as normal and recompute.

**Not measured.** Whether `turbopack.rules` carries a cache key that could be varied to force the loader to re-run,
and the webpack (non-Turbopack) Next path.

## Q5 — does one emitted hook module behave identically under both paths?

**Measured** with one hook file shared by both sides (`transform(code, id)` prepending
`globalThis.__hookMarker = <id>;`) and one input file whose 109 bytes are byte-identical in both apps
(`probe-module.ts`). The built Vite-side `addPrelude` and the built Turbopack loader were patched to load that same
file, apply it before the prelude import, and record what they received and emitted.

Turbopack, for `app/probe-module.ts`:

```json
{
  "side": "turbopack",
  "id": "…/apps/examples/nextjs-app/app/probe-module.ts",
  "hookError": null,
  "codeLength": 109,
  "codeHead": "export const PROBE = 'conciv-hook-probe'\n\nexport function probeValue(): string {\n  return `${PROBE}:value`\n}\n",
  "outHead": "import \"conciv-early/app\"\nglobalThis.__hookMarker = \"…/app/probe-module.ts\";\nexport const PROBE = 'conciv-hook-probe'…"
}
```

Vite, for `src/probe-module.ts`:

```json
{
  "side": "vite",
  "id": "…/e2e/vite-react/src/probe-module.ts",
  "hookError": null,
  "codeLength": 109,
  "codeHead": "export const PROBE = 'conciv-hook-probe'\n\nexport function probeValue(): string {\n  return `${PROBE}:value`\n}\n",
  "outHead": "import \"conciv-early/early-boom\"\nimport \"conciv-early/plugin-viewport\"\nimport \"conciv-early/app\"\nglobalThis.__hookMarker = \"…/src/probe-module.ts\"…"
}
```

and the module Vite served, showing its own TypeScript transform running after the hook:

```js
import '/node_modules/conciv-early/early-boom.js?v=b5624077'
import '/node_modules/conciv-early/plugin-viewport.js?v=b5624077'
import '/node_modules/conciv-early/app.js?v=b5624077'
globalThis.__hookMarker = '…/e2e/vite-react/src/probe-module.ts'
export const PROBE = 'conciv-hook-probe'
```

What agrees, character for character once the path is substituted: the id shape (an absolute path, no query, on both),
the code the hook receives (109 bytes of raw TypeScript, before any other transform, on both — our Vite part is
`enforce: 'pre'`, and the loader runs on the raw file), and the hook's own output.

What differs:

- **Calls per module.** Vite called the hook once each for four app scripts (`main.tsx`, `probe-module.ts`,
  `App.tsx`, `viewport-probe.ts`). Turbopack called it 16 times over five files — `instrumentation.ts` eight times,
  the others twice each — because every configured prelude is its own loader pass and each graph (server, client)
  compiles separately.
- **Composition.** Vite applies every prelude specifier in one pass, so one hook call sees them all. Turbopack chains
  one loader per specifier, each receiving the previous pass's output, so a hook that inserts a line inserts it once
  per pass.
- **Loading the hook.** On Turbopack a top-level `await import()` of an ESM hook made the loader module unloadable and
  Next reported `MODULE_UNPARSABLE: Could not parse module '[project]/apps/examples/nextjs-app/instrumentation.ts',
  file not found` for the resource. Moving the ESM `await import()` **inside** an async loader function worked: 16
  records, `hookError: null` on every one, page `http 200`. So the loader function may be async and Turbopack awaits
  it; only the loader module's own top level may not.

**Conclusion.** The same emitted hook module does behave identically where it matters — same id shape, same input
text, same output — so one lifted transform can serve both paths, provided it is loaded from inside the loader
function rather than at its module top level, and provided it tolerates being called several times per module and
once per prelude on the Turbopack side. Idempotence is a requirement of the shape, not an optimisation.

**Not measured.** A hook that needs the _post_-transform code (both paths gave it the raw source), a hook returning a
promise of its own, the webpack and rspack adapters of the same part, and whether Turbopack's loader order is stable
when several loaders are attached by different rules.

## Q6 — can a Turbopack loader reach the engine over its rpc socket?

Q1 concluded the engine was unreachable from a loader, but it only tried three routes and never tried the address.
This one does. **Measured in** `apps/examples/nextjs-app` with the built loader patched to read
`process.env.CONCIV_OPTIONS`, take the port out of it, and `fetch` the engine's own unauthenticated health route
(`/health`, `packages/backend-defaults/src/engine/app.ts:397`, defined before any auth middleware), from an **async**
loader function. Every readout below is from that patched loader; it was restored and the package rebuilt afterwards.

### 1. Is `CONCIV_OPTIONS` there, and what port does it name?

```json
{
  "optionsPresent": true,
  "optionsLength": 195,
  "port": 25017,
  "parseError": null,
  "optionsVerbatim": "{\"plugins\":[\"./node_modules/@conciv/plugin-test-runner\",\"./node_modules/@conciv/plugin-tanstack\",\"./node_modules/@conciv/plugin-viewport\",\"./node_modules/@conciv/plugin-whiteboard\"],\"port\":25017}"
}
```

Yes — the loader worker inherits the config's environment whole, and the port is in it, read exactly as
`loadedEnginePort()` reads it.

### 2. Does a fetch from inside the loader get an answer?

```
5 layout.tsx                | spec: conciv-early/app             | ok: True | status: 200 | ms: 6
6 layout.tsx                | spec: conciv-early/plugin-viewport | ok: True | status: 200 | ms: 1
7 page.tsx                  | spec: conciv-early/app             | ok: True | status: 200 | ms: 1
8 page.tsx                  | spec: conciv-early/plugin-viewport | ok: True | status: 200 | ms: 0
9 instrumentation-client.ts | spec: conciv-early/app             | ok: True | status: 200 | ms: 2
10 instrumentation-client.ts| spec: conciv-early/plugin-viewport | ok: True | status: 200 | ms: 2

body: {"ok":true,"harness":"claude","id":"eng_29628aa0b0014kHFK7mwYaa944"}
```

Confirmed from the shell against the same port while that server ran:

```sh
$ lsof -ti tcp:25017 -sTCP:LISTEN
17847                                   # the next-server process itself
$ curl -s http://127.0.0.1:25017/health
{"ok":true,"harness":"claude","id":"eng_29628aa0b0014kHFK7mwYaa944"}
```

**Yes.** A loader reaches the running engine over loopback in 0–6 ms and gets the engine's own answer, including its
id. The engine has no handle in that process, but it has an address, and the address answers.

### 3. Cold start versus warm

Cold (`.next` removed): 10 loader calls for one page load — five modules, each compiled once per configured prelude —
of which the first four (all `instrumentation.ts`) were refused and the last six answered 200.

Warm restart with `.next` kept, **loader file changed** since the cold run: 6 calls, and the very first one answered in
16 ms, because `instrumentation.ts` came from cache and the engine was already up.

Warm restart with `.next` kept and the **loader file untouched**: the page served `http 200` and the report file was
never created — `wc: /tmp/q6-loader.ndjson: open: No such file or directory`. **Zero loader calls.**

That last pair refines Q4: Turbopack's loader cache keys on the loader's own content. An unchanged loader on a warm
start does not run at all, which is why Q4's file was never rewritten; a changed loader invalidates the cache and runs
again. So "the loader can call the engine" is true only of the runs where the loader runs, and whether it runs is not
something the hook controls.

### 4. The window before the engine is up

The engine boots from Next's instrumentation, so the modules compiled to get there run first. With absolute
timestamps per call and a shell watcher polling `lsof -ti tcp:25017 -sTCP:LISTEN` every 100 ms:

```
2026-12-21T01:16:17.862Z  call 1  instrumentation.ts  ECONNREFUSED  (13 ms)
2026-12-21T01:16:17.877Z  call 2  instrumentation.ts  ECONNREFUSED  (1 ms)
2026-12-21T01:16:18.050Z  call 3  instrumentation.ts  ECONNREFUSED  (1 ms)
2026-12-21T01:16:18.053Z  call 4  instrumentation.ts  ECONNREFUSED  (1 ms)
2026-12-21T01:16:18.660Z  engine starts listening on 25017            ← port watcher
…
2026-12-21T01:16:53.059Z  call 5  layout.tsx          200  (5 ms)
2026-12-21T01:16:53.172Z  call 10 instrumentation-client.ts  200  (2 ms)
```

The window is the compilation of `instrumentation.ts` itself plus a few hundred milliseconds — about **800 ms** here,
from the first loader call to the engine's listener. Inside it the call fails **instantly** with `ECONNREFUSED`
(0–13 ms), not a hang, so an unguarded call costs nothing but an error.

Waiting it out from the loader, however, deadlocks the thing you are waiting for. An earlier version of this probe
polled `/health` for 20 s on its first call, which was a call on `instrumentation.ts` — the module whose compilation
boots the engine. All 80 attempts were refused (`firstOkAfterMs: null`), because the engine could not start until the
module finished compiling, and the module could not finish until the poll gave up.

### 5. Is an async loader honoured for a fetch?

Every readout in this section comes from a loader function declared `async` that awaits `fetch` before returning, and
every page load returned `http 200`. Part 8's finding holds for I/O as well as for `import()`: the loader function may
await; only the loader module's top level may not.

### Cost, since the answer is yes

A cold page load of this three-file app invoked the loader **10 times** (5 modules × 2 configured preludes), 14 times
across the two starts Next requires. A naive publish-per-module would therefore make one engine call per module per
configured plugin — ten for a page with three source files, growing with both — and in this app six of those ten
answer, four cannot.

**Conclusion.** Yes: a Turbopack loader can reach the engine over its own rpc socket and get an answer, because
`CONCIV_OPTIONS` carries the port into the worker. It is usable for a read, with three conditions a design has to
respect: calls made while `instrumentation.ts` compiles are refused for about 800 ms and must be tolerated rather than
awaited, the loader may not run at all on a warm start so no exchange can be required for correctness, and the call
count is per module per plugin, so anything chatty needs a cache in the worker.

**Not measured.** An authenticated rpc procedure (only the unauthenticated `/health` was called, so nothing proves a
loader can call a procedure needing the engine token, which is not in `CONCIV_OPTIONS`); a write that changes engine
state; the webpack (non-Turbopack) Next path; and whether the port in `CONCIV_OPTIONS` can go stale when the engine
picks a different port than the config recorded.
