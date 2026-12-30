import {describe, expect, it} from 'vitest'
import {ReflowSchema} from '../../src/hints/reflow.js'
import {AlignSchema, BleedSchema, FlowSchema, GapSchema, PadSchema} from '../../src/hints/flow.js'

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

  it('refuses a gap in pixels, takes the absence of a length as none while refusing a zero written as a length, keeps a side the hint asks nothing about apart from a side stated as none, refuses a gap that smuggles a margin past the vocabulary, and names no margin hint at all', async () => {
    const target = {model: 'dom', key: 'n1'}
    const design = {model: 'fom', key: 'n1'}
    expect(GapSchema.safeParse({kind: 'gap', target, design, amount: 16, axis: 'both'}).success).toBe(false)
    const amount = {token: 'space.4', as: 'gap-4'}
    expect(GapSchema.safeParse({kind: 'gap', target, design, amount, axis: 'both'}).success).toBe(true)
    expect(GapSchema.safeParse({kind: 'gap', target, design, amount, axis: 'both', margin: 8}).success).toBe(false)
    expect(GapSchema.safeParse({kind: 'gap', target, design, amount: 'none', axis: 'both'}).success).toBe(true)
    expect(GapSchema.safeParse({kind: 'gap', target, design, amount: '0', axis: 'both'}).success).toBe(false)
    expect(GapSchema.safeParse({kind: 'gap', target, design, amount: '0px', axis: 'both'}).success).toBe(false)
    expect(
      PadSchema.safeParse({kind: 'pad', target, design, top: 'none', right: 'agreed', bottom: 'none', left: amount})
        .success,
    ).toBe(true)
    expect(
      PadSchema.safeParse({
        kind: 'pad',
        target,
        design,
        top: 'unstated',
        right: 'unread',
        bottom: 'unnamed',
        left: amount,
      }).success,
      'a side the design never stated, a side the page could not be read at and a side nothing names each say which they are, and none of them is the silence of a missing slot',
    ).toBe(true)
    expect(
      PadSchema.safeParse({kind: 'pad', target, design, top: null, right: 'agreed', bottom: 'agreed', left: amount})
        .success,
      'and a side says one of those words rather than null, so a side the two agree on can never be read as a side the answer never looked at',
    ).toBe(false)
    expect(
      PadSchema.safeParse({kind: 'pad', target, design, top: 0, right: 'agreed', bottom: 'agreed', left: 'agreed'})
        .success,
    ).toBe(false)
    const module = await import('../../src/hints/flow.js')
    expect(Object.keys(module).some((name) => name.toLowerCase().includes('margin'))).toBe(false)
  })

  it('pushes with auto rather than a margin value', () => {
    const hint = {kind: 'align', target: {model: 'dom', key: 'n1'}, design: {model: 'fom', key: 'n1'}, push: 'auto'}
    expect(AlignSchema.safeParse(hint).success).toBe(true)
  })

  it('refuses a bleed that names no side it runs past', () => {
    const hint = {
      kind: 'bleed',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      frame: {model: 'dom', key: 'n0'},
      sides: [],
      to: 'container',
    }
    expect(BleedSchema.safeParse(hint).success).toBe(false)
    expect(BleedSchema.safeParse({...hint, sides: ['right', 'left']}).success).toBe(true)
  })

  it('reflows on the container by default stance', () => {
    const hint = {
      kind: 'reflow',
      target: {model: 'dom', key: 'n1'},
      design: {model: 'fom', key: 'n1'},
      on: 'container',
      holds: 'under-it',
      becomes: 'column',
      arranges: 'row',
      order: null,
    }
    expect(ReflowSchema.safeParse(hint).success).toBe(true)
    expect(
      ReflowSchema.safeParse({...hint, holds: 'at-390px'}).success,
      'a reflow says whether the children keep the smallest width the design states for one, and never the measure itself',
    ).toBe(false)
    expect(ReflowSchema.safeParse({...hint, at: 390}).success).toBe(false)
  })
})
