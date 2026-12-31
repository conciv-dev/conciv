import {z} from 'zod'
import type {Tree} from '../../src/model/tree.js'
import type {Standing} from '../../src/model/mapping.js'
import type {Typography} from '../../src/model/typography.js'
import type {DomNode, FomKind, FomNode} from '../../src/model/nodes.js'

const BoxSchema = z.strictObject({x: z.number(), y: z.number(), w: z.number(), h: z.number()})

const CorpusNodeSchema = z.looseObject({
  id: z.string().min(1),
  type: z.string().min(1),
  name: z.string(),
  within: z.string().min(1).nullable(),
  box: BoxSchema,
  text: z.string().optional(),
  image: z.boolean().optional(),
})

export const CorpusDesignSchema = z.looseObject({nodes: z.array(CorpusNodeSchema).min(1)})

const CorpusRowSchema = z.looseObject({
  i: z.number().int().nonnegative(),
  parent: z.number().int().nonnegative().nullable(),
  tag: z.string().min(1),
  truth: z.string().min(1).nullable(),
  also: z.array(z.string().min(1)).optional(),
  text: z.string(),
  box: BoxSchema,
  img: z.boolean(),
})

export const CorpusPageSchema = z.union([
  z.array(CorpusRowSchema),
  z.looseObject({dom: z.array(CorpusRowSchema), removed: z.array(z.string().min(1)).optional()}),
])

export type CorpusNode = z.infer<typeof CorpusNodeSchema>

export type CorpusRow = z.infer<typeof CorpusRowSchema>

export const readPageRows = (parsed: z.infer<typeof CorpusPageSchema>): readonly CorpusRow[] =>
  Array.isArray(parsed) ? parsed : parsed.dom

const UNTYPED: Typography = {
  family: null,
  weight: null,
  size: null,
  lineHeight: null,
  letterSpacing: null,
  italic: null,
  style: null,
  postScript: null,
  capHeight: null,
  baseline: null,
}

const FOM_KIND_OF: Readonly<Record<string, FomKind>> = {
  FRAME: 'frame',
  SECTION: 'frame',
  COMPONENT: 'component',
  COMPONENT_SET: 'component',
  INSTANCE: 'instance',
  GROUP: 'group',
  BOOLEAN_OPERATION: 'group',
  TEXT: 'text',
  RECTANGLE: 'vector',
  ELLIPSE: 'vector',
  VECTOR: 'vector',
  LINE: 'vector',
  STAR: 'vector',
  POLYGON: 'vector',
  REGULAR_POLYGON: 'vector',
  SLICE: 'vector',
}

const UNMAPPED_TYPE_IS_A_CONTAINER: FomKind = 'frame'

const hasArea = (box: {readonly w: number; readonly h: number}): boolean => box.w > 0 && box.h > 0

const fomLeaf = (node: CorpusNode, children: readonly FomNode[]): FomNode => ({
  key: node.id,
  fingerprint: null,
  name: node.name,
  kind: FOM_KIND_OF[node.type] ?? UNMAPPED_TYPE_IS_A_CONTAINER,
  box: node.box,
  ink: null,
  clips: null,
  radius: null,
  text: node.text === undefined ? null : {content: node.text, typography: UNTYPED, case: 'original', align: null},
  fills: [],
  stroke: null,
  effects: [],
  opacity: null,
  autoLayout: null,
  reflow: null,
  sizing: null,
  constraints: null,
  variables: {},
  variants: {},
  children,
})

const walked = <N extends {readonly key: string; readonly children: readonly N[]}>(root: N): Tree<N> => {
  const byKey: Record<string, N> = {}
  const walk = (node: N) => {
    byKey[node.key] = node
    for (const child of node.children) walk(child)
  }
  walk(root)
  return {root, byKey}
}

export const readDesignTree = (nodes: readonly CorpusNode[]): Tree<FomNode> => {
  const held = new Map(nodes.map((node) => [node.id, node] as const))
  const under = new Map<string, string[]>(nodes.map((node) => [node.id, []]))
  const roots: string[] = []
  for (const node of nodes) {
    const parent = node.within === null ? undefined : under.get(node.within)
    if (parent === undefined) roots.push(node.id)
    else parent.push(node.id)
  }
  const grown = (id: string): FomNode => {
    const node = held.get(id)
    if (node === undefined) throw new Error(`the corpus holds no design node ${id}`)
    return fomLeaf(
      node,
      (under.get(id) ?? []).map((child) => grown(child)),
    )
  }
  const [root] = roots
  if (root === undefined || roots.length > 1) throw new Error(`the corpus states ${roots.length} design roots, not one`)
  return walked(grown(root))
}

const NOTHING_RENDERED = null

const domLeaf = (row: CorpusRow, children: readonly DomNode[]): DomNode => {
  const text = row.text.trim() === '' ? NOTHING_RENDERED : row.text
  return {
    key: String(row.i),
    fingerprint: null,
    tag: row.tag,
    box: row.box,
    text,
    textBoxes: null,
    rendered: text,
    marks: row.img
      ? [{kind: 'image', source: String(row.i), natural: {w: row.box.w, h: row.box.h}, decorative: true}]
      : [],
    role: null,
    label: null,
    children,
  }
}

export const readPageTree = (rows: readonly CorpusRow[]): Tree<DomNode> => {
  const held = new Map(rows.map((row) => [row.i, row] as const))
  const under = new Map<number, number[]>(rows.map((row) => [row.i, []]))
  const roots: number[] = []
  for (const row of rows) {
    const parent = row.parent === null ? undefined : under.get(row.parent)
    if (parent === undefined) roots.push(row.i)
    else parent.push(row.i)
  }
  const grown = (i: number): DomNode => {
    const row = held.get(i)
    if (row === undefined) throw new Error(`the corpus holds no page row ${i}`)
    return domLeaf(
      row,
      (under.get(i) ?? []).map((child) => grown(child)),
    )
  }
  const [root] = roots
  if (root === undefined || roots.length > 1) throw new Error(`the corpus states ${roots.length} page roots, not one`)
  return walked(grown(root))
}

export const readTruth = (rows: readonly CorpusRow[]): ReadonlyMap<string, string> => {
  const held = new Map<string, string>()
  for (const row of rows)
    for (const id of [row.truth, ...(row.also ?? [])])
      if (id !== null && id !== undefined && !held.has(id)) held.set(id, String(row.i))
  return held
}

export type Kinship = 'ancestor' | 'descendant' | 'sibling' | 'unrelated'

const readParents = (rows: readonly CorpusRow[]): ReadonlyMap<string, string | null> =>
  new Map(rows.map((row) => [String(row.i), row.parent === null ? null : String(row.parent)] as const))

const climbs = (parents: ReadonlyMap<string, string | null>, from: string, to: string): boolean => {
  let at = parents.get(from) ?? null
  while (at !== null) {
    if (at === to) return true
    at = parents.get(at) ?? null
  }
  return false
}

export const readKinship = (input: {
  readonly parents: ReadonlyMap<string, string | null>
  readonly seated: string
  readonly truth: string
}): Kinship => {
  const {parents, seated, truth} = input
  if (climbs(parents, truth, seated)) return 'ancestor'
  if (climbs(parents, seated, truth)) return 'descendant'
  const one = parents.get(seated)
  const other = parents.get(truth)
  return one !== undefined && one !== null && one === other ? 'sibling' : 'unrelated'
}

export type CorpusSeating = {readonly element: string; readonly standing: Standing['state']}

const COMMITTED: Standing['state'] = 'matched'

export type CorpusAnswer = 'correct' | 'wrong' | 'doubted' | 'abstained' | 'unlabelledPaired' | 'unlabelledAbstained'

export type CorpusSeat = {
  readonly design: string
  readonly type: string
  readonly name: string
  readonly truth: string | null
  readonly seated: string | null
  readonly standing: Standing['state'] | null
  readonly answer: CorpusAnswer
  readonly kinship: Kinship | null
  readonly seatedCarriesAnotherLabel: boolean
  readonly agreesWithTheBoxBetterThanTheLabel: boolean
}

const agreement = (
  one: {readonly x: number; readonly y: number; readonly w: number; readonly h: number},
  other: {readonly x: number; readonly y: number; readonly w: number; readonly h: number},
): number => {
  const w = Math.min(one.x + one.w, other.x + other.w) - Math.max(one.x, other.x)
  const h = Math.min(one.y + one.h, other.y + other.h) - Math.max(one.y, other.y)
  if (w <= 0 || h <= 0) return 0
  const shared = w * h
  return shared / (one.w * one.h + other.w * other.h - shared)
}

export type CorpusScore = {
  readonly rows: readonly CorpusSeat[]
  readonly nodes: number
  readonly withTruth: number
  readonly correct: number
  readonly wrong: number
  readonly doubted: number
  readonly doubtedAgreesWithTheLabel: number
  readonly abstained: number
  readonly pairedWithoutTruth: number
  readonly rate: number
  readonly kinship: Readonly<Record<Kinship, number>>
  readonly seatedCarriesAnotherLabel: number
  readonly seatedIsUntagged: number
  readonly agreesWithTheBoxBetterThanTheLabel: number
}

const readAnswer = (input: {readonly truth: string | null; readonly seat: CorpusSeating | null}): CorpusAnswer => {
  if (input.truth === null) return input.seat === null ? 'unlabelledAbstained' : 'unlabelledPaired'
  if (input.seat === null) return 'abstained'
  if (input.seat.standing !== COMMITTED) return 'doubted'
  return input.seat.element === input.truth ? 'correct' : 'wrong'
}

export const scoreCorpus = (input: {
  readonly nodes: readonly CorpusNode[]
  readonly rows: readonly CorpusRow[]
  readonly seats: ReadonlyMap<string, CorpusSeating>
}): CorpusScore => {
  const truth = readTruth(input.rows)
  const parents = readParents(input.rows)
  const labelled = new Set(truth.values())
  const boxes = new Map(input.rows.map((row) => [String(row.i), row.box] as const))
  const mistake = (node: CorpusNode, seated: string, stated: string) => {
    const ours = boxes.get(seated)
    const theirs = boxes.get(stated)
    return {
      kinship: readKinship({parents, seated, truth: stated}),
      seatedCarriesAnotherLabel: labelled.has(seated),
      agreesWithTheBoxBetterThanTheLabel:
        ours !== undefined && theirs !== undefined && agreement(node.box, ours) > agreement(node.box, theirs),
    }
  }
  const nothingMistaken = {
    kinship: null,
    seatedCarriesAnotherLabel: false,
    agreesWithTheBoxBetterThanTheLabel: false,
  }
  const scored = input.nodes.filter((node) => hasArea(node.box))
  const rows = scored.map((node): CorpusSeat => {
    const seat = input.seats.get(node.id) ?? null
    const stated = truth.get(node.id) ?? null
    const answer = readAnswer({truth: stated, seat})
    const read =
      answer === 'wrong' && seat !== null && stated !== null ? mistake(node, seat.element, stated) : nothingMistaken
    return {
      design: node.id,
      type: node.type,
      name: node.name,
      truth: stated,
      seated: seat === null ? null : seat.element,
      standing: seat === null ? null : seat.standing,
      answer,
      ...read,
    }
  })
  const count = (answer: CorpusAnswer): number => rows.filter((row) => row.answer === answer).length
  const withTruth = rows.filter((row) => row.truth !== null).length
  const correct = count('correct')
  const kinship = {ancestor: 0, descendant: 0, sibling: 0, unrelated: 0}
  for (const row of rows) if (row.kinship !== null) kinship[row.kinship] += 1
  return {
    rows,
    nodes: scored.length,
    withTruth,
    correct,
    wrong: count('wrong'),
    doubted: count('doubted'),
    doubtedAgreesWithTheLabel: rows.filter((row) => row.answer === 'doubted' && row.seated === row.truth).length,
    abstained: count('abstained'),
    pairedWithoutTruth: count('unlabelledPaired'),
    rate: withTruth === 0 ? 0 : correct / withTruth,
    kinship,
    seatedCarriesAnotherLabel: rows.filter((row) => row.seatedCarriesAnotherLabel).length,
    seatedIsUntagged: rows.filter((row) => row.answer === 'wrong' && !row.seatedCarriesAnotherLabel).length,
    agreesWithTheBoxBetterThanTheLabel: rows.filter((row) => row.agreesWithTheBoxBetterThanTheLabel).length,
  }
}
