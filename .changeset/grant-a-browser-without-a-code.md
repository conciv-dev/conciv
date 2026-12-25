---
'@conciv/protocol': minor
'@conciv/client': minor
'@conciv/cli': minor
'@conciv/serve': patch
---

A local process that holds the engine token can now grant a reusable browser token, so a scripted browser or a CI run reaches a signed-in widget without minting a single-use login code. `auth.grantBrowser` joins the auth contract next to `issueCode`, gated the same way, and answers the token with the id of the trust row `conciv auth revoke` lists. `conciv auth grant <url> [--label …]` is its command, and it prints the exact `localStorage` key to place the token under, spelled by `engineTokenStorageKey` from `@conciv/client`, the one speller the connection itself reads and writes through. The Vite DevTools dock mints through the same shape, so a row reads the same whichever door granted it. Every mutation of the trust file, in the engine or in the CLI, runs under an exclusive sqlite lock beside it, so a grant in flight can no longer resurrect a token another process just revoked. A grant also keeps only the origin of the page URL it was given, so a path, query, fragment or userinfo in that URL never reaches the trust file. The runbook is `docs/agents/dev-server.md`.
