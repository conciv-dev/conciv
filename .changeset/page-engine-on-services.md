---
'@conciv/app': patch
'@conciv/backend': patch
---

The page plugin's engine part imports no Node module: it saves screenshots and grabs, and reads source maps, through the `FileSystem` and `Path` services of its plugin context, and encodes images and inline source maps with Effect's `Base64`. Screenshots and grabs stay at the same paths under `.conciv`.
