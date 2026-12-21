import {describe, expect, it} from 'vitest'
import {AlignSchema, BleedSchema, FlowSchema, GapSchema} from '../../src/hints/flow.js'
import {ReflowSchema} from '../../src/hints/reflow.js'

describe('the layout hints', () => {
  it("takes a row that wraps at its children's minimum", () => {
    const hint = {
      kind: 'flow',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      axis: 'row',
      wrap: 'at-child-min',
      align: 'center',
      justify: 'between',
    }
    expect(FlowSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a gap in pixels, refuses a gap that smuggles a margin past the vocabulary, and names no margin hint at all', async () => {
    const target = {model: 'dom', key: 'n1'}
    const design = {model: 'fom', key: 'n1'}
    expect(GapSchema.safeParse({kind: 'gap', target, design, amount: 16, axis: 'both'}).success).toBe(false)
    const amount = {token: 'space.4', as: 'gap-4'}
    expect(GapSchema.safeParse({kind: 'gap', target, design, amount, axis: 'both'}).success).toBe(true)
    expect(GapSchema.safeParse({kind: 'gap', target, design, amount, axis: 'both', margin: 8}).success).toBe(false)
    const module = await import('../../src/hints/flow.js')
    expect(Object.keys(module).some((name) => name.toLowerCase().includes('margin'))).toBe(false)
  })

  it('pushes with auto rather than a margin value', () => {
    const hint = {kind: 'align', target: {model: 'dom', key: 'n1'}, design: {model: 'fom', key: 'n1'}, push: 'auto'}
    expect(AlignSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a bleed with no reason', () => {
    const hint = {
      kind: 'bleed',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      edge: 'inline',
      to: 'container',
      why: '',
    }
    expect(BleedSchema.safeParse(hint).success).toBe(false)
  })

  it('reflows on the container by default stance', () => {
    const hint = {
      kind: 'reflow',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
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
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      on: 'container',
      at,
      becomes: 'column',
      order: null,
    }
    expect(ReflowSchema.safeParse(hint).success).toBe(false)
  })
})
