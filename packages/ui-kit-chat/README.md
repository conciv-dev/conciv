# @conciv/ui-kit-chat

A clean-room SolidJS implementation of the assistant-ui chat API: headless compound
primitives (Thread/Message/Composer/ActionBar/…) plus a neutral, themeable styled set, bound
to the canonical `@tanstack/ai-client` data model. Every component is viewable in Storybook
against the real `useChat` behind a fake connection.

Part of [conciv](https://github.com/conciv-dev/conciv). It ships as a dependency of the
umbrella package; install that:

```sh
npm install -D @conciv/it
```

## Interface

- `package.json:exports` - `.` (`dist/ui-kit-chat.js`), `./tools` (`dist/tools.js`), `./draft-storage` (`dist/draft-storage.js`), `./theme/tokens.css` (source CSS), `./theme/fonts`, `./theme/code-theme`.
- `package.json:scripts` - `build` (`tsdown && vite build`, Vite for `theme/fonts` only), `typecheck`, `publint`, `attw`. No `test` script.
- `package.json:peerDependencies` - `solid-js` `^1.9.13`.
- Subdirectory: [src](./src/README.md) - entries, store, behaviors, primitives, styled, tools, theme.

## Invariants

- `tsdown.config.ts` builds the public entries (`ui-kit-chat`, `tools`, `draft-storage`, `theme/code-theme`) one file per module with `unplugin-solid`; their dependencies and the `solid-js` peer stay external. The highlight worker (`styled/highlight-worker`) is a second build with every dependency bundled (`deps.alwaysBundle`) and each Shiki grammar a chunk in `styled/highlight-worker/`, so the worker file imports nothing a host has to resolve or pre-bundle. `theme/fonts` is the one Vite build (`vite.config.ts`), because its `.woff2?inline` fonts are inlined by Vite's `?inline`; `tsdown` writes only its declarations.
- The highlight worker is a file of its own: `markdown-renderer` starts it with `new Worker(new URL('./highlight-worker.js', import.meta.url), {type: 'module'})`, which the host's bundler serves or bundles as it is; a grammar chunk loads the first time a fence in that language is highlighted.
- `uno.config.ts` scans `src` and `../ui-kit-system/src` (without tests, specs and stories) with `presetConciv`, so utility classes used in either package are generated here.
- `CollapsibleCard` stays internal: `src/tools.tsx` does not export it and the `conciv/tool-card-shell` lint rule blocks imports of it from outside this package.

## Side Effects

- See the child READMEs: draft persistence to caller-provided `WebStorage`, clipboard writes, a Shiki web worker for code highlighting, a lazy `pele` import for diagrams, and DOM listeners and observers in the thread viewport.

## Verification

- Run: `pnpm exec turbo run build typecheck --filter=@conciv/ui-kit-chat` from the repo root
