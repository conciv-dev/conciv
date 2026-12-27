# frontend-defaults/src/settings

## Overview

The conciv preferences a user changes on the settings page: their schema, the two stores they live in (namespace `conciv`, the `project` and `global` scopes of the Devframe-contract settings store, applied project over global over defaults), and the TanStack Form wiring that edits them through the `@conciv/ui-kit-system` controls.

## Interface

- `preferences-schema.ts`: the form-only pieces around the preferences table (`PreferencesApi`, `PreferenceKeySchema`, `SHORTCUT_DEFAULTS`, the locked keys); the keys, their schemas and their fallbacks are the `PREFERENCES` table of `@conciv/types/preferences`, whose types are re-exported here so importers keep one path. The keys (`colorScheme`, `skin`, `launcher`, `openOnLoad`, `closeOnOutsideClick`, `commandShortcuts`, Devframe's hub user settings shapes; a command missing from `commandShortcuts` keeps its default, an empty list turns it off; `logLevel` and `logRedact`, the engine's core log settings, `LogSettingsSchema` of `@conciv/types/config-types`, optional so an unset one falls through to the engine's config; `inspectable` is read by the engine through the same schema, so both sides answer one rule).
- `create-preferences.ts`: both scopes of the `conciv` namespace as live `settings.changes` queries, each decoded once in its query's `select` with `decodePreferences`, then kept as ordered layer lists, lowest first, and read per key with `latest(layers, key)` of `@conciv/client`, the same reader the engine uses, so a key resolves to the same value on both sides and a read costs no decode: `read(key)` is the settled value and reads `all()`, every layer there is, while `shown(scope, key)` is what that scope's row shows and reads that scope's own stack (a project row `[global, project]`, a global row `[global]`); the two lists hold the same layers today and stop being equal the moment a layer above project is added (`commandShortcuts` comes from `foldCommandShortcuts` of `@conciv/types/preferences`, which merges the layers per command, so overriding one command in a project keeps the other commands the global scope customised) (nothing materialises a settled record; `has` and `note` keep reading the raw per-scope records, which is the screen's provenance), and the writes to the selected scope. The engine's live `logs.level` fills what General > Logs shows for `logLevel` and `logRedact` when the scope sets neither, by the engine's own rule (`effectiveLogs`): a value pinned by `CONCIV_LOG_LEVEL` or `CONCIV_LOG_REDACT` locks its row with a note naming the variable (`lock`), as a host option locks `launcher`; a value only the conciv config sets is shown with the note `From logLevel in the conciv config` (`note`).
- `preferences-form.tsx`, `form-context.ts`, `setting-fields.tsx`, `settings-ui.tsx`, `setting-note.ts`, `shortcuts-list.tsx`: the TanStack Form form, one per scope, and its fields over the kit controls; every change saves to the form's scope, and a failed save shows on the field. `SHORTCUT_SECTIONS` is the one list of Settings › Shortcuts: General, Quick terminal, Launcher and Panel size, each with its rebindable commands and its fixed keys, shown read-only with the condition they work under.
- `settings-search-schemas.ts`, `scope-names.ts`: the layout's search params, `scope` (`project` by default, stripped from the URL, or `global`) and `from` (the screen to return to: `chat` or a plugin view id; optional), and each scope as a phrase.

## Invariants

- `create-preferences.ts` (the write to a scope): a value equal to what applies without the key in the edited file (project: global over defaults; global: the default) deletes the key instead of storing it; `commandShortcuts` is written per entry: only entries that differ from the lower layer (or the default) are kept, so editing one command never freezes the others
- `PREFERENCES` (`@conciv/types/preferences`): each entry's layer schema is optional and catches to unset, so a layer may define a subset and a value the schema refuses falls through to the layer below, then to the key's fallback in `PREFERENCES`; `logLevel` and `logRedact` catch to unset instead, so the engine's config applies
- `preferences-form.tsx:createPreferencesForm`: the form's `defaultValues` is the one place that names every key, because TanStack Form needs a value per field it renders; each is `shown(scope, key)`, and the form follows that snapshot until a field is touched
- a tab is selected by its committed route match (`useMatch`, as the status bar's views), never by the location: a click's `TAB_CLICK` reaches the tabs machine in a microtask after the tab's Link has started the navigation, so the machine still holds the old section, reports the change with the click's source, and the Link makes the one navigation; the section switches when the new matches commit, even while the router's status is still pending
- the section and plugin page tabs and the `All projects` switch push, so each move inside settings is a history entry; the settings route retains `from` across every navigation inside settings, so leaving settings returns to the view the user came from, also after a reload

## Side Effects

- `create-preferences.ts:createSettingsLayers`: subscribes to `settings.changes` for `{scope: 'project', namespace}` and `{scope: 'global', namespace}`; writes call `settings.set` / `settings.delete` on the selected scope

## Verification

- Run: `pnpm exec turbo run typecheck test --filter=@internal/frontend-defaults` and `pnpm lint` from the repo root
