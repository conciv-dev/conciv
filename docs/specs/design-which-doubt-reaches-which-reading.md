# Which doubt reaches which reading

`standsOn` decides what a verdict is allowed to rest on. Two of its gates are narrower than the
question they answer, and after the anchor fix (`6207e0f44c`) five of the seven departures it
un-silenced sit in the gaps.

## The two gaps

```ts
const standsOn = (input) => {
  if (input.pair.confidence < scoredFrom) return 'unconfident'
  if (readsAnotherElement({pair: input.pair, boxes: input.doubt.boxes})) return 'covered'
  if (!readsTheElementsBox(input.hint)) return 'confident' // ← gap one
  const settled = input.doubt.settled.has(standsAt(edgeStanding(input.pair)))
  if (!settled && tookSomethingThatHoldsIt(input.doubt.boxes)) return 'tentative' // ← gap two
  return anchorsItsPair(input.pair) ? 'confident' : 'unconfident'
}
```

**Gap one — six hint kinds never reach a box doubt at all.** `BOX_READINGS` is `flow, gap, pad,
align, bleed, reflow, reach, square, media`. Everything else — `paint`, `growth`, `escape`, `fill`,
`type`, `text` — returns `confident` on the line before any doubt can look at the pair.

The reasoning behind that line is sound as far as it goes: a doubt about _the element's box_ has
nothing to say about a reading of a colour. But it is being used to mean _this reading does not
depend on the pair being right_, and that is false for every kind in the list. A `paint` reading
compares the design node's fill to the fill of **the element the pairing chose**. If the pairing
chose the wrong element, the reading is about the wrong thing, whatever the hint is reading off it.

**Gap two — the doubt fires in one direction only.** `tookSomethingThatHoldsIt` is
`page.w - design.w > lengthPx && page.h - design.h > lengthPx` — the page box bigger on **both** axes,
i.e. the design node was paired to something that _contains_ it.

The mirror is just as wrong and nothing catches it. On `/pricing-01`, `2540:7864` states a 189×48 box
and is paired to a 40×40 element. The design node is four times the element's area. Even `reach`,
which _is_ in `BOX_READINGS`, falls through to `confident`.

Measured, at 1440, on the pairs carrying the seven restored departures:

| anchor                                   | design box | page box       |                   |
| ---------------------------------------- | ---------- | -------------- | ----------------- |
| `2277:14525`                             | 1280×320   | 1280×342       | the right element |
| `2277:14572`                             | 52×24      | 50.9×28        | the right element |
| `2259:14369`                             | 1280×592   | 1280×617       | the right element |
| `2287:4619`                              | 304×32     | 298×32         | the right element |
| `2540:7864`, `2540:7871`                 | **189×48** | **40×40**      | page far smaller  |
| `I2547:18030;2423:2758` and two siblings | **76×20**  | **298–302×50** | page far bigger   |

The first four are plainly correct pairs. The last two groups are plainly wrong ones, and they carry
every one of the seven.

## The shape

**A doubt about the pair reaches every reading taken through that pair.** The gate that asks whether
a hint reads the element's box stops standing in for the gate that asks whether the pair is sound.
Concretely, `standsOn` separates the two questions it currently conflates:

- **Is this pair sound enough to rest a verdict on?** Asked for every reading, whatever the hint
  reads — confidence, the cover level, and how far the two boxes are from each other, in **either**
  direction.
- **Does this particular hint depend on the element's box?** Asked only where it changes the answer,
  which is where a box-shaped doubt would otherwise be raised against a reading that does not read a
  box.

`tookSomethingThatHoldsIt` becomes symmetric: a design node paired to something far bigger and a
design node paired to something far smaller are the same defect seen from two sides, and one name
should cover both.

## What this will cost, and why it is still right

It will raise doubt on readings that are currently reported as confident faults, and some of those
faults are real. **That is the point.** A fault reported through a pair that is four times the size
of its element is not established, whether or not the fault happens to be there. The product's own
rule is that a conclusion rests on a comparison; a comparison through the wrong element is not one.

Expect the departure counts on both routes to fall and the advisory counts to rise. Whoever builds
this measures both and reports them rather than tuning to hold a number.

## Not in this

- **`lengthPx` is not touched.** `theSameBox` comparing within 2 pixels is why the anchor misfire was
  so wide — 1280×592 against 1280×617 reads as "not the same box" by 25 pixels of height. A tolerance
  is a separate decision and is not made here.
- The anchor fix stays exactly as merged. This is about which readings a doubt reaches, not about
  which rows are anchors.
- Nothing about the pairing changes. Two of these pairs are wrong and improving them is a different
  piece of work; this one is about what the check is willing to claim while they are.

## How to know it worked

- A reading of any kind taken through the 189×48-onto-40×40 pair is doubted, `reach` and `paint`
  alike.
- A reading taken through the four plainly-correct pairs above is **not** doubted, so the symmetry
  did not simply widen the net.
- The four readings on the two `Button CTA` labels stay `covered`, as they are today.
