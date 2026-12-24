import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {PLAYGROUND_PAIRS, readPlaygroundDesign} from '../utils/playground/playground-pair.js'

describe('the facts the Figma desktop door does carry are read off the class names it answers with', () => {
  const PRICING_TWO_AT_1440 = 0

  const PRICING_ONE_AT_1440 = 2

  const UNSPOKEN_NODES = ['2277:14567', '2547:17752', '2547:17755', '2547:17758', '2547:17761', '2287:96']

  const FIRST_UNSPOKEN = '2277:14567'

  const readRecorded = async (at: number): Promise<Tree<FomNode>> => {
    const pair = PLAYGROUND_PAIRS[at]
    if (pair === undefined) throw new Error('the playground names no pair at that width to read')
    return Effect.runPromise(readPlaygroundDesign(pair))
  }

  const readDesktop = async (): Promise<Tree<FomNode>> => readRecorded(PRICING_ONE_AT_1440)

  it('reads whether a frame clips its content, so a frame that states overflow-clip is a frame the bleed reading can hang off and one that states nothing is not read as clipping', async () => {
    const tree = await readDesktop()

    expect(
      tree.byKey['2682:18579']?.name,
      'the frame the agreeing half is read at is in this recording, so a renumbered recording fails rather than passing on a node that states nothing',
    ).toBe('Frame 7')
    expect(
      tree.byKey['2682:18579']?.clips,
      'that frame states no overflow utility at all, and a frame Figma did not say clips does not clip',
    ).toBe(false)
    expect(tree.byKey['2547:17601']?.name, 'the badge the clipping half is read at is in this recording').toBe('Badge')
    expect(
      tree.byKey['2547:17601']?.clips,
      'the badge states overflow-clip, which is the only thing this door ever says about clipping',
    ).toBe(true)
  })

  it('reads the stroke a frame draws, its weight and the variable its colour is bound to, and states no stroke where the frame draws none', async () => {
    const tree = await readRecorded(PRICING_TWO_AT_1440)

    expect(tree.byKey['2682:18697']?.name, 'the frame the agreeing half is read at is in this recording').toBe(
      'Frame 7',
    )
    expect(
      tree.byKey['2682:18697']?.stroke,
      'that frame writes no border utility, and a frame Figma did not say draws an edge draws none',
    ).toBeNull()
    expect(
      tree.byKey['2547:18051']?.stroke,
      'the outline button writes border and border-[var(--outline/border,#e5e7eb)], which is one pixel of the colour that variable names',
    ).toEqual({
      align: 'inside',
      weight: 1,
      sides: null,
      paints: [{layer: 'solid', color: {r: 229, g: 231, b: 235, a: 1, token: 'outline/border'}}],
    })
    expect(
      tree.byKey['2259:14401']?.stroke?.weight,
      'a numbered border utility states its own weight, so border-3 is three pixels and not the one pixel the bare word means',
    ).toBe(3)
  })

  it('reads every shadow a frame casts, however many a single utility holds, and states none where the frame casts none', async () => {
    const tree = await readRecorded(PRICING_TWO_AT_1440)

    expect(
      tree.byKey['2682:18697']?.effects,
      'that frame writes no shadow utility, and a frame Figma did not say casts a shadow casts none',
    ).toEqual([])
    const FIVE_PER_CENT_OF_BLACK = 0x0d / 0xff

    expect(
      tree.byKey['2547:18051']?.effects,
      'the button writes shadow-[0px_1px_2px_0px_#0000000d], which is one drop shadow one pixel down, two of blur and five per cent of black',
    ).toEqual([
      {
        layer: 'drop-shadow',
        x: 0,
        y: 1,
        blur: 2,
        spread: 0,
        color: {r: 0, g: 0, b: 0, a: FIVE_PER_CENT_OF_BLACK, token: null},
      },
    ])
    expect(
      tree.byKey['2259:14401']?.effects.map((effect) => ('blur' in effect ? effect.blur : null)),
      'one drop-shadow utility holds two shadows separated by a comma, and both are read rather than the first standing for the pair, each as the blur radius twice the standard deviation a CSS filter states',
    ).toEqual([15, 6])
    expect(
      tree.byKey['2259:14401']?.effects.map((effect) => ('blur' in effect ? effect.spread : null)),
      'a filter states no spread at all, which is a thing the door does not know rather than a spread of zero',
    ).toEqual([null, null])
  })

  it('still states the facts it does not carry, reads the growth its class names do state, and keeps a fact it carried for some nodes and not others apart from both', async () => {
    const tree = await readDesktop()

    expect(
      tree.unread?.filter((said) => said.how === 'uncarried').map((said) => said.facts),
      'landing four facts did not turn the three that are left into silence',
    ).toEqual([['opacity', 'reflow', 'constraints']])

    const unspoken = tree.unread?.filter((said) => said.how === 'unspoken') ?? []

    expect(
      unspoken.map((said) => said.facts),
      'the words this answer did not write for some of its text nodes, and the growth it wrote no sizing class for on some of its nodes, are unread too, and neither is a fact the door does not carry: it carried both for the rest, so each claim stands in its own entry and the uncarried list above is still the facts this door never states for any node',
    ).toEqual([['text'], ['sizing']])
    expect(
      tree.byKey['2277:14563']?.sizing,
      'a node this answer writes w-[228px] and self-stretch for states a width fixed at the node itself and a height that fills, which are the growth words this door does carry and the fact that names them',
    ).toEqual({h: 'fixed', v: 'fill'})
    expect(
      tree.byKey['2277:14567']?.sizing,
      'a text node this answer writes both min-w-full and w-[min-content] for fills its width: Figma writes the intrinsic word beside the stretch for a text that fills, and reading the intrinsic one instead would report a hug the designer never stated',
    ).toEqual({h: 'fill', v: null})
    expect(
      unspoken.flatMap((said) => (said.how === 'unspoken' && said.facts.includes('text') ? said.nodes : [])),
      'the entry names the nodes rather than counting them, so a reader can see which text statements this region is missing',
    ).toEqual(UNSPOKEN_NODES)
    expect(
      tree.byKey[FIRST_UNSPOKEN]?.text,
      'each of those nodes still states the type its class names carry, which is the whole reason the entry is about the words and not about the text',
    ).toMatchObject({content: null})
    expect(
      tree.unread?.[0]?.reason,
      'the three it never expresses are refused because no utility in the answer states them',
    ).toContain('writes no utility anywhere in that tree')
    expect(
      unspoken.find((said) => said.facts.includes('sizing'))?.reason,
      'a node this answer writes no sizing class for is a node whose growth went unsaid, which a reader deciding whether to go to the REST API needs told apart from a design that states none',
    ).toContain('states a growth word only on the nodes it writes a sizing class for')
  })
})
