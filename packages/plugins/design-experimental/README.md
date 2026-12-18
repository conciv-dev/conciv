# @conciv/plugin-design-experimental

The interface surface of the conciv design plugin: the types, schemas and service shapes the plugin's engine and
browser parts agree on. The package is private and unpublished; it holds no plugin entry and no UI. Its only export
today is the kind marker `DesignExperimental`; the interfaces land on top of it.

The design this package implements is `docs/specs/design-plugin-interfaces.md`.

## Invariants

- `build` is `tsdown` only: one node entry, `src/index.ts`, with declarations.
- The package ships no CSS, so it has no `build:css` step and no `uno.config.ts`.
- The package is private (`"private": true`, no `publishConfig`, no `files`): nothing here is published to npm and a
  change to it takes no changeset.
