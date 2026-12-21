import {describe, expect, it} from 'vitest'
import {ControlSchema} from '../../src/hints/control.js'
import {HINT_KINDS, HintSchema} from '../../src/hints/hint.js'

describe('the control hint', () => {
  it('names the role the element must take and what the design implies it does', () => {
    const hint = {
      kind: 'control',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      role: 'slider',
      behaviours: ['drag', 'arrow-keys'],
    }
    expect(ControlSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a behaviour outside the closed set', () => {
    const hint = {
      kind: 'control',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      role: 'slider',
      behaviours: ['scrub'],
    }
    expect(ControlSchema.safeParse(hint).success).toBe(false)
  })

  it('reaches the agent through the hint union, beside the stroke and the effect', () => {
    const target = {model: 'dom', key: 'n1'}
    const design = {model: 'fom', key: 'n1'}
    const weight = {token: 'border.width.thin', as: 'border'}
    const control = {kind: 'control', target, design, role: 'combobox', behaviours: ['type', 'open-menu', 'select']}
    const stroke = {
      kind: 'stroke',
      target,
      design,
      align: 'center',
      weight,
      color: {token: 'border.subtle', as: 'border-subtle'},
      sides: [],
    }
    const effect = {
      kind: 'effect',
      target,
      design,
      layers: [{layer: 'layer-blur', radius: {token: 'blur.sm', as: 'blur-sm'}}],
    }
    expect(HintSchema.safeParse(control).success).toBe(true)
    expect(HintSchema.safeParse(stroke).success).toBe(true)
    expect(HintSchema.safeParse(effect).success).toBe(true)
    expect(HINT_KINDS).toContain('control')
  })
})
