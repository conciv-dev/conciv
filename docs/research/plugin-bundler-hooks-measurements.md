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
emitted hooks half), `import.meta.url` resolving to the loader's own file, `createRequire(import.meta.url)`,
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

**Measured in** `e2e/vite-react` with two injecting plugins, `@conciv/plugin-viewport` and the `hook-boom` fixture.
Each hooks half pushes its position into `globalThis.__order` (patched in the gitignored build artifact and in the
untracked `.conciv-e2e` plugin copy). Server started on 31801 with
`pnpm exec vite --port 31801 --strictPort --force`; the page was read with a throwaway Playwright script in `/tmp`.

| run | change                                                         | `globalThis.__order`                                                                                                   |
| --- | -------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| A   | baseline, config order `viewport … hook-boom`, both `'pre'`    | `hook-boom:module, hook-boom:beforeRegister, viewport:module, viewport:beforeRegister, probe-dep:module, app:main.tsx` |
| B   | hook-boom's emitted `definition.enforce` → `'post'`            | identical to A, and identical again on a second page load in the same server                                           |
| C   | config entries reversed (`hook-boom … viewport`), both `'pre'` | `viewport:module, viewport:beforeRegister, hook-boom:module, hook-boom:beforeRegister, probe-dep:module, app:main.tsx` |

The transformed app module in run C shows the mechanism:

```js
import '/node_modules/@conciv/hooks/plugin-viewport.js?v=ac7d51f3'
import '/node_modules/@conciv/hooks/hook-boom.js?v=ac7d51f3'
import '/node_modules/@conciv/hooks/app.js?v=ac7d51f3'
```

**Conclusion.** `enforce` does not order injected page code at all: flipping it to `'post'` changed nothing, because
`preludeSpecifiers` never reads it — `enforce` reaches only the host, which orders `beforeRegister` inside the widget.
What breaks the tie is config order, reversed, with the built-in always last: `preludeSpecifiers` returns
`[built-in, ...config order]` and `addPrelude` folds with `prelude.reduce(withRuntimeImport, code)`, where each
prepend puts its line on top, so the last specifier is evaluated first. It is deterministic and stable — identical
across two loads in one server and across runs with the same config. Unlike the old engine-list path it is controlled
in one place, so making `enforce` decide would be a sort in `prelude.ts` over the `definition.enforce` each emitted
hooks half already exports. The present fold puts the built-in's hooks — the page plugin's React bridge — last
of the three.

**Not measured.** Ordering between two plugins whose hooks both want to patch the same global; only their evaluation
order was read.

## Q3 — does the prelude beat code inside an optimized dependency?

**Measured in** the same `e2e/vite-react` runs, with a throwaway package `node_modules/probe-dep/` recording what it
sees at module scope, imported from `src/main.tsx`. Vite served it from `/node_modules/.vite/deps/probe-dep.js?v=…`,
confirmed pre-bundled from the page's own resource timings.

```json
"probeDep": {
  "viewportHandle": true,
  "hookMarkers": ["hook-boom", "viewport", "conciv.page"],
  "orderBefore": ["hook-boom:module", "hook-boom:beforeRegister",
                  "viewport:module", "viewport:beforeRegister", "probe-dep:module"]
},
"optimizedProbe": ["http://localhost:31801/node_modules/.vite/deps/probe-dep.js?v=b02ebd0d"]
```

The served `src/main.tsx`, which is why:

```js
import '/node_modules/@conciv/hooks/hook-boom.js?v=58a30607'
import '/node_modules/@conciv/hooks/plugin-viewport.js?v=58a30607'
import '/node_modules/@conciv/hooks/app.js?v=58a30607'
import {seenAtModuleScope} from '/node_modules/.vite/deps/probe-dep.js?v=b02ebd0d'
import __vite__cjsImport4_react from '/node_modules/.vite/deps/react.js?v=684d189b'
import __vite__cjsImport5_reactDom_client from '/node_modules/.vite/deps/react-dom_client.js?v=1fa0f67c'
```

**Conclusion.** The half the page loads wins. An optimized dependency's chunk never passes through the transform and does not
have to: the injected imports are prepended to the app module that imports it and sit ahead of every dependency
import in the rewritten source, so by ESM evaluation order all three halves have run before the optimized
dependency's body. The same readout settles something stronger, never measured on Vite before: React itself is
imported after those halves in that module, so the page plugin's bridge does get its hook in before React's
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
  "outHead": "import \"@conciv/hooks/app\"\nglobalThis.__hookMarker = \"…/app/probe-module.ts\";\nexport const PROBE = 'conciv-hook-probe'…"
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
  "outHead": "import \"@conciv/hooks/hook-boom\"\nimport \"@conciv/hooks/plugin-viewport\"\nimport \"@conciv/hooks/app\"\nglobalThis.__hookMarker = \"…/src/probe-module.ts\"…"
}
```

and the module Vite served, showing its own TypeScript transform running after the hook:

```js
import '/node_modules/@conciv/hooks/hook-boom.js?v=b5624077'
import '/node_modules/@conciv/hooks/plugin-viewport.js?v=b5624077'
import '/node_modules/@conciv/hooks/app.js?v=b5624077'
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
5 layout.tsx                | spec: @conciv/hooks/app             | ok: True | status: 200 | ms: 6
6 layout.tsx                | spec: @conciv/hooks/plugin-viewport | ok: True | status: 200 | ms: 1
7 page.tsx                  | spec: @conciv/hooks/app             | ok: True | status: 200 | ms: 1
8 page.tsx                  | spec: @conciv/hooks/plugin-viewport | ok: True | status: 200 | ms: 0
9 instrumentation-client.ts | spec: @conciv/hooks/app             | ok: True | status: 200 | ms: 2
10 instrumentation-client.ts| spec: @conciv/hooks/plugin-viewport | ok: True | status: 200 | ms: 2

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

## Q7 — can a loader call an authenticated engine procedure?

The engine authenticates an rpc caller with a token it mints at start and writes to `<project>/.conciv/server.json`
alongside the port; the CLI reads exactly that (`packages/cli/src/engine-origin.ts`, `discoveredEngine`), and
`makeRpcClient(origin, {token})` puts it in the `conciv_auth_token` query parameter. `/health` is in `OPEN_PATHS`
(`engine-login.ts:35`); everything else is gated.

**Measured in** `apps/examples/nextjs-app`. The built Next config was patched to read that file where it runs and pass
the token to the loader through the same `turbopack.rules` options that already carry the specifier; the built loader
was patched to call the real `sessions.list` procedure through the real `@conciv/client`, three ways — with the
config's token, with no token, and with the token it read from `.conciv/server.json` itself at loader time.

```
--- call 5  page.tsx  @conciv/hooks/app
    configToken cc5c3a56… | tokenOnDiskNow 9cf7bbde… | sameToken False
    sessionsListWithConfigToken -> {"ok": false, "name": "MalformedResponseError", "message": "unauthorized"}
    sessionsListNoToken         -> {"ok": false, "name": "MalformedResponseError", "message": "unauthorized"}
    sessionsListWithDiskToken   -> {"ok": true,  "result": "{\"sessions\":[],\"next\":null}"}
```

The config-time reads, all three from the same cold run, against the token the engine wrote afterwards:

```
2026-12-21T01:36:05.864Z  next.config read token cc5c3a56…
2026-12-21T01:36:08.960Z  next.config read token cc5c3a56…
2026-12-21T01:36:23.869Z  next.config read token cc5c3a56…
engine of this run wrote   9cf7bbde…     (port 25017 both times)
```

**Conclusion.** Yes — a loader can call an authenticated procedure and the engine answers it, but **not with a
credential handed down from the config**. The engine mints a new token every start and `withConciv` runs before that
start, so the config can only read the previous run's token, which the engine refuses as `unauthorized` exactly as it
refuses no token at all. The credential has to be read at loader time from `.conciv/server.json`, which works, and
which means the loader needs filesystem access to the project rather than a value in its options. The port is stable
across restarts (25017 both times) and comes through `CONCIV_OPTIONS`; the token is not in `CONCIV_OPTIONS` at all.

**Not measured.** Whether a token could be pinned by configuration so the config and the engine agree, and whether the
engine would accept a token minted by the config before boot; both are design changes, not readings.

## Q8 — can a loader write engine state?

Two real writes were tried from inside the loader with the live token, no procedure invented.

`logs.write`, the procedure the widget's own log writer uses, was **accepted**:

```
WRITE OK on call 5 layout.tsx -> {"ok": true, "result": "{\"ok\":true}"} | marker q8-write-1797817053801
```

but could not be proved to have landed: `logs.query({text: marker})` and an unfiltered `logs.query({limit: 300})`
from a second process both returned `0` rows, and the marker appears nowhere in the dev server's output
(`grep -c "$MARKER" /tmp/q8.log` → `0`). Since the unfiltered query also returned nothing, the query path in this app
answers nothing at all, so this proves neither that the write landed nor that it did not.

`sessions.create` was then used instead, because its effect is readable through `sessions.list`:

```
CREATE OK on call 5 layout.tsx -> {"sessionId":"ses_d69beab1fffeEWTmaHaJ953wFV","session":{"id":"ses_d69beab1fffeEWTmaHaJ953wFV","title":"New session",…}}
```

and from a **second process**, against the same engine:

```json
{
  "pid": 55786,
  "port": 25017,
  "count": 6,
  "ids": [
    "ses_d69bea9d1ffepPM38I8FIt1TYn",
    "ses_d69bea9e9fferqcqEhtziUwzj5",
    "ses_d69beaaa1ffexQzx8HqALneaIp",
    "ses_d69beaab3ffehIU3Uvx3NqHO05",
    "ses_d69beaad7ffenSCTR4VASFesin",
    "ses_d69beab1fffeEWTmaHaJ953wFV"
  ]
}
```

**Conclusion.** Yes — a loader can write engine state through an authenticated procedure, and the write lands and is
visible to another process. The six sessions in that listing are the cost made visible: one per loader call that got
past the window, from a single page load of a three-file app.

**Not measured.** Whether `logs.write` landed (the read-back path answered nothing in this app), and any write that
needs a session or an approval.

## Q9 — what a hook that tolerates the window loses

Same cold runs as Q7, with every loader call probing the engine, grouped by server start:

```
run A, start 1 | 8 calls
   in-window (engine refused): ['instrumentation.ts']   4 calls
   after window:               ['layout.tsx', 'page.tsx']  4 calls
run A, start 2 | 2 calls
   in-window: []  0 calls      after window: ['instrumentation-client.ts']  2 calls

run B, start 1 | 4 calls       in-window: ['instrumentation.ts']  4 calls, after window: none
run B, start 2 | 10 calls      in-window: ['instrumentation.ts']  4 calls
                               after window: ['layout.tsx', 'page.tsx', 'instrumentation-client.ts']  6 calls
```

**Conclusion.** Exactly one module transforms inside the window — `instrumentation.ts` — and it takes four of the ten
loader calls, two preludes over two graph compilations. It does **not** transform again later in the same run. So a
publish-on-transform design silently drops precisely one file, and it is the file that starts the widget and boots the
engine: the module a publisher would most want to know about. Everything else in the app's graph transforms after the
engine is up.

**Not measured.** An app with more modules in the instrumentation graph, where the window would cover more than one
file, and whether an HMR edit of `instrumentation.ts` re-transforms it inside a later window.

## Q10 — can anything tell a warm build from a skipped publication?

**Measured** across four starts of the same app with the loader file untouched between them.

```
cold start (.next removed), page load      → 14 loader calls
restart, .next kept, nothing touched       → 14 loader calls
restart, .next kept, nothing touched       →  0 loader calls      (page still http 200)
```

The build output, read after the start that made zero calls:

```sh
$ grep -rl '@conciv/hooks' apps/examples/nextjs-app/.next | wc -l
24
```

and the only thing naming the loader anywhere in `.next` is a server chunk carrying the config
(`[root-of-the-server]__1zge2g2svssbx._.js` and its map), which is present whether or not the loader ran.

**Conclusion.** Nothing distinguishes them, and the readings are worse than that: whether a given restart runs the
loader is not predictable from the outside — the same "restart with `.next` kept" produced 14 calls once and 0 the
next time. The output cannot tell the cases apart because the _effect_ survives in the cache: the injected import is
in 24 files of the warm build, so the page behaves identically while the loader's side effects did not happen. The
engine has no record either, since a loader run leaves nothing behind (Q4). **A publish design cannot detect that a
publication was skipped**, which means it cannot be made safe by retry or by warning — only by not requiring the
publication.

**Not measured.** What exactly invalidates Turbopack's loader cache, beyond the earlier finding that editing the
loader file does; and whether a Turbopack trace (`--internal-trace`) records loader invocations in a form the engine
could read.

## Q11 — the webpack path on Next

```sh
rm -rf .next
CONCIV_HOME=/tmp/q11-home pnpm exec next dev --webpack --port 31800   # twice, advisory exit first
curl -s --max-time 240 http://localhost:31800/        # webpack load: http 200 in 7.15s
```

```
loader calls on webpack: wc: /tmp/q10-loader.ndjson: open: No such file or directory   (never ran)
grep -rl "@conciv/hooks" .next/static   → nothing
grep -c "@conciv/hooks" page.html       → 0
```

**Conclusion.** On `next dev --webpack` the prelude does not arrive at all: the loader is attached only through
`turbopack.rules`, and `withConciv`'s webpack hook does nothing but alias the edge entries and reorder
instrumentation. The app still serves and the widget still starts, because `instrumentation-client.ts` imports it
directly, but no plugin's hooks reach the app's module graph and no lifted hook runs. Cold and warm are the same there:
zero either way.

**Not measured.** Whether attaching the unplugin's own webpack adapter inside `withConciv` would fix it; that is an
implementation, not a reading.

### Q11 follow-up — closed, and not the way this note proposed

The fix this section named was tried first and the app refused it. Importing `createUnplugin` in `core/nextjs.ts`
puts `unplugin` in the instrumentation bundle, because `instrumentation.ts` imports `@conciv/it/plugin/nextjs`, and
webpack then reports a critical dependency and the hook dies before the server listens:

```
Critical dependency: Accessing import.meta directly is unsupported (only property access or destructuring is supported)
Import trace for requested module:
  ../../../packages/unplugin/dist/prelude-DySj0zMw.js
  ../../../packages/unplugin/dist/nextjs.js
  ../../../packages/it/dist/plugin/nextjs.js
TypeError: An error occurred while loading instrumentation hook: The "paths[0]" argument must be of type string.
  code: 'ERR_INVALID_ARG_TYPE'
```

What shipped instead attaches the **same loader the Turbopack path already ships** as a webpack `module.rules` entry,
from one `preludeLoaders` call, so there is still one injection mechanism and no bundler factory in the server's own
graph.

The two bundlers compose a loader chain in opposite directions, which the first working build exposed. With the
specifier list in its natural order, webpack produced:

```
order in the client chunk: @conciv/hooks/app, @conciv/hooks/plugin-viewport
window.__concivHooks:      ["conciv.page", "viewport"]
```

while Turbopack, measured in the same app on the same commit, produced the reverse, which is also what the Vite fold
gives:

```
window.__concivHooks:      ["viewport", "conciv.page"]     reactRenderers: 3
```

So the webpack `use` array is reversed. After that, with `next dev --webpack`:

```
cold (.next removed), http 200 in 6.90s
  order in .next/dev/static/chunks/main-app.js: @conciv/hooks/plugin-viewport, @conciv/hooks/app
  window.__concivHooks: ["viewport", "conciv.page"]   errors: none
  window.__concivViewport: present     reactRenderers: 2     pageErrors: []
  files carrying the specifier: 6, including .next/dev/server/app/page.js,
    .next/dev/server/instrumentation.js, .next/dev/server/edge-instrumentation.js,
    .next/dev/server/vendor-chunks/@conciv/hooks.js and .next/dev/static/chunks/main-app.js

warm (.next kept), http 200 in 3.47s
  window.__concivHooks: ["viewport", "conciv.page"]   errors: none
  window.__concivViewport: present     reactRenderers: 2     pageErrors: []
```

**Conclusion.** The webpack path now injects the same specifiers in the same order as Turbopack, cold and warm, with
both the built-in's half and the configured plugin's half recording themselves and React registering with the bridge.
Unlike Turbopack, webpack resolves and bundles the plugins' hooks into a vendor chunk, so that code is in the
output rather than merely imported.

**Still not measured.** `next build` on either bundler, and whether the webpack rule's `test` covers every extension
Next compiles (it mirrors the Turbopack globs, `*.ts`, `*.tsx`, `*.jsx`, and so inherits whatever those miss).

## Q12 — rspack, rollup and esbuild

A one-file app at `/tmp/q12` (`src/app.ts`, `export const appModule = 'q12'`) built programmatically with each
adapter from `packages/unplugin/dist`, with `plugins: ['<repo>/packages/plugins/viewport']`.

```json
{"bundler": "rollup",
 "code": "import '@conciv/hooks/viewport';\nimport '@conciv/hooks/app';\n\nconst appModule = 'q12';\n\nexport { appModule };\n"}

{"bundler": "esbuild",
 "code": "// src/app.ts\nimport \"@conciv/hooks/viewport\";\nimport \"@conciv/hooks/app\";\nvar appModule = \"q12\";\nexport {\n  appModule\n};\n"}

{"bundler": "rspack", "errors": 0,
 "code": "(() => {\n\"use strict\";\nvar __webpack_modules__ = ({\n\"./node_modules/@conciv/hooks/app.js\"(…) {\n… bippy/dist/rdt-hook.js …"}
```

**Conclusion.** All three inject. Rollup and esbuild put both prelude imports at the top of the app module; rspack goes
further and resolves and bundles `node_modules/@conciv/hooks/app.js` — the page plugin's bippy hook — into the output
with zero errors, which is the only one of the three where the hooks half is proven to be in the bundle rather than
merely imported.

**Not measured.** Any of the three in dev/watch mode, their behaviour with the built-in's half when the app is not in
this monorepo, and whether an unresolved `@conciv/hooks/*` specifier (rollup and esbuild had it external here) would
fail a real app's build rather than warn.

## Q13 — can a Turbopack app import an injected module by a path inside the app root?

Q6 and the spike recorded that an absolute path **outside** the app root fails, a `virtual:` id is external, and
`resolveAlias` maps a specifier to a specifier — the three findings that make `@conciv/unplugin` manufacture a package
in the app's `node_modules`. Nobody had tried a path **inside** the root.

**Measured in** `e2e/nextjs`, with probe modules written to `.conciv/hooks/` — the state directory
(`CONCIV_STATE_DIR` in `@conciv/types/state-types`), which the repo already gitignores (`.gitignore:17 .conciv/`) and
whose own `.gitignore` ignores everything in it. Each probe pushes its name onto `globalThis.__insideRoot`; the
imports were written into `instrumentation-client.ts` (at the app root, so a relative specifier is `./…`) and into
`app/probes.tsx` (one level down, so `../…`), and a browser read the global back after a page load. Servers on
port 31802, `rm -rf .next` before each start.

### Turbopack (`next dev`)

| shape                        | specifier                                             | build  | evaluated |
| ---------------------------- | ----------------------------------------------------- | ------ | --------- |
| relative, same directory     | `./.conciv/hooks/probe-relative.js`                   | yes    | **yes**   |
| relative, one level down     | `../.conciv/hooks/probe-loader.js`                    | yes    | **yes**   |
| server-relative              | `/.conciv/hooks/probe-rootpath.js`                    | yes    | **yes**   |
| absolute inside the app root | `/Users/…/e2e/nextjs/.conciv/hooks/probe-absolute.js` | **no** | —         |

The absolute one fails the module it is written into:

```
⨯ ./e2e/nextjs/instrumentation-client.ts
Error: Module not found: Can't resolve '/Users/…/e2e/nextjs/.conciv/hooks/probe-absolute.js'
```

so the earlier finding generalises: Turbopack refuses an absolute filesystem path whether or not it is inside the app
root. With that import removed, the other three resolved and the page reported
`["relative", "rootpath", "loader"]` — all three modules actually ran.

### webpack (`next dev --webpack`)

All four shapes build and evaluate, the absolute one included: `["relative", "absolute", "rootpath", "loader"]`.

### The server-relative shape is Next's own convention

Not guessed. Next's webpack config says so where it sets `resolve.roots`:

```js
// Resolve server-relative imports (e.g. `/styles/foo`) from the app
// directory. Webpack defaults this to `context`; Rspack needs it explicit.
```

so `/x` is resolved from the app directory, and the readout above shows Turbopack honours the same shape.

### The dot-directory does not bite

`.conciv/` is resolved and evaluated by both bundlers, and a change to a probe inside it is picked up: editing
`probe-relative.js` between page loads moved the reported value from `relative-v2` to `relative-v3` on webpack and
again on Turbopack. What is worth knowing anyway: that directory also holds the engine's database, socket record and
lock, so build inputs would sit beside runtime state, and its own `.gitignore` ignores everything, so a half written
there is invisible to git by default rather than by the host's choice.

**Conclusion. Yes** — a path inside the app root works, under two shapes, and the staged `@conciv/hooks` package can be
replaced by either: the server-relative `/<dir>/<plugin>.js`, which is identical text for every module and is Next's
documented convention on both bundlers, or a relative specifier, which both injectors can compute because each knows
the module it is transforming (`id` in the unplugin transform, `resourcePath` in the loader). The absolute path must
not be used: Turbopack refuses it. Replacing the staging removes the four defects recorded against it — clobbering a
real package of that name, two plugins colliding on a basename, two dev servers pruning each other's files, and a
read-only or PnP tree getting nothing.

**Not measured.** The same shapes on Vite, rollup, esbuild and rspack, where the injection already works through a
package specifier; `next build` rather than `next dev`; and whether a server-relative import resolves when the app
sets a `turbopack.root` above the project, which is the case this repo's monorepo hits for Turbopack's own root
inference.

## Q14 — can a plugin's half reach the app through a stub in our own installed package, rewritten by our loader?

The staged `@conciv/hooks` package writes into the app's `node_modules`. This asks whether the same delivery works
with a stub file that ships inside a package the app already installs, whose contents our Turbopack/webpack loader
replaces with the plugin's real half at build time — nothing written into the app.

**Measured in** `e2e/nextjs`, Next 16.4.3, port 31802, `rm -rf .next` before each start. Four stub files
`dist/hooks/{a,b,c,x}.js`, each pushing a label onto `globalThis.__probe`; a throwaway loader logging
`resourcePath`/`resourceQuery`/`resource` and replacing matched content with a `replaced:<id>` push; imports written
into `instrumentation-client.ts`; a browser read the global back.

### 1. Does a bare specifier into an installed dependency subpath resolve and evaluate?

Only from a package the app itself declares, and only when the file is declared side-effectful.

| specifier                     | package is a declared dependency of the app | Turbopack               | webpack                 |
| ----------------------------- | ------------------------------------------- | ----------------------- | ----------------------- |
| `@conciv/it/hooks/a.js`       | yes                                         | resolves, **evaluates** | resolves, **evaluates** |
| `@conciv/unplugin/hooks/a.js` | no                                          | **build fails**         | resolves, evaluates     |

Turbopack's refusal:

```
⨯ ./e2e/nextjs/instrumentation-client.ts:3:1
Error: Module not found: Can't resolve '@conciv/unplugin/hooks/a.js'
```

with the page at http 500 and `Error: Cannot find module '@conciv/unplugin/hooks/a.js'` thrown in the browser.
webpack resolved the same specifier to `packages/unplugin/dist/hooks/a.js` although no `node_modules/@conciv/unplugin`
exists on any ancestor of the app — the only directory holding it is pnpm's hidden flat store
`node_modules/.pnpm/node_modules/@conciv/unplugin`. That is an artefact of this monorepo's install, not something an
installed app would have, so a specifier into a package the app does not depend on is not usable. The stub must live in
a package the app depends on: in this repo that is `@conciv/it`, the package the app's config imports `withConciv`
from, not `@conciv/unplugin` behind it.

### The `sideEffects` allowlist decides whether the import survives at all

`@conciv/it` declares `"sideEffects": ["./dist/plugin/nextjs/widget.js"]`, which makes every other file in the package
side-effect-free. With `./dist/hooks/*` absent from that list:

| bundler   | loader ran             | module evaluated |
| --------- | ---------------------- | ---------------- |
| Turbopack | **no**                 | no               |
| webpack   | yes, on all four files | **no**           |

In both cases `globalThis.__probe` came back with the importing module's own marker alone, **no error and no warning** —
the bare import is dropped silently. Adding `./dist/hooks/*` to `sideEffects` made both bundlers evaluate it. This is
what the staged package's `"sideEffects": true` was buying, and any stub shape has to keep it.

### 2. Does our loader get invoked for a file inside `node_modules`?

Yes, on both bundlers, with no exclusion to work around. The rule used glob `*.js` with
`condition: {path: /hooks[\\/][a-z]\.js/}` on Turbopack and `{test: …}` on webpack. What the loader saw:

```json
{
  "resourcePath": "/…/node_modules/.pnpm/@conciv+it@file+packages+it_…/node_modules/@conciv/it/dist/hooks/a.js",
  "resourceQuery": "",
  "resource": "/…/dist/hooks/a.js",
  "bytes": 46
}
```

`resourcePath` is the file's real path in the pnpm store, not the app-facing symlink path.

### 3. Can the loader replace the content entirely?

Yes. The page evaluated only the replacements — `["replaced:a:", "replaced:b:", "replaced:c:", "replaced:q:?id=q"]` —
and never a `stub:` label, on both bundlers.

### 4. Per-plugin identity

Three ids gave three distinct `resourcePath`s, so one rule serves all of them. A query is preserved, not stripped:
`/hooks/x.js?id=q` arrived as `resourceQuery: "?id=q"` and `resource: ".../x.js?id=q"` with `resourcePath` still
`x.js`, on both bundlers. So identity can be carried either by the path or by the query.

Evaluation order followed the import order (`a, b, c, q`) even though the loader ran on the four files in another order
(`b, x, a, c`) — loader scheduling does not decide the order the halves run in.

### 5. `next dev --webpack`

Every readout above is reported per bundler; the only difference is the undeclared-dependency row in §1 and the
loader-ran column in the `sideEffects` table.

### 6. Explicit exports or a wildcard

A wildcard is enough on both: `"./hooks/*": "./dist/hooks/*"` in `exports`, and `"./dist/hooks/*"` in `sideEffects`,
resolved and evaluated all four files on Turbopack and on webpack. No explicit per-file entry was needed.

**Conclusion. Yes** — the staged package in the app's `node_modules` can be replaced by a stub inside one of our own
packages rewritten by our loader, under this shape: the stub lives in the package the app already depends on
(`@conciv/it`, not `@conciv/unplugin`), is reached by a wildcard subpath export, **is listed in that package's
`sideEffects`** or the import is dropped without a word, and carries the plugin id either in its path or in a query.
Nothing is written into the app.

**Not measured.** `next build` rather than `next dev`; the same shape on Vite, rollup, esbuild and rspack, which have a
resolver and so do not need a stub at all; how many stub files a package must ship for an app with more plugins than
stubs; and whether a published `@conciv/it` would need the stub directory in its `files` list, which this probe got for
free from the workspace install.

## Q15 — does `turbopack.resolveAlias` map an id to a file?

The branch manufactures a package in the app's `node_modules` on the strength of a claim that
`turbopack.resolveAlias` "maps a specifier to another specifier, not to a file". The claim carried no readout, and its
sibling — that an absolute path inside the app root cannot work — was measured false in Q13. Next's own type is
`Record<string, false | string | string[] | Record<...>>` and its docs present the field as webpack's `resolve.alias`,
where an absolute file path is routine. The implementation is in the Rust binding, so it was run rather than read.

**Measured in** `e2e/nextjs`, Next 16.4.3, port 31802, `rm -rf .next` before every start. Probe files each push a
label onto `globalThis.__probe`; the aliases were added to `turbopack.resolveAlias` and, for the webpack column, to
`config.resolve.alias`; an app module imports the bare id; a browser read the global back.

### The claim is false — a relative path works, and that is all that works

| alias value                                                  | shape                                                                     | Turbopack               | webpack              |
| ------------------------------------------------------------ | ------------------------------------------------------------------------- | ----------------------- | -------------------- |
| `./probe-alias/rel.js`                                       | relative, inside the app root                                             | resolves, **evaluates** | resolves, evaluates  |
| `../../packages/plugins/viewport/probe-alias/outside.js`     | relative, **outside** the app root, inside the repo                       | resolves, **evaluates** | resolves, evaluates  |
| `./node_modules/@conciv/plugin-viewport/probe-alias/pkg.js`  | relative, through the app's own symlink into a plugin's installed package | resolves, **evaluates** | resolves, evaluates  |
| `/abs/path/e2e/nextjs/probe-alias/rel.js`                    | absolute, inside the app root                                             | **Module not found**    | resolves, evaluates  |
| `/abs/path/packages/plugins/viewport/probe-alias/outside.js` | absolute, outside the app root                                            | **Module not found**    | resolves, evaluates  |
| `@conciv/plugin-viewport/dist/runtime-entry.js`              | package subpath **not** in `exports`                                      | **Module not found**    | **Module not found** |
| `@conciv/plugin-viewport/probe-alias/pkg.js`                 | package subpath **in** `exports`                                          | resolves, **evaluates** | resolves, evaluates  |

Turbopack's failures all read the same way, naming the imported id rather than the alias target:

```
⨯ ./e2e/nextjs/instrumentation-client.ts:3:1
Error: Module not found: Can't resolve 'conciv-probe-abs'
```

with `Error: Cannot find module 'conciv-probe-abs'` in the browser and the page at http 500. webpack names the real
cause for the unexported subpath:

```
Module not found: Package path ./dist/runtime-entry.js is not exported from package
/…/e2e/nextjs/node_modules/@conciv/plugin-viewport (see exports field in …/package.json)
```

A relative value is resolved against the **app directory** on both bundlers, and reaches outside the app root and
through symlinks without complaint.

### Turbopack says why, in its own loader shim

Dumping the loader context printed the source of `this.getResolve`, which carries Turbopack's own comment:

```js
if (path.isAbsolute(request)) {
    // Relativize absolute requests. Turbopack disallow them in JS code, but here it's
    // generated programatically and there is a smaller problem of
    // non-cacheable/non-portable builds.
    request = path.relative(lookupPath, request)
```

So the rule is not "only a bare specifier resolves"; it is "an absolute request is disallowed", and the fix is the one
Turbopack applies to itself — hand it a relative request. That is consistent with Q13, where relative and
server-relative paths resolved and only the absolute one failed.

### `turbopack.root` above the app changes nothing

With `turbopack.root` set to the monorepo root, all three relative aliases still resolved and still evaluated
(`["alias-rel", "alias-outside", "alias-pkgrel"]`), and they were still resolved against the app directory — the
first value does not exist at the repo root, and the second would point outside the repo if it were.

### 5. What a Turbopack loader context offers

Nearly the whole webpack loader API. Keys present on Turbopack and absent on nothing we tried first:

```
addBuildDependency, addContextDependency, addDependency, addMissingDependency, async, cacheable, callback,
clearDependencies, context, currentRequest, currentTraceSpan, data, dependency, emitError, emitWarning, fs,
getContextDependencies, getDependencies, getLogger, getMissingDependencies, getOptions, getResolve, importModule,
loaderIndex, loaders, mode, previousRequest, query, remainingRequest, request, resolve, resource, resourceFragment,
resourcePath, resourceQuery, rootContext, sourceMap, target, version, _module
```

Present on webpack but **missing on Turbopack**: `emitFile`, `loadModule`, `hot`, `utils`, `webpack`, `environment`,
`hashDigest`, `hashDigestLength`, `hashFunction`, `hashSalt`, `_compilation`, `_compiler`.

Called without throwing on Turbopack: `addDependency`, `getResolve` (returns a function), `resolve`, `importModule`
(returns an object). One hazard, measured the hard way: `this.importModule(this.resourcePath)` — the module being
loaded importing itself — hung the dev server, which listened on the port and never answered a request
(`http 000 in 60s`). Pointed at another file it returned normally.

**Conclusion. Yes** — a plugin's compiled half can be delivered on Turbopack by aliasing an id to the file that already
exists inside the plugin's own installed package, under a **relative** alias value such as
`./node_modules/<plugin>/dist/runtime-entry.js`, computed from the app root. It needs no staged package, no stub, no
inlining and nothing written into the app, and it works unchanged on webpack. A package subpath works too but only when
the plugin's own `exports` map declares it, which imposes on plugin authors; the relative path imposes nothing. An
absolute value must never be used: Turbopack rejects it wherever it points.

**Not measured.** `next build` rather than `next dev`. Whether a relative alias survives a plugin installed outside the
app's own `node_modules` tree (a hoisted monorepo root), where the relative path has to climb out of the app. Whether
`resolveAlias` entries are watched, so a rebuilt half invalidates. And the `string[]` and nested-record forms of the
alias value, which were not exercised.
