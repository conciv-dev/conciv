import {describe, expect, it} from 'vitest'
import {AlignSchema, BleedSchema, FlowSchema, GapSchema} from '../../src/hints/flow.js'
import {ReflowSchema} from '../../src/hints/reflow.js'

describe('the layout hints', () => {
  it("takes a row that wraps at its children's minimum", () => {
    const hint = {
      kind: 'flow',
      target: {model: 'fom', key: 'n1'},
      axis: 'row',
      wrap: 'at-child-min',
      align: 'center',
      justify: 'between',
    }
    expect(FlowSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a gap in pixels, and a gap that smuggles a margin past the vocabulary', () => {
    const target = {model: 'fom', key: 'n1'}
    expect(GapSchema.safeParse({kind: 'gap', target, amount: 16, axis: 'both'}).success).toBe(false)
    const amount = {token: 'space.4', as: 'gap-4'}
    expect(GapSchema.safeParse({kind: 'gap', target, amount, axis: 'both'}).success).toBe(true)
    expect(GapSchema.safeParse({kind: 'gap', target, amount, axis: 'both', margin: 8}).success).toBe(false)
  })

  it('has no margin hint at all', async () => {
    const module = await import('../../src/hints/flow.js')
    expect(Object.keys(module).some((name) => name.toLowerCase().includes('margin'))).toBe(false)
  })

  it('pushes with auto rather than a margin value', () => {
    const hint = {kind: 'align', target: {model: 'fom', key: 'n1'}, push: 'auto'}
    expect(AlignSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a bleed with no reason', () => {
    const hint = {kind: 'bleed', target: {model: 'fom', key: 'n1'}, edge: 'inline', to: 'container', why: ''}
    expect(BleedSchema.safeParse(hint).success).toBe(false)
  })

  it('reflows on the container by default stance', () => {
    const hint = {
      kind: 'reflow',
      target: {model: 'fom', key: 'n1'},
      on: 'container',
      at: 390,
      becomes: 'column',
      order: null,
    }
    expect(ReflowSchema.safeParse(hint).success).toBe(true)
  })

  it.each([0, -390, 1.5])('refuses a breakpoint of %s', (at) => {
    const hint = {
      kind: 'reflow',
      target: {model: 'fom', key: 'n1'},
      on: 'container',
      at,
      becomes: 'column',
      order: null,
    }
    expect(ReflowSchema.safeParse(hint).success).toBe(false)
  })
})
