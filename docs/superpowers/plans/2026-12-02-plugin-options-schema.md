# `ctx.options(schema)`: the host decodes plugin options

Ruled by the maintainer on 2026-12-02. Start it after the plugin `loader` work on #1324 lands, because both change the plugin host.

## Why

`ctx.options` exists on both sides (`packages/backend-plugin-api/src/effect/plugin.ts:29`, `promise/plugin.ts:26`, `packages/frontend-plugin-api/src/core.ts:99`). It is untyped: `PluginOptions = Readonly<Record<string, Json>>` (`packages/protocol/src/options.ts`). The engine checks only that it is JSON (`packages/protocol/src/schema/plugin.ts:31`, decoded in `backend-app-api/src/core/plugin/supervisor.ts:109`).

So every plugin writes its own schema and parses `ctx.options` by hand, and each one handles a bad value its own way:

| Site                                                   | How it parses                                                      |
| ------------------------------------------------------ | ------------------------------------------------------------------ |
| `plugins/page/src/renderer.tsx:37-64`                  | zod `.parse` with `.catch({})`, so a bad value is silently dropped |
| `plugins/page/src/connection.ts:194`                   | zod `Windows.parse`, which throws                                  |
| `plugins/whiteboard/src/plugin-experimental.tsx:64`    | zod `.parse`                                                       |
| `plugins/whiteboard/src/whiteboard.ts:55`              | zod `.parse` inside `Effect.sync`                                  |
| `plugins/whiteboard/src/overlay.tsx:90`                | zod `.parse`, on every render                                      |
| `plugins/ios/src/tools.ts:182`                         | zod `.safeParse`                                                   |
| `plugins/recorder/src/recorder.ts:131`                 | zod `.safeParse`                                                   |
| `plugins/try-it/src/plugin-experimental.tsx:44`        | zod `.parse`                                                       |
| `plugins/design/src/design.ts:35` with `options.ts:31` | Effect Schema `readOptions`                                        |
| `plugins/tanstack/src/tanstack.ts:27`                  | `readOptions`                                                      |

Re-run `git grep -n "ctx.options" packages/plugins` at the start. The table is from 2026-12-02 and may have moved.

## The ruled shape

```ts
setup(ctx) {
  const options = ctx.options(PageOptions)
  options.root
}
```

- `ctx.options` becomes a function that takes a [Standard Schema](https://standardschema.dev) (zod 4 and Effect Schema both implement it) and returns the decoded, typed value. `Plugin.define` does not change.
- The host decodes once per schema per plugin instance and caches the result in the plugin's own scope. Reading it again, from setup, a render or an event handler, costs nothing. There is no module-level cache.
- A value that does not decode fails that plugin with ONE catalog error: a new code in `pluginHostErrors` (backend) and `widgetPluginErrors` (frontend), or one shared code if the two catalogs can share it. Its message names the plugin and the failing paths and values from the Standard Schema issues, and its `why`/`fix` point at the config entry. The plugin then shows as failed in the plugin list with that error, the same way a plugin that fails to load does. No plugin keeps a silent fallback.
- The same function and the same rule on both sides: engine plugins (Effect and promise APIs) and widget plugins.
- A plugin that takes no options never calls it.

## Steps

1. **Read first.**
   - The Standard Schema spec types: `@standard-schema/spec`. Check whether it is already in the lockfile; if so, declare it through the catalog, which is pre-approved.
   - How zod 4 and Effect Schema expose `~standard` in the installed versions.
   - How the backend host builds `ctx` (`backend-app-api/src/core/plugin/host.ts`, `supervisor.ts:102-110` `configured`), and how the frontend host builds it (`frontend-app-api/src/plugin`).
2. **The API.** `options: <S extends StandardSchemaV1>(schema: S) => StandardSchemaV1.InferOutput<S>` on the ctx types in `frontend-plugin-api` and in both `backend-plugin-api` flavours. Standard Schema's `validate` may return a promise. Decode synchronously and treat an async schema as a programming error with its own catalog code, unless a plugin really needs async decoding; report it if one does.
3. **The hosts.** One decode helper per side, or one shared in `@conciv/protocol` if both sides can import it without a dependency loop. It caches per schema in the plugin scope and turns issues into the catalog error. Failing the plugin goes through the existing failure path (backend `failures`, frontend `host.fail`).
4. **Every plugin site in the table.** Replace the hand parse with `ctx.options(Schema)`. Delete `readOptions` (design, tanstack) and every per-plugin `.catch({})`/`.safeParse` fallback. Where a plugin relied on a silent default for a bad value, the default now goes in the schema (`.default()`/`.optional()`), and a bad value fails loudly.
5. **Tests.** Fold into existing journeys, in the package that owns each behaviour, as AGENTS.md says:
   - a host test that a bad option fails the plugin with the catalog error naming the field, on each side;
   - the existing plugin journeys keep passing with options from config.

   Any test budget raise needs the per-case account.

6. **Docs.** The JSDoc example in `frontend-plugin-api/src/core.ts:90-99` and the backend one, the plugin-authoring pages on the site, and the READMEs of both plugin APIs and both hosts.

## Done

- `git grep -n "parse(ctx.options\|safeParse(ctx.options\|readOptions(ctx.options" packages` is empty.
- `ctx.options` is a function on both sides, and typed by the schema passed.
- A bad option in config fails that plugin with one named catalog error on both sides, tested.
- Changesets: `@conciv/frontend-plugin-api`, `@conciv/backend-plugin-api`, `@conciv/backend-app-api` if published, `@conciv/app`, `@conciv/backend`, and every published plugin touched. Fallow is clean.
