# One tooltip for the whole widget (CONCIV-130)

Decided by Omri on 2026-12-11. Lines marked **(my call)** are proposals he has not ruled on yet.

## Problem Statement

The widget has five different tooltips, built three different ways, with two different looks:

| Today                                                             | What it is                                                                                                                                                                            | Used by                                                                                                  |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `Tooltip` (kit, `ui-kit-system/src/tooltip.tsx`)                  | Ark wrapper, one zag machine per trigger. Plain look: 11px text, 1px border, no arrow.                                                                                                | `fab`, launcher drag, attachment chip, tool `Chip`, collapsible card, session selector, `ctx.ui.Tooltip` |
| `Tooltip.Group` / `TooltipGroup` (`tooltip-group.tsx`, 561 lines) | A hand-rolled coordinator over the per-trigger machines: one label that glides and swaps its text between neighbours. Its own look: 13px medium text, rounded, tooltip shadow, arrow. | composer actions, composer, message action bar                                                           |
| `TooltipIconButton`                                               | A button and its tooltip fused into one component, with its own copy of the button styles and a third way to share a tooltip.                                                         | 20 files                                                                                                 |
| `TruncatedText`, `TruncatedTextGroup`, `createClipReveal`         | Shows clipped text in full on hover, with its own shared-tooltip mechanism (`useSharedTooltip`).                                                                                      | 25 files, `ctx.ui.TruncatedText`, the tool `Chip`                                                        |
| Native `title=`                                                   | The browser's tooltip.                                                                                                                                                                | 4 spans: status bar chip reason, settings note, shortcuts note, address bar info line                    |

Two tooltips can show at once, they look different, and they behave differently (only the group glides and stays warm).

## Solution

There is **one live tooltip per widget**. Every trigger in the widget (buttons, clipped text, plugin UI) feeds that one tooltip its content. It looks and behaves like today's `Tooltip.Group`, everywhere.

### Behaviour to keep exactly (today's `Tooltip.Group`)

1. **Cold:** pointing at a trigger opens the tooltip after 400ms with a small pop from its side.
2. **Move:** while the tooltip shows, pointing at another trigger switches at once: the box glides to the new trigger with a 320ms spring (bounce 0.1) and resizes to the new content, the arrow glides with it, the old content slides out in the direction of travel and the new content slides in (vertically when the triggers are stacked).
3. **Warm:** for 300ms after the tooltip closes, the next trigger opens at once, with no glide.
4. **Instant:** keyboard focus (focus-visible) opens it at once with no motion.
5. **Touch:** holding a trigger for 500ms opens it (moving more than 10px cancels), the long-press menu is suppressed while holding, and the touchend after a hold does not click.
6. **Press:** pressing a trigger keeps its tooltip closed while the button is down.
7. **Lean:** the label tilts with its glide speed (spring), when turned on.
8. **Fuse:** a bar fills under the trigger during the open delay, when turned on.
9. **Reduced motion:** no open delay, no glide, no pop.
10. **Clipped text:** text that is cut off shows in full on hover, and only when it is cut off.

Because Move only happens while the tooltip is still open, a jump between far-apart triggers (header to composer) opens Warm, not as a long glide. No extra rule is needed.

### Look

The group's look wins everywhere: 13px medium text, rounded, tooltip shadow, arrow, max width 14rem. The plain look is deleted.

## Implementation Decisions

- **One zag tooltip machine per widget, using zag's multi-trigger support.** `@zag-js/tooltip` 1.47.0 has `triggerValue` (several triggers, one content, `triggerValue.set` while open). zag owns the state: open and close delays, switching triggers while open, focus, Escape, aria (`aria-describedby`) and positioning. Our code keeps only what zag does not ship: the glide and swap motion (`tooltip-motion.ts`), the warm window, the touch hold, press-keeps-closed, lean and fuse.
- **Deleted:** `tooltip-group.tsx` (the coordinator), the per-trigger machines in `tooltip.tsx`, `TooltipIconButton`, `TruncatedTextGroup`, `useSharedTooltip`, `createClipReveal`/`revealTriggerProps`, and the four native `title=` tooltips.
- **Kept and reshaped:** `TruncatedText` becomes a trigger of the one tooltip that opens only when clipped. `tooltip-motion.ts` stays.
- **The kit's `Tooltip` keeps Ark's shape and names, cut to what the widget uses (Omri, 2026-12-11; cut 2026-12-13).** Call sites write Ark's tooltip minus the parts the one box owns (Omri, 2026-12-12): `Root`, `Trigger`, `Content` and `Provider`. `Positioner`, `Arrow` and `ArrowTip` are gone from the kit, because the one box holds the only positioner and arrow; a call-site copy would only drop its props silently. Of Ark's props, the kit keeps only those a call site uses, with Ark's names and meaning (Omri, 2026-12-13, after a count of every call site): `Root` takes `disabled`, `positioning`, `openDelay`, `closeOnClick`, `closeOnPointerDown`, `ids.trigger` and a controlled `open` (the session row's "Copied" note: a `Root` with `open` and no `Trigger`, anchored by `positioning.getAnchorElement`); `Trigger` takes `asChild`. Gone, because no product or story code used them and they caused most review findings: `defaultOpen`, `onOpenChange`, `triggerValue`, `defaultTriggerValue`, `onTriggerValueChange`, several triggers per `Root` (`Trigger value`), `Tooltip.Context` (`setOpen`, `setTriggerValue`, `reposition`), `ids.content`, `closeDelay`, `closeOnEscape`, `closeOnScroll`, `interactive`, `lazyMount` and `unmountOnExit`. One `Root` has one `Trigger`. A prop comes back, with Ark's meaning, the day a call site needs it:

  ```tsx
  <Tooltip.Root positioning={{placement: 'bottom'}}>
    <Tooltip.Trigger asChild={(props) => <Button {...props()} variant="ghost" size="icon" aria-label="Copy" />} />
    <Tooltip.Content>
      Copy <Kbd>⌘C</Kbd>
    </Tooltip.Content>
  </Tooltip.Root>
  ```

  What changes is underneath: a call site's `Root` owns no machine of its own. It joins the widget's one zag tooltip machine as one of its triggers, and its `Content` becomes what the one tooltip shows while that trigger is active. Its props keep Ark's meaning for that call site: `positioning` is used while it is active, and `disabled` keeps it from opening (and closes it if it shows). The kit's `EnvironmentProvider` renders the one machine (Omri, 2026-12-11): every place that sets up a widget root already renders it (the panel root, the popped-out window, the kit's test helpers), so no app code mounts a tooltip by hand and every document or shadow root gets exactly one. Storybook's preview adds an `EnvironmentProvider` decorator. `Tooltip.Provider` stays a part for the options (lean, fuse, delays): a nested one replaces the outer for its subtree, which only stories use. A `Root` outside any provider wraps itself in one.

- **`TooltipIconButton` callers** become a kit `Button` inside a `Tooltip.Trigger` (Omri, 2026-12-11: it should not exist).
- **Plugin API unchanged (my call):** `ctx.ui.Tooltip`, `ctx.ui.TruncatedText` and `ctx.ui.Chip`'s `tooltip` keep their props and feed the widget's one tooltip.
- **Several widgets on one page** each have their own tooltip.
- **Placement per trigger:** each call site's `positioning` (today `bottom` in the header, `top` elsewhere) applies while its trigger is active. On a switch the one machine repositions to the new side through zag's positioning, and the glide animates from the old box to the new one.
- **Scrolling never closes the tooltip (Omri, 2026-12-12):** an open tooltip stays on its trigger while anything under it scrolls, as `Tooltip.Group` did; Ark's default would close it. With the cut there is no `closeOnScroll` prop. Escape always closes it.
- **Lean and fuse stay options of the one root (my call).** The widget turns lean on at 6° in the kit's `EnvironmentProvider` (Omri, 2026-12-13); fuse stays off; the Storybook journey turns both on to check them.
- **Header tooltips show above their buttons (Omri, 2026-12-13):** the title bar and address bar tooltips take the default `top` placement, over the host page outside the panel; zag flips one below when the panel is docked against the top edge.

### Styling: no UnoCSS hacks (Omri, 2026-12-11)

- The look is built from the uno preset's tokens and named shortcuts only. Any value the group look needs that the preset lacks becomes a named shortcut or token in the preset, never a bracket class, `!` override or inline `style` in component code.
- Only the motion writes styles from code: the glide, swap, lean and fuse run through `element.animate` (Web Animations) or a CSS variable the preset declares, as `tooltip-motion.ts` does today.
- No new `.css` files or rules.

## Testing Decisions

- Each behaviour above (1 to 10) gets a step in a Storybook play-function journey on the kit's tooltip story, using real pointer and keyboard input through user-event, as the group's story does today. Glide and swap are checked by what the user sees (the new content showing at the new trigger, the old content gone), not by animation internals.
- The existing tooltip checks in `frontend-defaults` e2e (`shell.e2e.test.tsx`) and `ui-kit-system` e2e (`agent.e2e.test.tsx`) keep passing, updated only for renamed parts.
- No test is removed unless it tested a deleted component, and its behaviour is covered by the journey.

## Out of Scope

- The status group's `HoverCard`: a rich card, not a tooltip.
- `apps/site`: a separate React app with its own tooltip.
- `title` props that are component titles (card, section, dialog titles), not tooltips.
