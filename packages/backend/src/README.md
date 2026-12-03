# backend/src

## Purpose

The engine app: `start(opts)` (`start.ts`) calls `createBackend` from `@conciv/backend-defaults/backend` with the plugins it adds (the page plugin's engine built-ins list, `@internal/plugin-page/engine-builtins`, bundled into `dist/start.js` by tsdown `deps.alwaysBundle`; the page engine part's own imports stay external and are declared in this package's `dependencies`) and always the simulation starter (`startSimulation` from `@conciv/simulation/backend`, loaded on demand only when the engine's config has `CONCIV_SIMULATE` on). Ports, `server.json`, the dev endpoint and the home-db row are `createBackend`'s, so `@conciv/backend-test-utils` starts the same engine without this package.
