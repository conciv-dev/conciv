import {describe, expect, it} from 'vitest'
import {overlayDrawn, readRegistration} from '../../src/overlay/overlay-draw-machine.js'
import type {Anchor, Box, OverlayLayer, OverlayNode} from '../../src/overlay/overlay-rpc.js'

describe('a paired design box takes its own partner scale', () => {
  const STATED_W = 100
  const STATED_H = 50
  const VOTED_SCALE = 3.48

  const EVERY_LAYER: Readonly<Record<OverlayLayer, boolean>> = {dom: true, com: true, cssom: true, fom: true, src: true}

  const UNSCALED =
    'the design box or the partner box it rests on states no width, so no scale can be read from the pair'

  const designNode = (input: {
    readonly key: string
    readonly stated: Box
    readonly drawnAt: string | null
  }): OverlayNode => ({
    layer: 'fom',
    key: input.key,
    name: input.key,
    parentKey: null,
    coverId: null,
    coverLevel: null,
    positions: null,
    stated: input.stated,
    states: 'paints',
    boxless: null,
    drawnAt: input.drawnAt,
    pairedTo: input.drawnAt,
    state: input.drawnAt === null ? 'orphan' : 'matched',
    confidence: null,
    margin: null,
    reason: null,
    text: null,
    unitKey: null,
    sourceKey: null,
    componentKey: null,
    findings: 0,
    violated: 0,
  })

  const pairedAt = (input: {
    readonly key: string
    readonly states: {readonly x: number; readonly y: number}
    readonly scale: number
    readonly drawnAt: {readonly x: number; readonly y: number}
  }) => {
    const stated = {x: input.states.x, y: input.states.y, w: STATED_W, h: STATED_H}
    const partner = {
      x: input.drawnAt.x,
      y: input.drawnAt.y,
      w: STATED_W * input.scale,
      h: STATED_H * input.scale,
    }
    return {key: input.key, partner, node: designNode({key: input.key, stated, drawnAt: `dom-${input.key}`})}
  }

  const boxedAt = (input: {readonly key: string; readonly stated: Box; readonly partner: Box}) => ({
    key: input.key,
    partner: input.partner,
    node: designNode({key: input.key, stated: input.stated, drawnAt: `dom-${input.key}`}),
  })

  it('places every paired design box on its own partner whatever the pairs voted, keeps the voted placing for the design nodes the page built no partner for, and says through the missing count that a pair with no width gave no scale to read', () => {
    const voting = [
      pairedAt({key: 'voting-one', states: {x: 0, y: 0}, scale: VOTED_SCALE, drawnAt: {x: 0, y: 0}}),
      pairedAt({key: 'voting-two', states: {x: 100, y: 0}, scale: VOTED_SCALE, drawnAt: {x: 348, y: 0}}),
      pairedAt({key: 'voting-three', states: {x: 0, y: 100}, scale: VOTED_SCALE, drawnAt: {x: 0, y: 348}}),
    ]
    const outvoted = [
      pairedAt({key: 'outvoted-one', states: {x: 200, y: 0}, scale: 1, drawnAt: {x: 500, y: 600}}),
      pairedAt({key: 'outvoted-two', states: {x: 300, y: 0}, scale: 1.25, drawnAt: {x: 700, y: 700}}),
      pairedAt({key: 'outvoted-three', states: {x: 400, y: 0}, scale: 1.5, drawnAt: {x: 900, y: 800}}),
      pairedAt({key: 'outvoted-four', states: {x: 500, y: 0}, scale: 1.75, drawnAt: {x: 1100, y: 900}}),
      pairedAt({key: 'outvoted-five', states: {x: 600, y: 0}, scale: 2, drawnAt: {x: 1300, y: 1000}}),
    ]
    const widthless = [
      boxedAt({key: 'states-no-width', stated: {x: 0, y: 0, w: 0, h: 10}, partner: {x: 0, y: 0, w: 50, h: 10}}),
      boxedAt({
        key: 'partner-has-no-width',
        stated: {x: 700, y: 0, w: STATED_W, h: STATED_H},
        partner: {x: 0, y: 0, w: 0, h: 20},
      }),
    ]
    const paired = [...voting, ...outvoted, ...widthless]
    const alone = designNode({key: 'no-partner', stated: {x: 10, y: 20, w: 30, h: 40}, drawnAt: null})
    const nodes = [...paired.map((one) => one.node), alone]
    const rects = new Map(paired.map((one) => [`dom-${one.key}`, one.partner]))
    const anchor: Anchor = {
      fomKey: 'voting-one',
      fomBox: {x: 0, y: 0, w: STATED_W, h: STATED_H},
      domKey: 'dom-voting-one',
    }

    const placed = readRegistration({nodes, rects, anchor})

    expect(placed?.placing, 'a minority of the pairs carries the voted scale, as the live page reported').toEqual({
      scale: VOTED_SCALE,
      x: 0,
      y: 0,
    })
    expect([placed?.sizing.voted, placed?.sizing.of], 'three pairs of eight voted that scale').toEqual([3, 8])

    const drawn = overlayDrawn({nodes, layers: EVERY_LAYER, rects, placed})
    const boxAt = (key: string) => drawn.drawn.find((one) => one.id === `fom:${key}`)

    expect(
      [...voting, ...outvoted].map((one) => boxAt(one.key)?.box),
      'every paired design box rests on its own partner, at its own pair scale, not at the scale the pairs voted',
    ).toEqual([...voting, ...outvoted].map((one) => one.partner))
    expect(
      outvoted.map((one) => boxAt(one.key)?.departure),
      'a box drawn on its partner agrees with it',
    ).toEqual(outvoted.map(() => 'agrees'))
    expect(boxAt('no-partner')?.placedBy, 'the design nodes the page built no partner for stay projected').toBe(
      'projected',
    )
    expect(boxAt('no-partner')?.box, 'and a projected box still takes the voted placing, unchanged').toEqual({
      x: 34.8,
      y: 69.6,
      w: 104.4,
      h: 139.2,
    })
    expect(
      drawn.missing,
      'a pair that states no width on one side is accounted for as a pair no scale could be read from, not as a node that states no box',
    ).toEqual([{layer: 'fom', why: UNSCALED, nodes: widthless.length}])
    expect([drawn.placedOnPartners, drawn.projected, drawn.projectedScale]).toEqual([
      voting.length + outvoted.length,
      1,
      VOTED_SCALE,
    ])
  })
})
