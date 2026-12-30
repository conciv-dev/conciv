import {z} from 'zod'
import {Effect} from 'effect'
import {readFileSync} from 'node:fs'
import {element} from '../utils/nodes.js'
import {describe, expect, it} from 'vitest'
import {composedPairing} from '../utils/pairing.js'
import {mappingOfRows} from '../../src/store/rows.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import {readFingerprint, type Tree} from '../../src/model/tree.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {FigmaNodesDocumentSchema} from '../../src/figma/figma-schema.js'
import {anchorsItsPair, type Edge, EdgeSchema} from '../../src/model/edge.js'
import {pickFrame, pickStyleNames, readFomTree} from '../../src/figma/fom-reader.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'

describe('a design node and the parts its expansion added do not bid against each other for one element', () => {
  const RowSchema = z.strictObject({
    key: z.string().min(1),
    parent: z.string().min(1).nullable(),
    tag: z.string().min(1),
    box: z.strictObject({x: z.number(), y: z.number(), w: z.number(), h: z.number()}),
    text: z.string().nullable(),
    fingerprint: z.string().min(1).nullable(),
  })

  const FrameSchema = z.looseObject({
    device: z.enum(['desktop', 'mobile']),
    frame: z.string().min(1),
    revision: z.number().int().positive(),
    under: z.string().min(1),
    badge: z.string().min(1),
    head: z.string().min(1),
    answered: z.array(
      z.strictObject({
        design: z.string().min(1),
        page: z.string().min(1).nullable(),
        state: z.string().min(1),
        why: z.string().min(1).nullable(),
      }),
    ),
    design: z.strictObject({file: z.string().min(1), node: z.string().min(1), document: z.unknown()}),
    page: z.strictObject({root: z.string().min(1), rows: z.array(RowSchema).min(1)}),
  })

  const recorded = z
    .looseObject({route: z.string().min(1), frames: z.array(FrameSchema).length(2)})
    .parse(JSON.parse(readFileSync(new URL('../fixtures/pairing-cases/blog-badge.json', import.meta.url), 'utf8')))

  type Recorded = z.infer<typeof FrameSchema>

  const pageTree = (frame: Recorded): Tree<DomNode> => {
    const nodes = new Map<string, DomNode>(
      frame.page.rows.map((row): readonly [string, DomNode] => [
        row.key,
        {
          ...element({key: row.key, tag: row.tag, box: row.box, text: row.text, children: []}),
          fingerprint: row.fingerprint === null ? null : readFingerprint(row.fingerprint),
        },
      ]),
    )
    const children = new Map<string, DomNode[]>([...nodes.keys()].map((key) => [key, []]))
    for (const row of frame.page.rows) {
      const node = nodes.get(row.key)
      const held = row.parent === null ? undefined : children.get(row.parent)
      if (node !== undefined && held !== undefined) held.push(node)
    }
    const grown = (key: string): DomNode => {
      const node = nodes.get(key)
      if (node === undefined) throw new Error(`the recorded page holds no ${key}`)
      return {...node, children: (children.get(key) ?? []).map((child) => grown(child.key))}
    }
    const root = grown(frame.page.root)
    const byKey: Record<string, DomNode> = {}
    const walk = (node: DomNode) => {
      byKey[node.key] = node
      for (const child of node.children) walk(child)
    }
    walk(root)
    return {root, byKey}
  }

  const designTree = (frame: Recorded): Tree<FomNode> => {
    const document = FigmaNodesDocumentSchema.parse(frame.design.document)
    const picked = pickFrame(document, frame.design.node)
    if (picked === null) throw new Error(`the recorded answer states no ${frame.design.node}`)
    const whole = readFomTree(picked, pickStyleNames(document, frame.design.node))
    const root = whole.byKey[frame.under]
    if (root === undefined) throw new Error(`the recorded answer states no ${frame.under}`)
    const byKey: Record<string, FomNode> = {}
    const walk = (node: FomNode) => {
      byKey[node.key] = node
      for (const child of node.children) walk(child)
    }
    walk(root)
    return {root, byKey}
  }

  const settle = async (frame: Recorded): Promise<readonly Edge[]> => {
    const solved = await Effect.runPromise(
      Effect.gen(function* paired() {
        const composed = yield* composedPairing()
        return yield* runPairing({
          kind: 'fom-dom',
          left: designTree(frame),
          right: pageTree(frame),
          seeds: [],
          previous: null,
          explained: null,
          carried: null,
          pairing: composed.pairing,
          deadline: {ms: 60_000},
          rules: MEASURED_TOLERANCES,
          dialect: NO_DIALECT,
          band: MEASURED_BAND,
          keep: CANDIDATES_KEPT,
          revision: String(frame.revision),
        })
      }),
    )
    return solved.value.edges.filter((edge) => edge.kind === 'fom-dom')
  }

  const readFrame = (device: Recorded['device']): Recorded => {
    const held = recorded.frames.find((frame) => frame.device === device)
    if (held === undefined) throw new Error(`the recorded case holds no ${device} frame`)
    return held
  }

  const BADGE_ELEMENT = '/S0QHjA/EJU6dg/nkvtSw/e5TJKw/B9yv3g/4ye_pg/yvRjUw'

  const BADGE_ROW = '/S0QHjA/EJU6dg/nkvtSw/e5TJKw/B9yv3g/4ye_pg'

  const PART = '2547:739'

  it('seats the badge on the element its own expanded text took, at both frames of the section, and joins that text under it', async () => {
    const desktop = readFrame('desktop')
    const part = `I${desktop.badge};${PART}`

    expect(
      desktop.answered,
      'the run this case was recorded from gave the badge no element and gave its own expanded text the badge that renders it',
    ).toEqual([
      {design: part, page: BADGE_ELEMENT, state: 'matched', why: null},
      {design: desktop.badge, page: null, state: 'orphan', why: 'contested'},
    ])

    const edges = await settle(desktop)
    const seat = edges.find((edge) => edge.left.key === desktop.badge)
    expect(seat?.right.key).toBe(BADGE_ELEMENT)
    expect(seat === undefined ? null : anchorsItsPair(seat), 'and the badge, not its part, anchors the pair').toBe(true)
    expect(
      seat?.relation,
      'and that anchor sits inside a cover, so it says how it joins and not that it is the same node',
    ).toBe('contains')
    expect(
      seat === undefined ? null : EdgeSchema.safeParse(seat).success,
      'which is what the contract the store reads a stored row back through demands, so the seat survives being written',
    ).toBe(true)

    const joined = edges.find((edge) => edge.left.key === part)
    expect(joined?.right.key).toBe(BADGE_ELEMENT)
    expect(joined?.relation).toBe('part-of')
    expect(
      joined?.cover?.id,
      'under the same cover as the seat itself, so a reading of that element knows two design nodes share it',
    ).toBe(seat?.cover?.id)

    const mobile = readFrame('mobile')
    const atMobile = await settle(mobile)
    const narrow = atMobile.find((edge) => edge.left.key === mobile.badge)
    expect(narrow?.right.key, 'and at the narrow frame the badge takes that element rather than the row above it').toBe(
      BADGE_ELEMENT,
    )
    expect(atMobile.filter((edge) => edge.right.key === BADGE_ROW).map((edge) => edge.left.key)).not.toContain(
      mobile.badge,
    )
  })

  it('reads a stored row the edge contract refuses back as no standing, so one such row cannot wedge a later run', () => {
    const covered = {
      kind: 'fom-dom',
      leftObject: 'left',
      rightObject: 'right',
      leftKey: '3501:1112',
      rightKey: BADGE_ELEMENT,
      state: 'matched',
      runs: 1,
      missing: 0,
      relation: 'equivalent',
      confidence: 0.995_756_861_591_901,
      margin: 0.590_604_823_537_05,
      reason: 'carried',
      reasonDetail: null,
      movedFrom: null,
      movedWhy: null,
      coverId: BADGE_ELEMENT,
      coverLevel: 0,
      refusedTests: null,
      refusedConfidence: null,
      refusedMargin: null,
      refusedWhy: null,
    } as const

    const read = mappingOfRows({edges: [covered], ballots: [], revision: '1075', fingerprints: null})

    expect(read.edges, 'the row states a cover and an equivalence together, which no edge may hold').toEqual([])
    expect(
      read.standings,
      'and the run reads the rest of its pairing rather than failing, which is what revision 1075 of /register did',
    ).toEqual([])
  })

  it('leaves a node whose part took no element refused, so a design node the page does not draw stays unpaired', async () => {
    const desktop = readFrame('desktop')
    const whole = pageTree(desktop)
    const without = (node: DomNode): DomNode => ({
      ...node,
      children: node.children.filter((child) => child.key !== BADGE_ELEMENT).map(without),
    })
    const page = without(whole.root)
    const byKey: Record<string, DomNode> = {}
    const walk = (node: DomNode) => {
      byKey[node.key] = node
      for (const child of node.children) walk(child)
    }
    walk(page)
    expect(Object.keys(byKey), 'the page this reads has no element for the badge at all').not.toContain(BADGE_ELEMENT)

    const solved = await Effect.runPromise(
      Effect.gen(function* paired() {
        const composed = yield* composedPairing()
        return yield* runPairing({
          kind: 'fom-dom',
          left: designTree(desktop),
          right: {root: page, byKey},
          seeds: [],
          previous: null,
          explained: null,
          carried: null,
          pairing: composed.pairing,
          deadline: {ms: 60_000},
          rules: MEASURED_TOLERANCES,
          dialect: NO_DIALECT,
          band: MEASURED_BAND,
          keep: CANDIDATES_KEPT,
          revision: String(desktop.revision),
        })
      }),
    )
    const seated = solved.value.edges.filter((edge) => edge.kind === 'fom-dom').map((edge) => edge.left.key)
    expect(seated).not.toContain(desktop.badge)
    expect(seated).not.toContain(`I${desktop.badge};${PART}`)
  })
})
