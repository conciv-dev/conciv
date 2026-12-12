---
'@conciv/app': patch
'@conciv/ui-kit-system': patch
'@conciv/ui-kit-chat': patch
---

The widget has one tooltip. Every trigger (icon buttons, clipped text, plugin UI) feeds the same live tooltip, so two
tooltips never show at once, they all look alike (13px medium text, rounded, arrow), and moving between triggers glides
the one box to the next trigger and swaps its text. Pointing waits 400ms when cold, opens at once for 300ms after a
tooltip closes, opens at once on keyboard focus, and holding a trigger on touch for 500ms opens it. The kit's `Tooltip`
keeps Ark's parts and props (`Root`, `Trigger`, `Content`, `Context`, `Provider`); `Positioner`, `Arrow` and `ArrowTip`
are gone because the one box owns them. `TooltipIconButton`, `TooltipIconButtonSlot`, `Tooltip.Group` and
`TruncatedTextGroup` are gone: an icon button with a tooltip is `Tooltip.Root` > `Tooltip.Trigger asChild` on a
`Button` + `Tooltip.Content`, and `TruncatedText` reveals clipped text through the one tooltip. `Button` gains the size
`icon-custom` for a caller that sizes it with its own class, and `ClipboardCopyButton` takes it. The status bar's failed
run reason, the settings and shortcut notes and the address bar's project root show in the one tooltip instead of the
browser's.
