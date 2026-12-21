import {describe, expect, it} from 'vitest'
import {EffectSchema} from '../../src/hints/effect.js'
import {StrokeSchema} from '../../src/hints/stroke.js'

describe('the stroke hint', () => {
  it('takes its weight as a token, with a weight per drawing side', () => {
    const weight = {token: 'border.width.thin', as: 'border'}
    const hint = {
      kind: 'stroke',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      align: 'inside',
      weight,
      color: {token: 'border.subtle', as: 'border-subtle'},
      sides: [{side: 'top', weight}],
    }
    expect(StrokeSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a weight in pixels, bare or in a bracket', () => {
    const hint = {
      kind: 'stroke',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      align: 'inside',
      weight: 1,
      color: {token: 'border.subtle', as: 'border-subtle'},
      sides: [],
    }
    expect(StrokeSchema.safeParse(hint).success).toBe(false)
    const authored = {token: 'border.width.thin', as: 'border-[1px]'}
    expect(StrokeSchema.safeParse({...hint, weight: authored}).success).toBe(false)
  })

  it('refuses a key it does not know', () => {
    const hint = {
      kind: 'stroke',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      align: 'inside',
      weight: {token: 'border.width.thin', as: 'border'},
      color: {token: 'border.subtle', as: 'border-subtle'},
      sides: [],
      offset: '-1px',
    }
    expect(StrokeSchema.safeParse(hint).success).toBe(false)
  })

  it('refuses a side at zero, because a side that does not draw is absent', () => {
    const hint = {
      kind: 'stroke',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      align: 'outside',
      weight: {token: 'border.width.thin', as: 'border'},
      color: {token: 'border.subtle', as: 'border-subtle'},
      sides: [{side: 'end', weight: {token: 'border.width.none', as: '0'}}],
    }
    expect(StrokeSchema.safeParse(hint).success).toBe(false)
  })
})

describe('the effect hint', () => {
  it('keeps its layers in paint order', () => {
    const hint = {
      kind: 'effect',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      layers: [
        {layer: 'background-blur', radius: {token: 'blur.md', as: 'backdrop-blur-md'}},
        {
          layer: 'drop-shadow',
          x: {token: 'space.0', as: 'x-0'},
          y: {token: 'space.1', as: 'y-1'},
          blur: {token: 'blur.sm', as: 'blur-sm'},
          spread: {token: 'space.0', as: 'spread-0'},
          color: {token: 'shadow.ambient', as: 'shadow-ambient'},
        },
      ],
    }
    const parsed = EffectSchema.safeParse(hint)
    expect(parsed.success).toBe(true)
    expect(parsed.data?.layers.map((layer) => layer.layer)).toEqual(['background-blur', 'drop-shadow'])
  })

  it('refuses a layer carrying a hex colour', () => {
    const hint = {
      kind: 'effect',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      layers: [
        {
          layer: 'inner-shadow',
          x: {token: 'space.0', as: 'x-0'},
          y: {token: 'space.1', as: 'y-1'},
          blur: {token: 'blur.sm', as: 'blur-sm'},
          spread: {token: 'space.0', as: 'spread-0'},
          color: '#0b0b0b',
        },
      ],
    }
    expect(EffectSchema.safeParse(hint).success).toBe(false)
  })
})
