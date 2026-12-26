# DesignLayer: a layer composes its own parts

## Why

The overlay draws four layers — FOM, DOM, CSSOM, COM — and they differ in what they know, not in how
they are drawn. Today that difference is carried two ways, both of them weak.

`OverlayNode` (`src/overlay/overlay-rpc.ts:25`) is one flat schema holding every layer's fields with
the rest nullable: `stated` and `states` mean something only for FOM, `unitKey` and `sourceKey` only
for COM, `text` for FOM and DOM. Nothing in the type says which pairs go together, so every reader
re-derives it and a null is ambiguous between "this layer has no such fact" and "this layer has one
and it could not be read".

`overlay-layer.tsx:264` dispatches on the layer with a `Show` ladder into four components that
already exist and already hold the right knowledge:

```tsx
<Show when={props.drawn.layer === 'fom'}><DesignFacts …/></Show>
<Show when={props.drawn.layer === 'dom'}><PageFacts …/></Show>
<Show when={props.drawn.layer === 'cssom'}><PairFacts …/><PaintedFacts …/></Show>
<Show when={props.drawn.layer === 'com'}><ComponentFacts …/></Show>
```

The composition is therefore already there in substance. What is missing is a seam that names it, so
that adding a layer, or giving a layer a part the others do not have, is a local change rather than
an edit to a ladder, a flat schema and a shared card.

This is worth doing because the hover detail is the point of the overlay and it is currently the
thinnest part of it: each layer shows a few lines because the shared card can only afford what all
four can fill.

## What this is not

It is not the fix for the scattered boxes. That is a scale defect in
`src/overlay/overlay-draw-machine.ts` — a paired design box takes its position from its partner and
its size from a global vote — and it is being fixed on `fix/a-paired-box-takes-its-partners-scale`.
This spec assumes that has landed, so the structure rests on a correct transform rather than being
designed around a wrong one.

It is also not a rendering engine per layer. Three of the four layers resolve `drawnAt` to a live
page element and read its real rect, so their transform is the identity; only FOM lives in the
design's coordinate space and needs placing. Four engines of which three are identity would be
ceremony. The layers differ in what they say, and that is what gets a seam.

## The shape

A compound component in the plugin's own package, `src/overlay/design-layer.tsx`. Never in
`ui-kit-*` and never in the internal plugin ui: a plugin that misses a part builds it in its own
package. If any part wraps an Ark primitive it keeps Ark's own part and prop names.

```tsx
<DesignLayer.Root layer="cssom" node={node}>
  <DesignLayer.Box />
  <DesignLayer.Label />
  <DesignLayer.Card>
    <DesignLayer.Identity />
    <DesignLayer.Detail />
    <DesignLayer.Causes />
  </DesignLayer.Card>
</DesignLayer.Root>
```

`Root` holds the layer and its node in context and renders nothing itself. `Box`, `Label`, `Card`,
`Identity` and `Causes` are shared: every layer has a rectangle, a tone, a name, a key and findings.
`Detail` is the slot each layer fills with what only it knows, and it is where the four existing
fact components move to, unchanged in substance.

A layer that wants a part the others lack adds it under its own folder and composes it. Nothing in
the shared parts learns about it.

## The node types

Replace the flat `OverlayNode` with a discriminated union on `layer`, so each variant carries only
the facts its layer has and a null means one thing again:

- `FomNodeView` — `stated`, `states`, `boxless`, `text`, `pairedTo`, `state`, `confidence`, `margin`
- `DomNodeView` — `text`, `drawnAt`
- `CssomNodeView` — `drawnAt`, `pairedTo`, and the painted attribution
- `ComNodeView` — `unitKey`, `sourceKey`, `drawnAt`

Shared across all four: `layer`, `key`, `name`, `parentKey`, `drawnAt`, `findings`, `violated`,
`reason`.

The union is a zod discriminated union in `overlay-rpc.ts`, so the rpc validates each layer's own
shape at the boundary rather than accepting any flat row and letting the view sort it out. Where a
fact exists for a layer but could not be read, that stays distinct from the fact not applying: the
variant declares the field and the value is null with a `reason`, rather than the field being absent
from the variant.

## What moves, and what does not

| Moves                                             | Stays                                              |
| ------------------------------------------------- | -------------------------------------------------- |
| The four fact components, into `Detail` per layer | `overlay-draw-machine.ts`, pure and shared         |
| The `Show` ladder, replaced by composition        | `overlay-nodes-machine.ts` edge resolution         |
| `OverlayNodeSchema`, into a discriminated union   | `LAYER_TONES`, `LAYER_LABEL` in `overlay-tones.ts` |
| The card's layout, into `Card` + parts            | The layer toggles and their stored state           |

The draw machine stays one machine. It is pure, synchronous and `(input, previous) => output`, and
splitting it per layer would buy nothing while costing the single place where placement is decided
and tested.

## Why it is worth the change

Three things get cheaper, and each one is a thing we have already wanted:

1. **Hover detail per layer.** The original ask for the overlay was that hovering shows more, and
   each layer can then show what it actually holds instead of the intersection of all four.
2. **A fifth layer.** SRC exists as a model and has no layer. Under a union and a composed `Detail`
   it is a new variant and a new `Detail`, touching no shared part.
3. **A null stops being ambiguous.** The union makes "this layer has no such fact" a type-level
   statement and leaves null to mean "could not be read", which the panel can then say out loud.

## Verification

- `turbo run test typecheck --filter=@conciv/plugin-design-experimental`, whole suite, never a named
  list.
- The existing overlay tests must pass unchanged where they assert what a reader sees. A test that
  has to change to accommodate the union is a signal the union is wrong, not that the test is.
- One new unit case per layer variant proving the rpc refuses a row carrying another layer's facts.
- `conciv.testBudget` rises by exactly the cases added, accounted per case in the commit body.
- `fallow audit --format json --quiet --explain --gate-marker agent` before committing.

## Open, and deliberately not decided here

- Whether `Box` and `Card` should be one part or two. Today the rectangle and the hover card are
  drawn by separate components with a shared tone; keeping them separate is the smaller change and
  the spec assumes it, but a single part with a `presence` prop may read better once the parts exist.
- Whether `Detail` takes the node from context or as a prop. Context matches how Ark compounds read,
  a prop is easier to test in isolation.
