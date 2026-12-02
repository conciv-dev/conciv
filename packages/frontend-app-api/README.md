# @internal/frontend-app-api

Private, never published, inlined into the builds that use it: the machinery behind `@conciv/frontend-plugin-api`.
Plugins never import it; the shell (`@internal/frontend-defaults`), the test utilities and conciv's own plugins do.

- `src/plugin`: the plugin host: loading plugin bundles, their lifecycle, panels, dialogs, settings pages, stores and
  the one `ctx.ui` (`OpaqueUi.createInstance('v1', ...)` in `src/plugin/ui.tsx`).
- A contribution's `loader` (a panel, a tool's two cards, a tool group entry) is loaded by the host, never by the
  plugin: `createParts` in `src/plugin/host.tsx` runs the load as an Effect on the plugin's abort signal, keeps a
  loaded part per widget and per loader, and keeps no failure, so a retry loads again. When a loader that failed later
  loads, the plugin's render error is cleared from the plugin list. A contribution with `preload: true` starts its load
  when it is added (`ctx.add`); a tool group entry, when the chat pane is made. A failed preload goes to the plugin's
  log, and the first render loads again. `Loaded` in
  `src/plugin/render.tsx` renders one instance: its own resource, Suspense with the pending component and, when the
  contribution gives one, the error component with `retry`; without one the error reaches the contribution's crashed
  card. One instance disposed while it loads never empties another, and once the part is loaded every instance
  renders at once.
- `src/persistence`: the widget's stored state and settings storage.
- `src/frontend-app-api.ts`: the opaque definitions conciv's shell and its own plugins share, so the public SDK exports
  none of them. `OpaqueUi` (made with `createOpaqueType` from `src/opaque.ts`): its public type is the SDK's `Ui`; its
  internal type `InternalUi` adds conciv's own members. Conciv's plugins read it with `OpaqueUi.toInternal(ctx.ui)`.
  `OpaqueNoteCard` the same way: its public type is the SDK's `NoteCard`, its internal type is the `note-card` registry
  token; the one `NoteCard` instance is made here, and the page and recorder plugins and the shell read it with
  `OpaqueNoteCard.toInternal(NoteCard)`.

Invariants: `assertPublicSet` keeps the package private, and `assertPublicTypesPublic`
fails when a public package's built types name it.
