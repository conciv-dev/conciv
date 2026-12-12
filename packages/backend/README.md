# @conciv/backend

The shipped conciv engine: `start(opts)` runs `@conciv/backend-defaults`'
`createBackend` with the plugins conciv ships (the page plugin) and the simulation, which the engine runs when its config has `CONCIV_SIMULATE` on. `@conciv/it` installs
it.

Part of [conciv](https://github.com/conciv-dev/conciv).

- Source: [src](./src/README.md).

## Invariants

- Exports `.` (`dist/index.js`) from `src/index.ts`, the one build entry; `tsdown` (`tsdown.config.ts`) writes `exports`.
- The plugin list lives in one place, `src/index.ts`; `@conciv/backend-test-utils` starts the same engine through
  `createBackend` without this package.

## Side Effects

- `build` (`package.json`): writes `dist/`.
