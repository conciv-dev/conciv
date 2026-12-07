---
'@conciv/app': patch
'@conciv/backend-defaults': patch
---

A session with no messages yet previews in the session picker as "No messages yet" instead of "Couldn’t load this session." with a Retry: the engine answers `sessions.preview` for a saved session with no messages with an empty page, and keeps NOT_FOUND for a session it does not have.
