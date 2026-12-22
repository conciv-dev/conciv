import {Effect} from 'effect'
import {describe, expect, it} from 'vitest'
import type {FomNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {PLAYGROUND_PAIRS, readPlaygroundDesign} from '../utils/playground/playground-pair.js'

describe('a padding the Figma desktop door never states is unread, not a padding of nothing', () => {
  const DESKTOP = 0

  const readDesktop = async (): Promise<Tree<FomNode>> => {
    const pair = PLAYGROUND_PAIRS[DESKTOP]
    if (pair === undefined) throw new Error('the playground names no desktop pair to read')
    return Effect.runPromise(readPlaygroundDesign(pair))
  }

  it('leaves the padding unread on a frame whose design context carries no padding utility, and reads the padding of every frame whose context states one', async () => {
    const tree = await readDesktop()

    expect(
      tree.byKey['2682:18697']?.autoLayout?.padding,
      'the badge row states flex and items-center and no padding at all, so its padding is a thing the door did not say rather than a stated nothing the page can depart from',
    ).toBeNull()
    expect(
      tree.byKey['2682:18696']?.autoLayout?.padding,
      'the header above it states px-64, so the reading that does exist is not lost with the one that does not, and the two sides it says nothing about still read zero, which is the half of this a per-side reading still owes',
    ).toEqual({top: 0, right: 64, bottom: 0, left: 64})
    expect(
      tree.byKey['2682:18698']?.autoLayout?.padding,
      'the badge itself states px-12 and py-4, and a frame stating a padding on every side reads it on every side',
    ).toEqual({top: 4, right: 12, bottom: 4, left: 12})
  })
})
