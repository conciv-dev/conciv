---
'@conciv/types': patch
'@conciv/plugin-try-it': patch
---

The pairing token has one schema, `PairTokenSchema` from `@conciv/types/pair-token`, shared by the try-it plugin and the site; the site's pairing page answers 404 for a token that is not a uuid instead of printing it into the command it asks agents to run.
