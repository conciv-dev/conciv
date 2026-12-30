---
'@conciv/backend-defaults': patch
'@conciv/harness': patch
'@conciv/home': patch
---

An attached image no longer stays in the project forever. One writer puts it under `.conciv/images/<session>/`, beside the temporary directory the engine hands to every spawned process rather than inside it, for every harness that takes a file reference, a deleted session keeps its images until the retention has passed so a restore still finds them, and an engine start removes the images of a session this project no longer records.
