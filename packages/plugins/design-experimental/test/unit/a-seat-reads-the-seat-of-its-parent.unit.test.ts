import {z} from 'zod'
import {Effect} from 'effect'
import {readFileSync} from 'node:fs'
import {element} from '../utils/nodes.js'
import {describe, expect, it} from 'vitest'
import {composedPairing} from '../utils/pairing.js'
import type {DomNode, FomNode} from '../../src/model/nodes.js'
import {readFingerprint, type Tree} from '../../src/model/tree.js'
import {CANDIDATES_KEPT, runPairing} from '../../src/pairing/pair.js'
import {FigmaNodesDocumentSchema} from '../../src/figma/figma-schema.js'
import {pickFrame, pickStyleNames, readFomTree} from '../../src/figma/fom-reader.js'
import {MEASURED_BAND, MEASURED_TOLERANCES, NO_DIALECT} from '../../src/pairing/tolerances.js'

describe('a design node whose parent settled on a page element seats under that element', () => {
  const RowSchema = z.strictObject({
    key: z.string().min(1),
    parent: z.string().min(1).nullable(),
    tag: z.string().min(1),
    box: z.strictObject({x: z.number(), y: z.number(), w: z.number(), h: z.number()}),
    text: z.string().nullable(),
    fingerprint: z.string().min(1).nullable(),
  })

  const CaseSchema = z.looseObject({
    head: z.string().min(1),
    revision: z.number().int().positive(),
    route: z.string().min(1),
    answered: z.array(
      z.strictObject({
        design: z.string().min(1),
        page: z.string().min(1).nullable(),
        state: z.string().min(1),
        why: z.string().min(1).nullable(),
      }),
    ),
    design: z.strictObject({
      file: z.string().min(1),
      node: z.string().min(1),
      under: z.string().min(1),
      document: z.unknown(),
    }),
    page: z.strictObject({root: z.string().min(1), rows: z.array(RowSchema).min(1)}),
  })

  const recorded = CaseSchema.parse(
    JSON.parse(readFileSync(new URL('../fixtures/pairing-cases/blog-grid.json', import.meta.url), 'utf8')),
  )

  const pageTree = (): Tree<DomNode> => {
    const nodes = new Map<string, DomNode>(
      recorded.page.rows.map((row): readonly [string, DomNode] => [
        row.key,
        {
          ...element({key: row.key, tag: row.tag, box: row.box, text: row.text, children: []}),
          fingerprint: row.fingerprint === null ? null : readFingerprint(row.fingerprint),
        },
      ]),
    )
    const children = new Map<string, DomNode[]>([...nodes.keys()].map((key) => [key, []]))
    for (const row of recorded.page.rows) {
      const node = nodes.get(row.key)
      const held = row.parent === null ? undefined : children.get(row.parent)
      if (node !== undefined && held !== undefined) held.push(node)
    }
    const grown = (key: string): DomNode => {
      const node = nodes.get(key)
      if (node === undefined) throw new Error(`the recorded page holds no ${key}`)
      return {...node, children: (children.get(key) ?? []).map((child) => grown(child.key))}
    }
    const root = grown(recorded.page.root)
    const byKey: Record<string, DomNode> = {}
    const walk = (node: DomNode) => {
      byKey[node.key] = node
      for (const child of node.children) walk(child)
    }
    walk(root)
    return {root, byKey}
  }

  const designTree = (): Tree<FomNode> => {
    const document = FigmaNodesDocumentSchema.parse(recorded.design.document)
    const frame = pickFrame(document, recorded.design.node)
    if (frame === null) throw new Error(`the recorded answer states no ${recorded.design.node}`)
    const whole = readFomTree(frame, pickStyleNames(document, recorded.design.node))
    const root = whole.byKey[recorded.design.under]
    if (root === undefined) throw new Error(`the recorded answer states no ${recorded.design.under}`)
    const byKey: Record<string, FomNode> = {}
    const walk = (node: FomNode) => {
      byKey[node.key] = node
      for (const child of node.children) walk(child)
    }
    walk(root)
    return {root, byKey}
  }

  const CARDS = [
    {card: '2682:18089', date: '2682:18090', under: '/S0QHjA/EJU6dg/nkvtSw/0_WZig/t-Dr-w/AswnKw/2S55rQ'},
    {card: '2682:18095', date: '2682:18096', under: '/S0QHjA/EJU6dg/nkvtSw/0_WZig/t-Dr-w/AswnKw#1/2S55rQ'},
    {card: '2821:4396', date: '2821:4397', under: '/S0QHjA/EJU6dg/nkvtSw/0_WZig/t-Dr-w/AswnKw#2/2S55rQ'},
  ]

  const DATE_ELEMENT = 'rnJ_nQ'

  it('tells three identical dates apart by the card each one hangs under, where the page states the same text and the same box three times over', async () => {
    const solved = await Effect.runPromise(
      Effect.gen(function* settle() {
        const composed = yield* composedPairing()
        return yield* runPairing({
          kind: 'fom-dom',
          left: designTree(),
          right: pageTree(),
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
          revision: String(recorded.revision),
        })
      }),
    )
    const seats = new Map<string, string>()
    for (const edge of solved.value.edges)
      if (edge.kind === 'fom-dom' && !seats.has(edge.left.key)) seats.set(edge.left.key, edge.right.key)

    expect(
      recorded.answered.filter((row) => row.why === 'crowded').map((row) => row.design),
      'the run this case was recorded from refused all three dates for want of a margin over the other cards',
    ).toEqual(CARDS.map((one) => one.date))

    expect(CARDS.map((one) => seats.get(one.card) ?? null)).toEqual(CARDS.map((one) => one.under))
    expect(CARDS.map((one) => seats.get(one.date) ?? null)).toEqual(CARDS.map((one) => `${one.under}/${DATE_ELEMENT}`))
    expect(new Set(CARDS.map((one) => seats.get(one.date))).size, 'and no two of them took the same element').toBe(
      CARDS.length,
    )
  })
})
