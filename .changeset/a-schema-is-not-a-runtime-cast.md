---
'@conciv/ui-kit-chat': patch
'@conciv/app': patch
---

A schema is no longer a runtime cast in the widget. `safeParse` clones: on
`z.object({console: z.array(z.object(...))})` the parsed value shares no array and no entry with its input, so a
schema applied on a render path deep-copies its whole payload on every render. The clone is the symptom; what it
pays for is a value that arrived untyped and is narrowed mid-render so the code can carry on with a type it never
had.

The new `conciv/no-hand-parse` lint rule reports a `.parse(...)` or `.safeParse(...)` whose object is a zod schema,
and is on for `@conciv/ui-kit-chat`, `@conciv/ui-kit-chat-tools` and the widget's frontend defaults. Its message
sends each site to whatever already parses at that boundary — the rpc method's own input, a route's
`validateSearch`, a form's validator — or to carrying the type from its producer.

The rule has two valves, which say different things. A value that genuinely enters the widget at that line
(IndexedDB, `localStorage`, `postMessage`, an agent step's arguments) is parsed once at the read and its file listed
in `allow`, which says the parse is permanently right there and silences it. A site whose fix waits on a wire that
does not exist yet goes in `pending` instead, with the number of sites its file holds: those sites are silent, but
the rule counts them on every run and fails the moment the number changes, so a new hand-parse cannot hide in a
blocked file and a fix cannot leave a stale number behind. Both valves name files, never subtrees.

Four readers now take the type instead of re-deriving it. The router's shown sessions and the quick terminal's exit
link read `router.matchRoutes(pathname, search)`, whose matches are typed per route, so the `/quick` route's search
comes from the `validateSearch` that already parsed it rather than from a second parse of the same object on every
navigation. The panel position menu and the reasoning-effort picker read the choice back out of the list they
rendered, so a value Ark hands back as a string is narrowed by the list that produced it.
