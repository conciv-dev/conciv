import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {PLAYGROUND_PAIRS, readPlaygroundDesign} from '../utils/playground/playground-pair.js'

describe('the facts the Figma desktop door does carry are read off the class names it answers with', () => {
  const PRICING_TWO_AT_1440 = 0

  const PRICING_ONE_AT_1440 = 2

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

  it('still states the facts it does not carry, so landing one fact did not turn the rest into silence', async () => {
    const tree = await readDesktop()

    expect(tree.unread?.flatMap((said) => said.facts)).toEqual([
      'effects',
      'opacity',
      'reflow',
      'sizing',
      'constraints',
    ])
  })
})
