# frontend-defaults/src/settings

## Overview

The conciv preferences a user changes on the settings page: their schema, the two stores they live in (namespace `conciv`, the `project` and `global` scopes of the Devframe-contract settings store, applied project over global over defaults), and the TanStack Form wiring that edits them through the `@conciv/ui-kit-system` controls.

## Interface

- `preferences-schema.ts`: the preferences schema (`colorScheme`, `skin`, `launcher`, `openOnLoad`, `closeOnOutsideClick`, `commandShortcuts`, Devframe's hub user settings shapes; a command missing from `commandShortcuts` keeps its default, an empty list turns it off; `logLevel` and `logRedact`, the engine's core log settings, `LogSettingsSchema` of `@conciv/types/config-types`, optional so an unset one falls through to the engine's config).
- `create-preferences.ts`: both scopes of the `conciv` namespace as live `settings.changes` queries, applied with `mergeSettings(project, global)` of `@conciv/client` over the engine's `settings.defaults` (the conciv config's `inspectable`), and the writes to the selected scope; a value only the config sets is shown with the note `From inspectable in the conciv config`. The engine's live `logs.level` fills what General > Logs shows for `logLevel` and `logRedact` when the scope sets neither, by the engine's own rule (`effectiveLogs`): a value pinned by `CONCIV_LOG_LEVEL` or `CONCIV_LOG_REDACT` locks its row with a note naming the variable (`lock`), as a host option locks `launcher`; a value only the conciv config sets is shown with the note `From logLevel in the conciv config` (`note`).
- `preferences-form.tsx`, `form-context.ts`, `setting-fields.tsx`, `settings-ui.tsx`, `setting-note.ts`, `shortcuts-list.tsx`: the TanStack Form form, one per scope, and its fields over the kit controls; every change saves to the form's scope, and a failed save shows on the field. `SHORTCUT_SECTIONS` is the one list of Settings › Shortcuts: General, Quick terminal, Launcher and Panel size, each with its rebindable commands and its fixed keys, shown read-only with the condition they work under.
- `settings-search-schemas.ts`, `scope-names.ts`: the layout's search params, `scope` (`project` by default, stripped from the URL, or `global`) and `from` (the screen to return to: `chat` or a plugin view id; optional), and each scope as a phrase.

## Invariants

- `create-preferences.ts` (the write to a scope): a value equal to what applies without the key in the edited file (project: global over defaults; global: the default) deletes the key instead of storing it; `commandShortcuts` is written per entry: only entries that differ from the lower layer (or the default) are kept, so editing one command never freezes the others
- `preferences-schema.ts:PreferencesSchema`: every field has a default and a catch, so a malformed stored value reads as the default; `logLevel` and `logRedact` catch to unset instead, so the engine's config applies
- `preferences-form.tsx:createPreferencesForm`: the form follows the stored snapshot until a field is touched
- a tab is selected by its committed route match (`useMatch`, as the status bar's views), never by the location: a click's `TAB_CLICK` reaches the tabs machine in a microtask after the tab's Link has started the navigation, so the machine still holds the old section, reports the change with the click's source, and the Link makes the one navigation; the section switches when the new matches commit, even while the router's status is still pending
- the section and plugin page tabs and the `All projects` switch push, so each move inside settings is a history entry; the settings route retains `from` across every navigation inside settings, so leaving settings returns to the view the user came from, also after a reload

## Side Effects

- `create-preferences.ts:createSettingsLayers`: subscribes to `settings.changes` for `{scope: 'project', namespace}` and `{scope: 'global', namespace}`; writes call `settings.set` / `settings.delete` on the selected scope

## Verification

- Run: `pnpm exec turbo run typecheck test --filter=@internal/frontend-defaults` and `pnpm lint` from the repo root
