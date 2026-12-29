# conciv-e2e-vite-solid2

A Vite host on **Solid 2** (`solid-js` 2.0.6, `@solidjs/web`, `@solidjs/vite-plugin`), wired with
`@conciv/it` the way a user would. It exists for one reason: the page plugin's Solid 2 adapter has no
other page to be proven against, because every other workspace package is pinned to Solid 1.

## Two Solid instances, on purpose

This page deliberately holds **two** Solid instances: the host's own Solid 2, and the Solid 1 inside the
conciv widget bundle. That is what the root `pnpm-workspace.yaml` override's `solid-js@^1` selector buys —
the blanket pin keeps every other page on one Solid, and this host is the stated exception. Both the
"multiple instances of Solid" console warning and the plugin's own version detection are therefore part of
what this suite covers: the plugin must read the host's Solid, never the widget's.

## The tree

`src/App.tsx` renders `App → Panel → RowList → For → Row`, with a signal in `App` (the counter), and a
signal and a store in `Panel` (the title and the rows). `data-testid` marks the title, the rows, the add
button and the counter so a page tool has a selector to aim at, as an agent would.

## Running

```sh
pnpm turbo run build --filter=@conciv/app   # the suite loads the prebuilt widget bundle
pnpm --filter conciv-e2e-vite-solid2 test:e2e
```
