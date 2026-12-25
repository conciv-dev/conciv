# `beforeRegister` runs before the host framework, as it says it does

Status: proposed, not started. Successor to `script-is-first.md`, which built the prelude and proved it is the
page's first script on every bundler.

Reuses nothing from `feat/plugin-definition-split` or `spike/half-may-import`.

## The author API already exists, and it is the right one

```ts
export default Plugin.define({enforce: 'pre', beforeRegister: () => installHook(), setup(ctx) {}})
```

`beforeRegister` is declared in `frontend-plugin-api/src/declarations.ts` with `enforce` beside it, validated in
`frontend-app-api/src/plugin/module.ts`, dispatched in `frontend-app-api/src/plugin/host.tsx`, and already used by
the page plugin for its React bridge. Nothing about that shape needs changing: a function, run once, synchronously,
with the plugin's options, ordered `pre` → unset → `post`. This spec proposes **no new author-facing API** and no
second way to say the same thing.

## The defect: it says "before the host page's own code" and it is not

Its own documentation reads:

> Runs once, synchronously, with the plugin's options, before any plugin's window setup: as soon as the host knows
> the plugin, which for a built-in is the top of the app's mount. **For page-wide hooks that must exist before the
> host page's own code reads them.**

The second sentence is true. The emphasised one is not. `beforeRegister` is dispatched from the widget's plugin
host, which exists only after all of this:

1. the prelude waits for `DOMContentLoaded`,
2. `import('@conciv/app')` resolves,
3. `mountConciv` runs and builds the plugin host,
4. the plugin's own module loads (`effect.load`),
5. and only then does `register` dispatch `beforeRegister`.

By step 1 the host framework has already booted. On `e2e/nextjs` the app's own client code ran at 295 ms; a widget
mount is later still. So a hook installed in `beforeRegister` is reliably _after_ anything the host read during its
own startup — which is the entire category the sentence promises. "Before any plugin's window setup" is what it
actually guarantees.

This is a claim the code cannot keep, and the page plugin depends on it: its React bridge installs from
`beforeRegister`, and `react-dom` has long since registered its renderer by then.

## Why this cannot be fixed by moving the call

The prelude is a classic script: parser-blocking, self-contained, no `import` statements possible — measured, not
assumed. A function declared in a plugin's browser module is reachable only through the module graph, and the only
way into that graph from a classic script is `import()`, which is asynchronous by construction. Starting an
`import()` earlier does not make it resolve before the host's own module scripts evaluate.

So the tension is structural, and stating it plainly is most of the design:

> Code cannot both live in the plugin's module graph and run before the host framework. Something has to be text in
> the first script.

The only real decision is **who turns the function into text.**

### Measured: conciv cannot read the function itself

The obvious third answer is that conciv calls `beforeRegister` at config time, or reads its source with
`toString()`, and hands that to each bundler path. It does not work, for two independent reasons, both measured on
the page plugin — the one real user of the API.

**Node cannot import the module that holds it.** Importing the plugin's browser entries from Node:

```
./dist/renderer.js  SyntaxError: The requested module 'js-beautify' does not provide an export named 'html'
./dist/builtins.js  SyntaxError: The requested module 'js-beautify' does not provide an export named 'html'
./dist/page.js      imports, but carries no beforeRegister — it is the engine entry
```

A plugin's browser half is a browser bundle, and this one fails CJS/ESM interop in Node. So the definition that
holds `beforeRegister` cannot be reached at config time at all, before any question of what to do with it.

**And its source is not runnable on its own.** `installReactBridge` is three lines:

```ts
export function installReactBridge(): void {
  try {
    instrument({})
  } catch (error) {
    throw pageErrors.REACT_HOOK_UNAVAILABLE(causeFrom(error))
  }
}
```

`String(fn)` yields exactly that text, referencing `instrument`, `pageErrors` and `causeFrom` — three module-scope
imports. Inlined into the prelude it throws `instrument is not defined` at the first call. Collecting the bindings a
stringified function reaches is dependency analysis, which is the compiler answer under another name.

Making every plugin's browser entry Node-importable would address the first and leave the second untouched, so it
buys nothing on its own. That is why the choice is only between the compiler and the author, and not a third thing.

## The two answers, and why one is rejected

**A compiler does it.** This is what the two rejected branches built: mark a function in the plugin's engine entry,
lift it out with Babel, run dead-code elimination to find what it reaches, and emit half files for a bundler to
pick up. It works — it was measured working — and the maintainer rejected the direction. It is not revisited here.

**The author does it.** The author writes the before-the-framework code as a self-contained file, and conciv reads
that file in Node at config time and concatenates it into the served prelude. No compiler, no lifting, no emitted
artifacts, and nothing of the plugin executed to find it.

What makes the second viable on every path, including the one where engine-side hooks die: `ConcivConfig.plugins`
is already a list of package names or paths, `@conciv/unplugin` already receives that config, and every bundler
path configures in Node — Vite's config, the webpack and rspack hooks, and `next.config.ts` for Turbopack and
webpack alike. A file read keyed off the config needs no engine in the process, which is exactly the constraint a
Turbopack loader imposes.

## What the author writes

The same thing they write today, in a file instead of a closure:

```js
// plugins/<name>/prelude.js — self-contained, no imports
{
  const hook = window.__REACT_DEVTOOLS_GLOBAL_HOOK__
  …
}
```

and one line in the `package.json` `conciv` field that already exists there:

```json
{"conciv": {"prelude": "./prelude.js"}}
```

`enforce` keeps its current home on the definition and keeps its current meaning. The declaration of the _file_
sits in `package.json` because reading it must not require executing the plugin's entry, which would pull `effect`,
`zod` and the plugin's dependencies into the bundler's config — the cost the compiler approach existed to avoid.

Two authoring rules, both measured, both enforced by a build-time refusal naming the plugin and the file:

- **No `import` statements.** In a block an `import` is a parse error before any resolver runs; hoisted above the
  block the specifier resolves against the _app's_ folder, and an absolute path leaves the project, which Turbopack
  refuses even for a file on disk. `import()` works, and is how anything larger arrives.
- **Size is the author's budget.** 113,844 bytes of plugin-shaped text in the first script cost 17–28 ms of
  synchronous work before first paint, against nothing measurable at 1.1 KB.

## What becomes of `beforeRegister`

It stays, unchanged, for what it actually guarantees: running before any plugin's window setup, inside the widget,
with the plugin's options. Its documentation stops promising what it cannot do, and points at the prelude file for
code that must precede the host.

The page plugin's React bridge moves to a prelude file, because it is the one case in the repo that genuinely needs
to precede `react-dom` and currently does not.

## Open decisions

1. **Does the declaration belong in `package.json` at all?** It is the only place readable without executing the
   plugin, but it splits one plugin's description across two files. The alternative is a convention — a
   `prelude.js` beside the entry, found by name — which costs no declaration but makes the feature invisible.
2. **Is a prelude-only plugin a plugin?** A `fetch` decorator needs no tools, no rpc, no engine and no setup. If a
   package with one JSON field and one file is enough, that is a much smaller thing to ask of an author.
3. **What does the page plugin's bridge cost as text?** It is `instrument` from `bippy`, measured at 529 B + 5,285
   B split, 5,660 B inlined. Bundling it by hand into a committed file is the first real test of whether the
   author-does-it answer is pleasant to live with.

## Out of scope

- Any build-time transformation of a plugin's source.
- `transform`, `resolveId` and `load`; `ctx.bundler` keeps them and keeps being inert on Turbopack (CONCIV-206),
  which is its own question.
- Rollup and esbuild, documented no-ops.
- Production builds, which ship no conciv.

## What is already measured

Every readout this rests on is in `script-is-first.md`: classic-script ordering on six hosts, the impossibility of
`import` statements against the viability of `import()`, 1.1 KB versus 113 KB, Next's `instrumentation-client` at
212 ms against the app's 295 ms, and the webpack/rspack entry order. The three decisions above need judgement, not
new measurement.
