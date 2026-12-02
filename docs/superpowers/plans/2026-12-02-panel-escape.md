# Escape closes the panel: one owner, zag's layer stack

Rebuild plan for PR #1270 (`fix/panel-escape`). Do not reuse that branch.

## The bug (verified against source)

In the built widget, Escape typed in the composer never closes the panel.

- ProseMirror's `editHandlers.keydown` runs `captureKeyDown`, which returns `true` for keyCode 27 (`prosemirror-view@1.42.8`, `dist/index.js:2819`: `else if (code == 13 || code == 27) return true`). The view then calls `preventDefault()` on every Escape.
- The panel's Escape handler (`packages/frontend-defaults/src/routes/__root.tsx:446-473`) returns early on `event.defaultPrevented` (line 450).
- Tests missed it: `@testing-library/user-event` sends Escape with `keyCode` 0, which ProseMirror does not treat as Escape. A real keyboard (vitest browser `userEvent`, CDP) sends 27.

## Why #1270 is the wrong fix

#1270 adds `escapeLeavesTheEditor` as `handleDOMEvents.keydown` in two editors (`rich-text-field.tsx`, `mention-field.tsx`). Returning `true` there makes ProseMirror skip its whole keydown path for that event, `handleKeyDown` props and keymaps included. It patches the symptom in every editor that exists today, and the next editor or widget that calls `preventDefault` on Escape breaks the panel again.

The cause is the panel's ownership signal. `__root.tsx` decides who owns Escape with three hand-rolled pieces:

1. `event.defaultPrevented` as "someone inside handled it" (line 450).
2. A capture-phase `window` keydown listener that snapshots "was a layer open" (lines 434-444).
3. `OPEN_DISMISSABLE_LAYER_SELECTOR` (line 97), a CSS selector that guesses open Ark layers from `data-scope`/`data-part`/`data-state`, plus our own `makeLayerStack` (`packages/frontend-app-api/src/lib/layers.ts`).

Ark already has the library answer: every Ark popover, menu, dialog, select and combobox registers in zag's layer stack (`@zag-js/dismissable`, `layer-stack.mjs`). `trackDismissableElement` listens for Escape in the document capture phase, ignores `defaultPrevented` from inner handlers, and calls only the topmost layer's `onEscapeKeyDown`. If that callback calls `preventDefault()`, the dismissal is skipped (`dismissable-layer.mjs:52-58`).

## Ruling (maintainer, 2026-12-02): option B, not zag's layer stack

The first version of this plan made the panel a zag dismissable layer. The implementing agent stopped before writing code, and it was right. zag listens for Escape on the document in the capture phase, before anything inside the widget, so the panel would take Escape away from every inner part that handles Escape itself:

- the terminal (`terminal-surface.tsx:130,142`);
- renaming (`editable.tsx:19`);
- shortcut recording (`shortcuts-list.tsx:100`, `hotkey-recorder.tsx:109`);
- the permission card (`permission-block.tsx:44`);
- the plugin dialog stack (`dialog-stack.tsx:157`);
- drags.

It would also `preventDefault` the host page's own Escapes while the panel is open.

## The plan (B)

1. **`routes/__root.tsx`:** delete `if (event.defaultPrevented) return` from the panel's Escape handler. ProseMirror's `captureKeyDown` sets `defaultPrevented` on every Escape, so it means nothing here.
2. **"Handled, keep the panel open" is `stopPropagation`.**
   - The composer's cancel (`composer-input-adapter.tsx`), `editable.tsx` and the terminal's interrupt already stop propagation.
   - Add it to the terminal's xterm custom key handler for Escape (`terminal-surface.tsx:130`) and to the permission card's Escape reject (`permission-block.tsx:44`).
   - Audit the other Escape owners listed above and add it where a handled Escape must keep the panel open.
3. **"A menu or dialog was open when Escape was pressed"** stays as the capture-phase snapshot (zag closes a layer without stopping the key, so the root still needs it). It reads Ark's own open state if Ark exposes one; otherwise the current `OPEN_DISMISSABLE_LAYER_SELECTOR` stays, and the PR says so. `layers.anyHiding()`/`suppressed` is dead (`register(..., false)` is the only call shape): delete it if nothing reads it.
4. **No new dependency.** The panel stays a bubble-phase handler on the widget root, so the host page's Escapes are never touched.

## Tests

- `composer.e2e` "stopping with Escape": every Escape uses the browser's real keyboard (`userEvent` from `vitest/browser`). It covers: stop the run, then close the panel; with the `/` menu open, Escape closes only the menu.
- Wherever each owner's journey already exists, Escape inside it keeps the panel open:
  - the terminal: Escape goes to the pty;
  - rename: Escape cancels the rename.

  Fold into existing journeys; mind the budget.

- Check the built widget in `e2e/vite-solid`.

## Done

- No `defaultPrevented` check in the panel's Escape handler.
- Changeset: `@conciv/app`, plus each published package touched.
- Fallow is clean.
