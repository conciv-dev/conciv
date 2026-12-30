---
'@conciv/backend-defaults': patch
'@conciv/harness': patch
'@conciv/home': patch
'@conciv/backend': patch
---

An attached image no longer stays in the project forever. One writer puts it under `.conciv/images/<session>/`, beside the temporary directory the engine hands to every spawned process rather than inside it, for every harness that takes a file reference, a deleted session keeps its images until the retention has passed so a restore still finds them, and an engine start removes the images of a session this project no longer records. A page screenshot moves out of that temporary directory the same way: it is saved under `.conciv/screenshots/` and its tool result names that path, so nothing that tidies the engine's temporary directory takes a screenshot the agent can still open.
