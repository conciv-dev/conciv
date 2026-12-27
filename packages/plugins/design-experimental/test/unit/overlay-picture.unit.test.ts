import {describe, expect, it} from 'vitest'
import {
  overlayPicture,
  type CutNothing,
  type KeptPicture,
  type PairedToPage,
} from '../../src/overlay/overlay-picture-machine.js'

describe('the picture behind a box a reader clicked', () => {
  const REGION = '2547:18348'

  const FRAME_WIDTH = 1440

  const DESIGN_NODE = '2682:18579'

  const PAGE_NODE = '/S0QHjA/8v_ZBg/tLtXVw'

  const AT = 1_700_000_000

  const pairedToThePage = (input: {readonly left: string; readonly right: string}): PairedToPage => ({
    kind: 'fom-dom',
    leftKey: input.left,
    rightKey: input.right,
  })

  const kept = (input: {
    readonly picturedNode: string | null
    readonly width: number
    readonly reclaimed?: number
  }): KeptPicture => ({
    digest: `digest-${input.picturedNode ?? 'region'}`,
    role: 'design',
    picturedNode: input.picturedNode,
    width: input.width,
    height: 20,
    bytes: 2048,
    reclaimed: input.reclaimed ?? null,
    at: AT,
  })

  const cutNothing = (designKey: string): CutNothing => ({designKey, pictured: 'unread'})

  const ask = (input: {
    readonly assets: readonly KeptPicture[]
    readonly edges?: readonly PairedToPage[]
    readonly findings?: readonly CutNothing[]
    readonly frameWidth?: number | null
  }) =>
    overlayPicture({
      node: DESIGN_NODE,
      region: REGION,
      assets: input.assets,
      edges: input.edges ?? [pairedToThePage({left: DESIGN_NODE, right: PAGE_NODE})],
      findings: input.findings ?? [],
      frameWidth: input.frameWidth === undefined ? FRAME_WIDTH : input.frameWidth,
    })

  it('answers the crop the run kept for that node, and tells a gap, a reclaimed picture and a doubt apart', () => {
    const held = ask({
      assets: [kept({picturedNode: DESIGN_NODE, width: 109}), kept({picturedNode: null, width: 1440})],
    })
    expect(held).toMatchObject({
      pictured: 'held',
      node: DESIGN_NODE,
      pageKey: PAGE_NODE,
      region: REGION,
      digest: `digest-${DESIGN_NODE}`,
      width: 109,
      scale: {read: 'scale', scale: 1},
    })

    const atTwice = ask({
      assets: [kept({picturedNode: DESIGN_NODE, width: 218}), kept({picturedNode: null, width: 2880})],
    })
    expect(atTwice).toMatchObject({pictured: 'held', scale: {read: 'scale', scale: 2}})

    const noFrame = ask({assets: [kept({picturedNode: DESIGN_NODE, width: 109})], frameWidth: null})
    expect(noFrame).toMatchObject({pictured: 'held', scale: {read: 'unread'}})

    const noRegion = ask({assets: [kept({picturedNode: DESIGN_NODE, width: 109})]})
    expect(noRegion).toMatchObject({pictured: 'held', scale: {read: 'unread'}})

    const neverScored = ask({assets: [kept({picturedNode: null, width: 1440})]})
    expect(neverScored.pictured).toBe('unchecked')

    const cutNone = ask({assets: [kept({picturedNode: null, width: 1440})], findings: [cutNothing(DESIGN_NODE)]})
    expect(cutNone.pictured).toBe('refused')

    const swept = ask({assets: [kept({picturedNode: DESIGN_NODE, width: 109, reclaimed: AT})]})
    expect(swept).toMatchObject({pictured: 'reclaimed', at: AT})

    const unpaired = ask({assets: [kept({picturedNode: DESIGN_NODE, width: 109})], edges: []})
    expect(unpaired.pictured).toBe('unpaired')

    const everyAnswer = [held, neverScored, cutNone, swept, unpaired].map((one) => one.pictured)
    expect(new Set(everyAnswer).size).toBe(everyAnswer.length)

    const WRAPPER = '2259:14369'
    const sharing = {
      assets: [
        kept({picturedNode: DESIGN_NODE, width: 109}),
        kept({picturedNode: WRAPPER, width: 1280}),
        kept({picturedNode: null, width: 1440}),
      ],
      edges: [
        pairedToThePage({left: DESIGN_NODE, right: PAGE_NODE}),
        pairedToThePage({left: WRAPPER, right: PAGE_NODE}),
      ],
    }
    expect(ask(sharing)).toMatchObject({pictured: 'held', width: 109, digest: `digest-${DESIGN_NODE}`})
    expect(
      overlayPicture({...sharing, node: WRAPPER, region: REGION, findings: [], frameWidth: FRAME_WIDTH}),
    ).toMatchObject({
      pictured: 'held',
      width: 1280,
      digest: `digest-${WRAPPER}`,
    })
  })
})
