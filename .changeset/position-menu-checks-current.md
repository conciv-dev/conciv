---
'@conciv/app': patch
'@conciv/ui-kit-system': patch
---

The Panel position menu checks only the current position, and each row reads icon, name, then the check at the far end, with icons that match the menu's button. Before, every row showed a check. Plugin menus' radio and checkbox rows put the check after the label in the same way. The kit `Menu` draws its `RadioItem`, `CheckboxItem` and `ItemIndicator` parts, and an indicator shows only on a checked row.
