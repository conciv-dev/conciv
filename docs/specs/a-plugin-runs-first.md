# A plugin's code runs before the host framework too

Status: proposed, not started. Successor to `script-is-first.md`, which built the prelude and proved it is the
page's first script on every bundler. This spec is the part that was promised there and not delivered: a plugin
putting code into it.

Reuses nothing from `feat/plugin-definition-split` or `spike/half-may-import`.

## The ask, and what is missing

conciv's own script is now first on every path — measured on Vite with and without a `base`, on both Next
bundlers, and in the entry chunk on webpack and rspack. The prelude does three things: sets
`window.__CONCIV_API_BASE__`, takes the magic-link code out of the URL, and `import()`s the widget once the DOM is
ready.

A plugin cannot put anything in it. `grep -rn "prelude"` across `backend-plugin-api`, `frontend-plugin-api` and
`backend-app-api` returns nothing. So a plugin that needs to precede the host framework — wrapping a framework
global, installing a devtools hook, decorating `fetch` — has only what it had before:

```ts
ctx.bundler.transform((editor) => editor.add({transform, resolveId, load}))
```

Engine-side hooks, chained by the engine, consumed by the unplugin. **Inert on Turbopack** (CONCIV-206), because a
Turbopack loader runs in its own worker with no engine in the process, so a hook that is a closure over engine
services cannot be called from it. That is the hole this spec closes.

## What is rejected, and the one fact that replaces it

Two branches tried this and the maintainer rejected the direction: a build-time splitter that lifts a marked
function out of the plugin's engine entry, runs dead-code elimination over it, and emits half files
(`page-half.js`, `page-half-shared.js`, `page-half.inline.js`) for a bundler to pick up. Nothing of that is carried
forward — no splitter, no lifting, no emitted halves, no `defineBundlerHook`, no `ctx.inject`.

What makes a simpler shape possible is a fact the earlier attempts worked around rather than used:

**Every bundler path configures in Node, and the plugin list is already in the config conciv is handed.**
`ConcivConfig.plugins` is a list of package names or paths (`PluginEntrySchema`), and `@conciv/unplugin` receives
that config as its own argument. Vite's config, the webpack and rspack hooks, and `next.config.ts` for Turbopack
and webpack alike all run in Node before any bundling starts.

So a plugin's before-the-framework text can be **found and read as a file, in Node, at config time** — with no
engine in the process, no worker boundary to cross, and no code of the plugin's executed. That is exactly the
constraint a Turbopack loader imposes, satisfied by construction rather than by a compiler.

## What an author writes

Two things, and neither is a build step.

**A file.** Self-contained JavaScript, no `import` statements, written by hand:

```js
// packages/plugins/<name>/prelude.js
{
  const realFetch = window.fetch
  window.fetch = (...args) => realFetch(...args)
}
```

**A line in the plugin's `package.json`**, under the `conciv` field that already exists there:

```json
{
  "conciv": {
    "prelude": "./prelude.js",
    "enforce": "pre"
  }
}
```

That is the whole author-facing surface. The declaration is in `package.json` and not in the plugin's definition
on purpose: reading it must not require loading the plugin's engine entry, which would pull `effect`, `zod` and the
plugin's own dependencies into the bundler's config. Reading one JSON field costs nothing and executes nothing.

## The rule the author is told, because it is not discoverable

**Code that runs before the host framework can only be self-contained text.** Measured on the prelude:

- `import` statements are **impossible**. Inside a block an `import` is a parse error before any resolver runs;
  hoisted above the block its specifier resolves against the _app's_ folder, not the file's own origin, and an
  absolute path leaves the project, which Turbopack refuses even for a file that is on disk.
- `import()` **works** — it resolved at 25.6 ms with the classic block itself at 16.6 ms. Anything a plugin needs
  beyond the first moment it fetches that way, after installing what had to be installed.

So: no bare imports, no externals, no `@conciv/*`, no `node:`. A plugin that wants a library in its prelude bundles
it into that file itself, or `import()`s it.

**Size is the author's budget, not conciv's.** 113,844 bytes of plausible plugin-shaped text in the first script
cost 17–28 ms of synchronous work before first paint (`domInteractive` 25.2 / 31.6 / 38.1 ms, against 7.0 / 7.1 /
8.0 ms at 1.1 KB). Small text that must be first belongs in the prelude; anything large belongs behind an
`import()`.

A build-time refusal enforces the first rule: a declared prelude file containing an `import` statement, or any
specifier the browser cannot resolve, fails the build naming the plugin and the file. Silence here is how a page
ships with a prelude that threw at parse time.

## How it reaches the page

The unplugin reads `ConcivConfig.plugins`, resolves each entry to a directory, reads its `package.json`, and for
each one declaring `conciv.prelude` reads that file. The texts are concatenated into the served
`/@conciv/prelude.js`, between the bundle that defines `startConcivPrelude` and the generated block that calls it —
so a plugin's code runs after the api base is set and the login code is consumed, and before the widget is
imported.

Order is declared, never incidental: `pre`, then unset, then `post`, ties broken by the order the app's config
lists the plugins in. `enforce` is the word the plugin API already uses for this.

Per path:

- **Vite, both pipelines.** Already served; the texts join the existing concatenation. Nothing about the tag,
  its position, or the base join changes.
- **webpack and rspack.** The generated `.conciv/widget-client.<port>.gen.js` gains the same texts ahead of its
  `startConcivWidget` call, so they land in the entry chunk's first evaluated module, where conciv's own client
  already is.
- **Next, both bundlers.** `withConciv` runs in Node and already reads the config, so it collects the texts there;
  `instrumentation-client` carries them ahead of the widget import, which is the anchor that measured as running
  before the app's own client code (212 ms against 295 ms) and before `react-dom` registered a renderer.

## What this costs

- The unplugin starts resolving plugin packages, which it does not do today. A plugin that cannot be resolved must
  fail loudly with its name, not be skipped: a plugin whose prelude silently did not load is the defect this whole
  line of work exists to prevent.
- A plugin declaring a prelude is read at config time on every bundler, which adds one `package.json` read and one
  file read per plugin to a dev server's startup.
- `conciv.prelude` becomes part of a plugin's published contract.

## Open decisions

1. **Does `enforce` belong in `package.json` beside `prelude`, or in the plugin's definition?** The ordering is a
   property of the plugin, and the definition is where an author thinks about the plugin. But the definition cannot
   be read without executing it, and the whole point of the `package.json` route is that nothing executes. Putting
   `enforce` next to `prelude` keeps one source; splitting them means two places state one plugin's order.
2. **Should a plugin be able to contribute a prelude without being an engine plugin at all?** A `fetch` decorator
   needs no tools, no rpc and no engine side. If `conciv.prelude` is enough on its own, a prelude-only plugin is a
   package with one JSON field and one file, which is a considerably smaller thing to ask of an author than a
   plugin definition.
3. **What happens to `ctx.bundler`.** It stays for `transform`/`resolveId`/`load`, which this does not replace, and
   it stays inert on Turbopack. Whether that is acceptable once preludes work, or whether CONCIV-206 wants its own
   answer, is a separate call.

## Out of scope

- Any build-time transformation of a plugin's source. The author writes the file; conciv reads it.
- `transform`, `resolveId` and `load` — this is only about code that must run first in the page.
- Rollup and esbuild, documented no-ops.
- Production builds, which ship no conciv.

## What is already measured

Everything this spec rests on is a readout in `script-is-first.md`: the classic-script ordering on six hosts, the
impossibility of `import` statements and the viability of `import()`, the 1.1 KB versus 113 KB cost, Next's
`instrumentation-client` timing, and the webpack/rspack entry order. Nothing here needs a new measurement before it
can be planned — only the three decisions above.
