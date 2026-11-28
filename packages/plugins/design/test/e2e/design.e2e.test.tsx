import {describe, expect} from 'vitest'
import {test} from '@conciv/backend-test-utils'
import logoTile from '../fixtures/figma/logo-tile.json'
import logoTileImage from '../fixtures/figma/logo-tile.png?inline'
import type {Row} from '../../src/model/check.js'
import {checkPage, openDesign, readFrames, rowTexts} from '../utils/design-page.js'

describe('a Figma effect', () => {
  test('is carried into the design and flagged when the page leaves it out', async ({createEngine}) => {
    const engine = await openDesign(createEngine)
    const frames = [{document: logoTile, image: logoTileImage}]
    const effect = (row: Row) => row.property === 'effect'
    const got = await readFrames(engine, {frames, variant: 'logo-tile'})
    const glowing = rowTexts(await checkPage(engine), effect)
    await readFrames(engine, {frames, variant: 'logo-tile-flat'})
    const flat = rowTexts(await checkPage(engine), effect)
    expect([got.frames[0]?.nodes.find((node) => node.id === '100:1683')?.effects, glowing, flat]).toEqual([
      [{type: 'inner-shadow', color: '#ffffff', opacity: 0.5, x: 0, y: 0, blur: 14, spread: 6}],
      [],
      ['wrong effect at [100:1683]: inner shadow 0 0 14px 6px #ffffff at 50% expected, none found'],
    ])
  })
})
