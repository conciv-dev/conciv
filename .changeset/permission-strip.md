---
'@conciv/app': patch
'@conciv/ui-kit-chat': patch
'@conciv/ui-kit-system': patch
---

Pending permission cards now sit in their own strip above the composer, right above the queue, instead of at the end of the thread: the call's trace rows arriving later no longer push the card down while you reach for Allow or Deny. TracePermissionBlock drops its trace indent and rail mark. A TruncatedText reveal tooltip opens only when its text is clipped, so hovering text that fits no longer leaves an empty tooltip open that swallows Escape.
