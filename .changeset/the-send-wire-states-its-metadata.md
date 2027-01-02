---
'@conciv/types': patch
'@conciv/protocol': patch
'@conciv/backend-defaults': patch
'@conciv/backend-plugin-api': patch
'@conciv/ui-kit-chat': patch
'@conciv/app': patch
---

The send wire now describes a message's metadata, so nothing downstream re-derives it. The chat send input
declared two fields per message, `id` and `role`, and let everything else cross unvalidated; each reader then
rebuilt the shape it expected with its own `safeParse`, eleven times over five namespaces. The input now carries
`metadata: ChatMetadataSchema`, built out of the `conciv`-namespaced shapes that already existed — compaction, a
synthetic message, an outside call, a ui-agent origin and an imported harness id — plus the prompt presentation
the composer writes. `ChatMessage`, `ModelMessage` and `SendContent` carry that metadata as a type, so a reader
takes the value instead of parsing it, and the same schema describes the history the engine hands back.

A message whose metadata does not fit the schema is now a refused send with a typed error, where before it was a
send whose metadata the next reader quietly dropped.
