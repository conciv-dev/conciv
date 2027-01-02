---
'@conciv/ui-kit-chat-tools': patch
'@conciv/ui-kit-chat': patch
---

One reader for a Claude Code `Bash` result. The same payload was decoded in two places with two schemas:
`turn-rollup.ts` read it to decide whether a call failed, `bash-output.ts` read it to fill the card, and the two
schemas disagreed. The rollup's copy accepted any JSON object as a Bash payload and returned nothing for text it could
not parse; the card's copy demanded at least one of `stdout`, `stderr` or `exitCode`, and showed the raw text when the
payload was not one. The card's reading is the right one, because a payload naming none of those three fields is not a
Bash reply and the difference is visible to the reader.

The reader now lives once, in `@conciv/ui-kit-chat/tools` beside the other result readers, and the rollup takes the
value from it. `parseBashOutput` and `BashOutput` are still exported from `@conciv/ui-kit-chat-tools`, now from that
one definition. The exit code a rollup reads is unchanged: every payload the two schemas judged differently carries no
exit code either way.

`parseBashOutput` and the `BashOutput` type now live in `@conciv/ui-kit-chat` and are re-exported from `@conciv/ui-kit-chat-tools` beside `humanToolName`, `nowTitle` and `schemaParams`, which already came from there. That changes their type identity for anyone importing them from `@conciv/ui-kit-chat-tools`, which the API snapshot records as a breaking change to that package's surface.
