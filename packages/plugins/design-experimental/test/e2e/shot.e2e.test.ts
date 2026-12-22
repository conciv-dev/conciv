import {describe, expect, test} from 'vitest'
import {readPngSize} from '../../src/model/shot.js'
import {readKeyedElements, type KeyedElement} from '../../src/page/keys.js'
import {shotPage, type ShotTools} from '../../src/page/shot.js'

describe('the page takes a picture of a region at the scale the check asks for', () => {
  const REGION = {width: 200, height: 100}
  const HALF = 0.5
  const NO_RATIO = 0
  const ROUNDING = 1
  const MISSING = -1
  const NO_PLUGINS: ShotTools = {capture: {exclude: '', plugins: []}}
  const UNSTAMPED = '/nothing-in-this-page-carries-this-key'

  const readBytes = (image: string): Uint8Array => Uint8Array.from(atob(image), (character) => character.charCodeAt(0))

  const readKey = (element: HTMLElement): string => {
    const found = (node: KeyedElement): string | null =>
      node.element === element
        ? node.key
        : node.children.reduce<string | null>((hit, child) => hit ?? found(child), null)
    const key = found(readKeyedElements(document.body))
    if (key === null) throw new Error('the page the test built holds no element to picture')
    return key
  }

  const cardInThePage = (): HTMLElement => {
    const host = document.createElement('div')
    const card = document.createElement('div')
    card.setAttribute(
      'style',
      `width: ${String(REGION.width)}px; height: ${String(REGION.height)}px; background: #1d4ed8; color: #fff`,
    )
    card.textContent = 'Spring sale'
    host.append(card)
    document.body.append(host)
    return card
  }

  test('a card 200 by 100 asked for at half scale comes back as PNG bytes 100 by 50, carrying the scale it was taken at and the ratio the page renders at', async () => {
    const card = cardInThePage()

    const reply = await shotPage({key: readKey(card), scale: HALF}, NO_PLUGINS)
    const size = readPngSize(readBytes(reply.image))

    expect(reply.scale).toBe(HALF)
    expect(reply.devicePixelRatio).toBeGreaterThan(NO_RATIO)
    expect(Math.abs((size?.width ?? MISSING) - REGION.width * HALF)).toBeLessThanOrEqual(ROUNDING)
    expect(Math.abs((size?.height ?? MISSING) - REGION.height * HALF)).toBeLessThanOrEqual(ROUNDING)
  })

  test('a key no element in the page carries is refused by that key, so the check is told what it asked for rather than served a picture of something else', async () => {
    cardInThePage()

    await expect(shotPage({key: UNSTAMPED, scale: HALF}, NO_PLUGINS)).rejects.toThrow(UNSTAMPED)
  })
})
