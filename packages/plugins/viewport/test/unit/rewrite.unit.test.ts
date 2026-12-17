import {describe, expect, test} from 'vitest'
import {asProbeQuery, literalUnits, rewriteQuery, rewriteSizes, rewriteUnits, sizeish} from '../../src/rewrite.js'

describe('the css rewriters', () => {
  const matches = (leaf: string) => leaf.includes('max-width: 600px')

  test('each size leaf becomes a constant and every non-size part stays live', () => {
    expect(rewriteQuery('(max-width: 600px)', matches)).toBe('(width >= 0px)')
    expect(rewriteQuery('(min-width: 900px)', matches)).toBe('(width < 0px)')
    expect(rewriteQuery('print', matches)).toBe('print')
    expect(rewriteQuery('(prefers-color-scheme: dark)', matches)).toBe('(prefers-color-scheme: dark)')
    expect(rewriteQuery('screen and (max-width: 600px) and (hover: hover)', matches)).toBe(
      'screen and (width >= 0px) and (hover: hover)',
    )
    expect(rewriteQuery('not all and (max-width: 600px)', matches)).toBe('not all and (width >= 0px)')
    expect(rewriteQuery('(max-width: 600px), (prefers-reduced-motion: reduce)', matches)).toBe(
      '(width >= 0px), (prefers-reduced-motion: reduce)',
    )
    expect(rewriteQuery('((max-width: 600px) or (orientation: landscape))', matches)).toBe(
      '((width >= 0px) or (width < 0px))',
    )
  })

  test('a device feature is asked as its non-device twin, since the probe is a frame and not a screen', () => {
    expect(asProbeQuery('(min-device-width: 700px)')).toBe('(min-width: 700px)')
    expect(sizeish('(min-device-width: 700px)')).toBe(true)
    expect(sizeish('(prefers-color-scheme: dark)')).toBe(false)
  })

  test('a declaration keeps a variable so it follows the frame; an attribute gets literal pixels', () => {
    expect(rewriteUnits('width: 50vw')).toBe('width: calc(50 * var(--conciv-vw, 1vw))')
    expect(rewriteUnits('background: url(a-50vw.png)')).toBe('background: url(a-50vw.png)')
    expect(rewriteUnits('height: 100dvh')).toBe('height: calc(100 * var(--conciv-vh, 1vh))')
    expect(rewriteUnits('content: "50vw"')).toBe('content: "50vw"')
    expect(literalUnits('50vw', {width: 390, height: 844})).toBe('195px')
    expect(literalUnits('10vmin 10vmax', {width: 390, height: 844})).toBe('39px 84.4px')
    expect(rewriteSizes('(max-width: 600px) 100vw, 50vw', matches, {width: 390, height: 844})).toBe(
      '(width >= 0px) 390px, 195px',
    )
  })
})
