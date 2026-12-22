import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {PLAYGROUND_PAIRS, readPlaygroundDesign} from '../utils/playground/playground-pair.js'

describe('the facts the Figma desktop door does carry are read off the class names it answers with', () => {
  const PRICING_ONE_AT_1440 = 2

  const readDesktop = async (): Promise<Tree<FomNode>> => {
    const pair = PLAYGROUND_PAIRS[PRICING_ONE_AT_1440]
    if (pair === undefined) throw new Error('the playground names no pair at that width to read')
    return Effect.runPromise(readPlaygroundDesign(pair))
  }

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

  it('still states the facts it does not carry, so landing one fact did not turn the rest into silence', async () => {
    const tree = await readDesktop()

    expect(tree.unread?.flatMap((said) => said.facts)).toEqual([
      'stroke',
      'effects',
      'opacity',
      'reflow',
      'sizing',
      'constraints',
    ])
  })
})
