---
'@conciv/app': patch
---

The not-found screen for an address no route matches is now usable: its card takes pointer events, which the widget's root passes through to the host page, and its "New session" link asks for an open panel, so the recovery lands on a new chat with its composer instead of a hidden panel. The panel reports itself closed on such an address because no matched route declares a shell, rather than by rewriting an address the widget does not own.
