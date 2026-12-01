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

## The plan

The panel becomes a zag dismissable layer. zag's stack decides who gets Escape, so ProseMirror's `preventDefault` stops mattering, and the selector, the capture snapshot and the `defaultPrevented` gate go away.

1. **Reach `trackDismissableElement` the library way.** Check whether `@ark-ui/solid` re-exports it, or a `DismissableLayer` primitive. If it doesn't, `@zag-js/dismissable` (already in the tree at 1.47.0 through Ark) becomes a direct dependency of `@internal/frontend-defaults`, in the catalog, pinned to the same version as the rest of `@zag-js/*`. **This needs the user's yes before it is added.**
2. **Register the panel.** When the panel is open, its root element is tracked with:
   - `onEscapeKeyDown(event)`: the panel's Escape policy, in order:
     1. If the composer's run can be cancelled or is stopping: cancel it (today's `cancelOnEscape` in `packages/frontend-defaults/src/pane/composer-input-adapter.tsx:40-50`) and `event.preventDefault()`, so the panel stays open.
     2. Else, on the settings route: navigate back to the panel (today's `__root.tsx:451-461`) and `event.preventDefault()`.
     3. Else: let zag call `onDismiss`, which runs `closePanel()`.
   - `onInteractOutside: (event) => event.preventDefault()`: the panel never closes on clicks or focus on the host page.
   - No `pointerBlocking`.
3. **The other screens.** The `closedMatch`/`leaveScreen` branch (`__root.tsx:467-472`) gets the same treatment on that screen's root element, or stays a plain listener if no layer is open there. Decide from the routes: one Escape owner per screen.
4. **The composer's trigger menu** (`packages/ui-kit-tap/src/trigger-menu.tsx`, an `AnchoredListbox`, not an Ark popover) is not in zag's stack today. While it is open it must be the topmost layer, so Escape closes the menu and not the panel. Track its content element as a dismissable layer while open, with `onDismiss` running the existing `dismissMenu`. Remove the Escape branch from `triggerMenuKeyDown` only if the layer now owns it. Check `MENU_KEY_ACTIONS` in `trigger-suggestions.ts`.
5. **Delete:**
   - `OPEN_DISMISSABLE_LAYER_SELECTOR`, the capture-phase `makeEventListener` snapshot, and the `defaultPrevented` check in `__root.tsx`.
   - `cancelOnEscape` in `composer-input-adapter.tsx`, which moves into step 2.1.
   - Whatever of `makeLayerStack` only served the Escape decision. Keep `anyHiding` if other code reads it, after a grep.
6. **Shadow DOM.** The widget lives in a shadow root. zag listens on `getDocument(node)`, and keydown is composed, so it reaches the document. Prove it in the built widget, not only in the test shell.

## Tests

- `packages/frontend-defaults/test/e2e/composer.e2e.test.tsx`, "stopping with Escape": every Escape in this journey goes through the browser's real keyboard (`userEvent` from `vitest/browser`), not `@testing-library/user-event`. Keep one keyboard library per journey, not a mix of the two.
- In that same journey, add the menu step: type `/` so the trigger menu opens, press Escape: the menu closes and the panel stays open. Press Escape again: the panel closes.
- The settings route step (Escape returns to the panel), if an existing journey does not already cover it. Check the settings journey first.
- Mind the test budget: fold into existing journeys, no new files.
- Check the built widget once by hand in `e2e/vite-solid`: open the panel, type, press Escape twice (stop, then close).

## Done

- `git grep -n "defaultPrevented" packages/frontend-defaults/src/routes/__root.tsx` is empty, and so is the grep for `OPEN_DISMISSABLE_LAYER_SELECTOR`.
- No `handleDOMEvents.keydown` for Escape in `ui-kit-tap`.
- Changeset: `@conciv/app`, plus `@conciv/ui-kit-tap` if it changes.
- Fallow audit is clean.

## Open questions for the user

- May `@zag-js/dismissable` become a direct dependency (step 1), if Ark doesn't re-export it?
