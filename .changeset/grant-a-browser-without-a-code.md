---
'@conciv/protocol': minor
'@conciv/client': minor
'@conciv/cli': minor
'@conciv/home': minor
'@conciv/backend-defaults': minor
'@conciv/backend-test-utils': minor
'@conciv/unplugin': minor
'@conciv/serve': patch
---

A local process that holds the engine token can now grant a reusable browser token, so a scripted browser or a CI run reaches a signed-in widget without minting a single-use login code. `auth.grantBrowser` joins the auth contract next to `issueCode`, gated the same way, and answers the token with the id of the trust row `conciv auth revoke` lists. `conciv auth grant <url> [--label …]` is its command, and it prints the exact `localStorage` key to place the token under, spelled by `engineTokenStorageKey` from `@conciv/client`, the one speller the connection itself reads and writes through. The Vite DevTools dock mints through the same shape, so a row reads the same whichever door granted it. Every mutation of the trust file, in the engine or in the CLI, runs under an exclusive sqlite lock beside it, so a grant in flight can no longer resurrect a token another process just revoked. A grant also keeps only the origin of the page URL it was given, so a path, query, fragment or userinfo in that URL never reaches the trust file.

A granted token now dies on its own. `--ttl` is how long the grant lives, written the way a person types a duration (`90s`, `30m`, `2h`, `7d`), one hour by default and thirty days at most, and it lands on the trust row as `expiresAt`, which `conciv auth revoke` prints — `null` for a browser a person logged in with a code, which keeps its trust until it is revoked. From the moment a grant expires the engine refuses that token and closes the socket holding it, exactly as a revoke does, and the next guarded write of the trust file drops the dead row. `conciv auth grant --out <path>` writes the token to a file only its owner can read and leaves the token out of the answer, which then carries the id, the expiry, the storage key and the path, so a credential need never reach a log or another command's arguments. `writePrivateFile` from `@conciv/home/private-file` is the one writer of those files, mode 0600 through a temp file and a rename, and the trust file, the dev-endpoint file and the engine's model cache all go through it. The test kit's engine handle grants too (`engine.grantBrowser({label, origin, ttlMs})`), so a browser test receives only the granted token and never the engine token. The runbook is `docs/agents/dev-server.md`, and it no longer puts a credential on a command line.
