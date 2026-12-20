import {describe, expect, it} from 'vitest'
import {deltaE2000, readLab, scoreColor} from '../../src/check/color-scorer.js'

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

  it('takes a Figma fill against a computed style, and says nothing it cannot parse', () => {
    expect(scoreColor({design: SLATE_950, page: 'rgb(2, 6, 23)', surface: 'flat'})).toBe('agrees')
    expect(scoreColor({design: SLATE_950, page: '#020617', surface: 'flat'})).toBe('agrees')
    expect(readLab('rgb(2 6 23 / 0.5)')).toEqual(readLab('rgb(2, 6, 23)'))
    expect(readLab('#fff')).toEqual(readLab('#ffffff'))
    expect(readLab('rgb(100%, 100%, 100%)')).toEqual(readLab('#ffffff'))
    expect(scoreColor({design: SLATE_950, page: 'var(--background)', surface: 'flat'})).toBe('unstated')
    expect(scoreColor({design: SLATE_950, page: 'oklch(0.13 0.028 261.7)', surface: 'flat'})).toBe('unstated')
    expect(scoreColor({design: {r: 2, g: 6, b: 23}, page: 'rgb(2, 6, 23)', surface: 'flat'})).toBe('unstated')
    expect(scoreColor({design: SLATE_950, page: 'rgba(0, 0, 0, 0)', surface: 'flat'})).toBe('unstated')
    expect(scoreColor({design: SLATE_950, page: '#00000000', surface: 'flat'})).toBe('unstated')
    expect(scoreColor({design: {...SLATE_950, a: 0}, page: 'rgb(2, 6, 23)', surface: 'flat'})).toBe('unstated')
  })
})

describe('the scorer holds a flat area tighter than text and edges', () => {
  const GREY = 'rgb(120, 120, 120)'
  const GREY_A_SHADE_OFF = 'rgb(124, 123, 122)'

  it('calls a barely perceptible shift a difference on a flat area and lets it pass on text', () => {
    expect(scoreColor({design: GREY, page: GREY_A_SHADE_OFF, surface: 'flat'})).toBe('differs')
    expect(scoreColor({design: GREY, page: GREY_A_SHADE_OFF, surface: 'text-or-edge'})).toBe('agrees')
    expect(scoreColor({design: GREY, page: GREY, surface: 'flat'})).toBe('agrees')
    expect(scoreColor({design: GREY, page: GREY, surface: 'text-or-edge'})).toBe('agrees')
  })
})
