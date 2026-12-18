import {describe, expect, it} from 'vitest'
import {MediaSchema, PlaceSchema} from '../../src/hints/media.js'
import {PaintLayerSchema, TypeSchema} from '../../src/hints/type.js'

describe('the media hints', () => {
  it('sizes an icon beside text at 1em', () => {
    const hint = {
      kind: 'media',
      target: {model: 'fom', key: 'n1'},
      as: 'icon',
      ratio: null,
      size: '1em',
      fit: 'none',
      decorative: false,
    }
    expect(MediaSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a pixel size for art', () => {
    const hint = {
      kind: 'media',
      target: {model: 'fom', key: 'n1'},
      as: 'art',
      ratio: '3 / 2',
      size: '320px',
      fit: 'contain',
      decorative: true,
    }
    expect(MediaSchema.safeParse(hint).success).toBe(false)
  })

  it('places a badge half outside the top-end corner', () => {
    const hint = {
      kind: 'place',
      target: {model: 'fom', key: 'n1'},
      at: 'top-end',
      overhang: 'half',
      x: null,
      y: null,
      anchor: null,
    }
    expect(PlaceSchema.safeParse(hint).success).toBe(true)
  })

  it('places a decorative shape by percentage when no corner fits', () => {
    const hint = {
      kind: 'place',
      target: {model: 'fom', key: 'n1'},
      at: null,
      overhang: 'inside',
      x: '40%',
      y: '23%',
      anchor: null,
    }
    expect(PlaceSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a place with neither a corner nor percentages', () => {
    const hint = {
      kind: 'place',
      target: {model: 'fom', key: 'n1'},
      at: null,
      overhang: 'inside',
      x: null,
      y: null,
      anchor: null,
    }
    expect(PlaceSchema.safeParse(hint).success).toBe(false)
  })

  it('refuses a place whose x is not a percentage', () => {
    const hint = {
      kind: 'place',
      target: {model: 'fom', key: 'n1'},
      at: null,
      overhang: 'inside',
      x: '40',
      y: '23%',
      anchor: null,
    }
    expect(PlaceSchema.safeParse(hint).success).toBe(false)
  })

  it('trims the half-leading rather than offering a margin', () => {
    const hint = {
      kind: 'type',
      target: {model: 'fom', key: 'n1'},
      token: {token: 'text.display', as: 'text-display'},
      measure: '24ch',
      lines: null,
      trim: 'cap-alphabetic',
    }
    expect(TypeSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a paint layer carrying a hex value', () => {
    const layer = {layer: 'solid', color: '#0b0b0b'}
    expect(PaintLayerSchema.safeParse(layer).success).toBe(false)
  })
})
