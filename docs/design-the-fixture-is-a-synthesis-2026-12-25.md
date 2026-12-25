# The design fixture is a synthesis, and that makes the journeys stricter

Measured 2026-12-25. **Nothing was changed.** This exists so the next person who notices does not
re-derive it, and so nobody "fixes" the fixture without knowing what it would cost.

## What was noticed

`test/fixtures/figma/pricing.json` is the design side of every scenario journey, and it is not a
captured Figma answer. It carries no `clipsContent` on any of its 36 frames, no `boundVariables`, no
`styles`, and none of `blendMode`, `scrollBehavior` or `opacity`, all of which a real
`GET /v1/files/:key/nodes` emits.

Worth stating plainly, because it surprised the lane that looked: **no fixture in this repo is a REST
capture.** The `test/fixtures/playground/*.json` files are not REST answers in another shape — they
are a different door's answers entirely. `2547-18347.get_design_context.json` is a JSON array whose
first element is 27,498 characters of JSX and Tailwind source.

## Why it does not invalidate the journeys

Six journeys, not five (`pricing-radius` is easy to miss). **Five are unaffected, confidently.** The
sixth, `pricing-complete`, is affected in exactly one claim — and in the safe direction.

With no `boundVariables`, `resolveLength` falls through `namesWhatTheDesignBinds` to
`refusesTheLength`, producing an escape where a real payload would resolve to `{tier: 'bound'}`. And
`colourTolerance` stays at 1 or 2.3 deltaE instead of widening to 3.5 for a bound value.

**The fixture makes the tool stricter than a real payload would, never laxer.** So
`departures === []` passing today is a stronger result than it looks: it holds under the harsher
reading. No journey passes *because* of an omission.

## The measurement that keeps `clipsContent` latent

All 134 child/parent box pairs in the fixture were compared against the parent's
`absoluteBoundingBox`:

```
child/parent box pairs checked: 134
children overflowing their parent box: 0
```

Nothing overflows anything, so a clip narrowed to any ancestor box removes no pixel. The absence is
latent. A future scenario that *does* overflow would make it active, and that is the moment this
changes.

## Using a real payload is blocked twice, and the second one is the hard one

1. **A token.** `GET /v1/files/:key/nodes` needs `X-Figma-Token` or an OAuth bearer.
2. **There is no file.** The journeys name `figma.com/design/pricing/Pricing-390` — file key
   `pricing`, which is not a Figma file key. No `figma.com/design/` URL carrying a real key exists
   anywhere in `test/` or `src/`, and the playground fixtures are named by node id only, with no file
   key recorded.

So no token, however legitimate, opens a file for this design: **the design exists only as this
synthesis.** A real payload needs someone to build this pricing page in a real Figma file, or the key
behind the playground captures.

The call, if both are supplied:
`GET https://api.figma.com/v1/files/{file_key}/nodes?ids={node_id}` with `X-Figma-Token`, node being
the "Pricing / 390" root frame.

## If you are about to replace the fixture

Six journeys implement it. A lane changed it under them earlier the same day and had to account for
what that did to the other four. Replacing it would relax the tool — escapes resolve, colour
tolerance widens — so journeys asserting an empty departure list would still pass, but journeys
asserting a *specific* count or cause may not. Re-derive each of the six, do not assume.
