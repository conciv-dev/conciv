---
'@conciv/ui-kit-system': patch
---

Every text box in the kit (buttons, inputs, selects, list and menu items, tabs, segments, tooltips, keycaps, callouts, radio cards, tag chips) pads its text from the font's line and cap height, so the space around the letters is the same on every side and a control's size follows its text size. Icon-only buttons are the same frame as a text button, with a one-line-tall glyph. `TooltipIconButton` and `ClipboardCopyButton` take Button's `icon-xs`, `icon-sm`, `icon` and `icon-lg` sizes through a new `size` prop. Text inside a control is centred on its capitals: Button wraps string children itself, and a new `ButtonLabel` part does the same for text inside mixed content.
