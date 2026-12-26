import {describe, expect, it} from 'vitest'
import {scorePaint} from '../../src/pairing/paint-agreement.js'
import {deltaE2000, readLab, statesTransparent, type Lab} from '../../src/model/paint.js'
import {MEASURED_TOLERANCES} from '../../src/pairing/tolerances.js'

describe('the scorer reproduces the published CIEDE2000 test vectors', () => {
  const SHARMA_PAIRS = [
    {
      name: 'a blue pair where the rotation term dominates',
      design: {lightness: 50, a: 2.6772, b: -79.7751},
      page: {lightness: 50, a: 0, b: -82.7485},
      deltaE: 2.0425,
    },
    {
      name: 'a near-neutral pair straddling the hue origin',
      design: {lightness: 50, a: 0, b: 0},
      page: {lightness: 50, a: -1, b: 2},
      deltaE: 2.3669,
    },
    {
      name: 'opposite reds that cross the hue wrap',
      design: {lightness: 50, a: 2.49, b: -0.001},
      page: {lightness: 50, a: -2.49, b: 0.0009},
      deltaE: 7.1792,
    },
    {
      name: 'opposite yellows that cross the hue wrap',
      design: {lightness: 50, a: -0.001, b: 2.49},
      page: {lightness: 50, a: 0.0009, b: -2.49},
      deltaE: 4.8045,
    },
    {
      name: 'a quarter turn of hue at equal chroma',
      design: {lightness: 50, a: 2.5, b: 0},
      page: {lightness: 50, a: 0, b: -2.5},
      deltaE: 4.3065,
    },
    {
      name: 'two greens a hair apart',
      design: {lightness: 60.2574, a: -34.0099, b: 36.2677},
      page: {lightness: 60.4626, a: -34.1751, b: 39.4387},
      deltaE: 1.2644,
    },
    {
      name: 'two violets in the rotation band',
      design: {lightness: 22.7233, a: 20.0904, b: -46.694},
      page: {lightness: 23.0331, a: 14.973, b: -42.5619},
      deltaE: 2.0373,
    },
    {
      name: 'two near-blacks where the lightness scale bites',
      design: {lightness: 6.7747, a: -0.2908, b: -2.4247},
      page: {lightness: 5.8714, a: -0.0985, b: -2.2286},
      deltaE: 0.6377,
    },
    {
      name: 'the darkest published pair',
      design: {lightness: 2.0776, a: 0.0795, b: -1.135},
      page: {lightness: 0.9033, a: -0.0636, b: -0.5514},
      deltaE: 0.9082,
    },
  ]

  const PUBLISHED_DECIMALS = 4

  it.each(SHARMA_PAIRS)('matches Sharma, Wu & Dalal on $name', ({design, page, deltaE}) => {
    expect(deltaE2000(design, page)).toBeCloseTo(deltaE, PUBLISHED_DECIMALS)
  })

  it('reads the same difference in either direction', () => {
    const first = {lightness: 50, a: 2.6772, b: -79.7751}
    const second = {lightness: 50, a: 0, b: -82.7485}
    expect(deltaE2000(second, first)).toBeCloseTo(deltaE2000(first, second), PUBLISHED_DECIMALS)
  })
})

describe('the scorer reads colour in the shapes the plugin holds', () => {
  const SLATE_950 = {r: 2 / 255, g: 6 / 255, b: 23 / 255}
  const RED = '#ff0000'
  const WHITE = '#ffffff'

  it('takes a Figma fill against a computed style, and says nothing it cannot parse', () => {
    expect(scorePaint({design: SLATE_950, page: 'rgb(2, 6, 23)', surface: 'flat', variable: null})).toBe('agrees')
    expect(scorePaint({design: SLATE_950, page: '#020617', surface: 'flat', variable: null})).toBe('agrees')
    expect(readLab(undefined)).toBeNull()
    expect(statesTransparent('rgba(0, 0, 0, 0)')).toBe(true)
    expect(statesTransparent('transparent')).toBe(true)
    expect(statesTransparent('oklch(0.62798 0.2577 29.248 / 0)')).toBe(true)
    expect(statesTransparent('color(rec2020 0.5 0.2 0.1)')).toBe(false)
    expect(statesTransparent('oklch(0.97 0 0)')).toBe(false)
    expect(readLab(null)).toBeNull()
    expect(readLab('rgb(2 6 23 / 0.5)')).toEqual(readLab('rgb(2, 6, 23)'))
    expect(readLab('#fff')).toEqual(readLab('#ffffff'))
    expect(readLab('rgb(100%, 100%, 100%)')).toEqual(readLab('#ffffff'))
    expect(scorePaint({design: RED, page: 'oklch(0.62798 0.2577 29.248)', surface: 'flat', variable: null})).toBe(
      'agrees',
    )
    expect(scorePaint({design: RED, page: 'oklab(0.62798 0.22483 0.12591)', surface: 'flat', variable: null})).toBe(
      'agrees',
    )
    expect(scorePaint({design: RED, page: 'oklch(0.62798 0.2577 150)', surface: 'flat', variable: null})).toBe(
      'differs',
    )
    expect(scorePaint({design: WHITE, page: 'lab(100 0 0)', surface: 'flat', variable: null})).toBe('agrees')
    expect(scorePaint({design: WHITE, page: 'lch(100 0 0)', surface: 'flat', variable: null})).toBe('agrees')
    expect(readLab('hsl(0 100% 50%)')).toEqual(readLab(RED))
    expect(readLab('hwb(0 0% 0%)')).toEqual(readLab(RED))
    expect(readLab('hwb(0 100% 0%)')).toEqual(readLab(WHITE))
    expect(readLab('color(srgb 1 0 0)')).toEqual(readLab(RED))
    expect(scorePaint({design: RED, page: 'color(display-p3 1 0 0)', surface: 'flat', variable: null})).toBe('differs')
    expect(scorePaint({design: RED, page: 'color(rec2020 0.5 0.2 0.1)', surface: 'flat', variable: null})).toBe(
      'unstated',
    )
    expect(scorePaint({design: RED, page: 'oklch(0.62798 0.2577 29.248 / 0)', surface: 'flat', variable: null})).toBe(
      'unstated',
    )
    expect(readLab('oklch(0.62798 0.2577 29.248 / 0.5)')).toEqual(readLab('oklch(0.62798 0.2577 29.248)'))
    expect(scorePaint({design: SLATE_950, page: 'var(--background)', surface: 'flat', variable: null})).toBe('unstated')
    expect(scorePaint({design: {r: 2, g: 6, b: 23}, page: 'rgb(2, 6, 23)', surface: 'flat', variable: null})).toBe(
      'unstated',
    )
    expect(scorePaint({design: SLATE_950, page: 'rgba(0, 0, 0, 0)', surface: 'flat', variable: null})).toBe('unstated')
    expect(scorePaint({design: SLATE_950, page: '#00000000', surface: 'flat', variable: null})).toBe('unstated')
    expect(scorePaint({design: {...SLATE_950, a: 0}, page: 'rgb(2, 6, 23)', surface: 'flat', variable: null})).toBe(
      'unstated',
    )
  })
})

describe('the scorer holds a flat area tighter than text and edges', () => {
  const GREY = 'rgb(120, 120, 120)'
  const GREY_A_SHADE_OFF = 'rgb(124, 123, 122)'

  it('calls a barely perceptible shift a difference on a flat area and lets it pass on text', () => {
    expect(scorePaint({design: GREY, page: GREY_A_SHADE_OFF, surface: 'flat', variable: null})).toBe('differs')
    expect(scorePaint({design: GREY, page: GREY_A_SHADE_OFF, surface: 'text-or-edge', variable: null})).toBe('agrees')
    expect(scorePaint({design: GREY, page: GREY, surface: 'flat', variable: null})).toBe('agrees')
    expect(scorePaint({design: GREY, page: GREY, surface: 'text-or-edge', variable: null})).toBe('agrees')
  })
})

describe('the scorer widens the band for a bound notation on every surface it compares', () => {
  const GREY = 'rgb(120, 120, 120)'
  const ONE_NOTATION_OFF = 'rgb(127, 124, 120)'
  const FURTHER_THAN_A_NOTATION = 'rgb(130, 124, 118)'
  const BOUND = 'grey/grey-500'

  const ORIGIN: Lab = {lightness: 0, a: 0, b: 0}

  it('reads a pair past the surface band as agreeing once the design binds a variable, flat or edge alike, and still differs past the bound band', () => {
    const {flatAreaDeltaE2000, provisionalTextAndEdgeDeltaE2000, boundNotationDeltaE2000} = MEASURED_TOLERANCES.color
    const drift = deltaE2000(readLab(GREY) ?? ORIGIN, readLab(ONE_NOTATION_OFF) ?? ORIGIN)

    expect(drift, 'the pair is past both surface bands, so distance alone reads it as a departure').toBeGreaterThan(
      Math.max(flatAreaDeltaE2000, provisionalTextAndEdgeDeltaE2000),
    )
    expect(
      drift,
      'and no further off than one notation of one token, which is what a binding buys',
    ).toBeLessThanOrEqual(boundNotationDeltaE2000)

    expect(scorePaint({design: GREY, page: ONE_NOTATION_OFF, surface: 'flat', variable: null})).toBe('differs')
    expect(scorePaint({design: GREY, page: ONE_NOTATION_OFF, surface: 'text-or-edge', variable: null})).toBe('differs')
    expect(scorePaint({design: GREY, page: ONE_NOTATION_OFF, surface: 'flat', variable: BOUND})).toBe('agrees')
    expect(scorePaint({design: GREY, page: ONE_NOTATION_OFF, surface: 'text-or-edge', variable: BOUND})).toBe('agrees')

    expect(
      deltaE2000(readLab(GREY) ?? ORIGIN, readLab(FURTHER_THAN_A_NOTATION) ?? ORIGIN),
      'and a pair further off than one notation is not swallowed by a binding',
    ).toBeGreaterThan(boundNotationDeltaE2000)
    expect(scorePaint({design: GREY, page: FURTHER_THAN_A_NOTATION, surface: 'text-or-edge', variable: BOUND})).toBe(
      'differs',
    )
  })
})
