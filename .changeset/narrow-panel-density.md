---
'@conciv/app': patch
'@conciv/ui-kit-chat': patch
'@conciv/plugin-recorder': patch
'@conciv/ui-kit-system': patch
'@conciv/plugin-tanstack': patch
---

A chat panel no wider than 400px, such as a phone or a narrow docked strip, spends less width on padding: the panel's side inset and the trace gutter shrink there, so answers, tool rows and their output start closer to the edge. A window too short for the floating panel now gets the full sheet, as a narrow one does.
