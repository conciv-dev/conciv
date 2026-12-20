---
'@conciv/app': patch
---

Closing the chat gives focus back to one of three places, in order: the host page element that held focus when the panel opened, the launcher's edge tab, the launcher. Each is accepted only if focus landed on it, so a part that cannot take focus (covered by a plugin overlay, hidden, disabled, gone) hands it on, and a pick that lands nowhere takes focus as soon as the launcher can hold it. A close the host page raced with an open leaves focus where the open put it, a close answered after the host page unmounted the widget moves no focus at all, and a page that docks the chat remembers no host element.
