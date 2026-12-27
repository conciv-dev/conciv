---
'@conciv/cli': patch
'@conciv/errors': patch
---

`conciv auth link` and `conciv auth revoke` now read `CONCIV_PORT` and `CONCIV_TOKEN` before `.conciv/server.json`, the precedence every other command already had and the one the `No conciv dev server on <host>` hint promises. Engine ports are ephemeral, so a `server.json` left by an earlier run names a port nothing answers on; until now `auth link` printed that stale port back at the caller and the documented override could not get past it. `auth link` needs only an origin and a token, so `CONCIV_PORT` with `CONCIV_TOKEN` is enough on its own and it works with no readable `server.json` at all. `auth revoke` edits the engine's trusted-browsers file rather than calling the engine, and only `server.json` says where that file lives, so it still requires the file and `CONCIV_PORT` does not stand in for it.

`CONCIV_PORT` is validated where it is read, against the same shape `server.json`'s port must have: a whole number from 1 to 65535. A value outside that fails every command with the new user error `CONCIV_PORT_INVALID` instead of reaching a URL.
