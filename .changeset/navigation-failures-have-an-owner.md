---
'@conciv/app': patch
---

A navigation the widget makes no longer drops its promise. The title bar's New session is a link, so it has an href, a middle-click and an open-in-new-tab; a titlebar item's move is returned to the runner that already owns its failures; and every move no caller can await — a dialog's dismissal, a hotkey, a reactive redirect, an address-bar place, a plugin's panel or tab call — reports through the widget's log instead of leaving an unhandled rejection in the host page's console with nothing said about which navigation died.
