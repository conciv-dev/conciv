# frontend-defaults/src/settings

## Overview

The conciv preferences a user changes on the settings page: their schema, the two stores they live in (namespace `conciv`, the `project` and `global` scopes of the Devframe-contract settings store, applied project over global over defaults), and the TanStack Form wiring that edits them through the `@conciv/ui-kit-system` controls.

## Interface

- `preferences-schema.ts`: the preferences schema (`colorScheme`, `skin`, `launcher`, `openOnLoad`, `closeOnOutsideClick`, `commandShortcuts`, Devframe's hub user settings shapes; a command missing from `commandShortcuts` keeps its default, an empty list turns it off).
- `create-preferences.ts`: both scopes of the `conciv` namespace as live `settings.changes` queries, applied with `mergeSettings(project, global)` of `@conciv/client`, and the writes to the selected scope.
- `preferences-form.tsx`, `form-context.ts`, `setting-fields.tsx`, `settings-ui.tsx`, `setting-note.ts`, `shortcuts-list.tsx`: the TanStack Form form, one per scope, and its fields over the kit controls; every change saves to the form's scope, and a failed save shows on the field.
- `leave-settings.ts:useLeaveSettings()`: the pressed Settings toggle in the session header and Escape; navigates with `replace` to the screen in the settings route's `from` search param: the plugin view with that id, or the session's Chat when `from` is `chat` or absent; sets the session route's `settingsAt` search param to the pathname of the deepest match of the router's latest location, the place inside settings the user leaves.
- `open-settings.ts:useOpenSettings()`: the Settings toggle; resolves `settingsAt` with `router.matchRoutes` and, when its matches include the settings route, pushes the deepest match's route (`router.routesById[routeId].to`) with its params and the current session; otherwise pushes `/panel/$sessionId/settings`, whose index goes to General. A plugin page that is gone still matches `plugins/$page`, and that page sends the user to General itself.
- `settings-search-schemas.ts`, `scope-names.ts`: the layout's search params, `scope` (`project` by default, stripped from the URL, or `global`) and `from` (the screen to return to: `chat` or a plugin view id; optional), and each scope as a phrase.

## Invariants

- `create-preferences.ts` (the write to a scope): a value equal to what applies without the key in the edited file (project: global over defaults; global: the default) deletes the key instead of storing it; `commandShortcuts` is written per entry: only entries that differ from the lower layer (or the default) are kept, so editing one command never freezes the others
- `preferences-schema.ts:PreferencesSchema`: every field has a default and a catch, so a malformed stored value reads as the default
- `preferences-form.tsx:createPreferencesForm`: the form follows the stored snapshot until a field is touched
- a tab is selected by its committed route match (`useMatch`, as the status bar's views), never by the location: a click's `TAB_CLICK` reaches the tabs machine in a microtask after the tab's Link has started the navigation, so the machine still holds the old section, reports the change with the click's source, and the Link makes the one navigation; the section switches when the new matches commit, even while the router's status is still pending
- the section and plugin page tabs and the `All projects` switch push, so each move inside settings is a history entry; the settings route retains `from` across every navigation inside settings, so leaving settings returns to the view the user came from, also after a reload

## Side Effects

- `create-preferences.ts:createSettingsLayers`: subscribes to `settings.changes` for `{scope: 'project', namespace}` and `{scope: 'global', namespace}`; writes call `settings.set` / `settings.delete` on the selected scope

## Verification

- Run: `pnpm exec turbo run typecheck test --filter=@internal/frontend-defaults` and `pnpm lint` from the repo root
