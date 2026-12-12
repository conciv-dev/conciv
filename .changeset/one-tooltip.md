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
`Button` + `Tooltip.Content`, and `TruncatedText` reveals clipped text through the one tooltip. `Button`'s `icon-xs`,
`icon-sm`, `icon` and `icon-lg` sizes are plain squares (24, 28, 32 and 36px), as in shadcn: callers pass no sizing, and
the icon inside gets a default size (16px in `icon-xs`, 20px in the others) unless it sets its own. The status bar's failed
run reason, the settings and shortcut notes and the address bar's project root show in the one tooltip instead of the
browser's.
