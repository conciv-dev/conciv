import {describe, expect, it} from 'vitest'
import {MediaSchema} from '../../src/hints/media.js'
import {PaintLayerSchema, TypeSchema} from '../../src/hints/type.js'

describe('the media hints', () => {
  it('sizes each kind the way the spec names', () => {
    const target = {model: 'dom', key: 'n1'}
    const design = {model: 'fom', key: 'n1'}
    const icon = {kind: 'media', target, design, as: 'icon', ratio: null, size: '1em', fit: 'none', decorative: false}
    expect(MediaSchema.safeParse(icon).success).toBe(true)
    expect(MediaSchema.safeParse({...icon, size: 'icon-lg'}).success).toBe(true)
    const logo = {
      kind: 'media',
      target,
      design,
      as: 'logo',
      ratio: '3 / 2',
      size: '2em',
      fit: 'contain',
      decorative: false,
    }
    expect(MediaSchema.safeParse(logo).success).toBe(true)
    const art = {kind: 'media', target, design, as: 'art', ratio: '3 / 2', size: '40%', fit: 'cover', decorative: true}
    expect(MediaSchema.safeParse(art).success).toBe(true)
  })

  it('refuses a size that does not follow what the media is', () => {
    const target = {model: 'dom', key: 'n1'}
    const design = {model: 'fom', key: 'n1'}
    const art = {
      kind: 'media',
      target,
      design,
      as: 'art',
      ratio: '3 / 2',
      size: '320px',
      fit: 'contain',
      decorative: true,
    }
    expect(MediaSchema.safeParse(art).success).toBe(false)
    expect(MediaSchema.safeParse({...art, ratio: null, size: 'icon-lg'}).success).toBe(false)
    const logo = {
      kind: 'media',
      target,
      design,
      as: 'logo',
      ratio: null,
      size: '2em',
      fit: 'contain',
      decorative: false,
    }
    expect(MediaSchema.safeParse(logo).success).toBe(false)
    const photo = {
      kind: 'media',
      target,
      design,
      as: 'photo',
      ratio: '3 / 2',
      size: '40%',
      fit: 'none',
      decorative: false,
    }
    expect(MediaSchema.safeParse(photo).success).toBe(false)
  })

  it('trims the half-leading rather than offering a margin', () => {
    const hint = {
      kind: 'type',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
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
