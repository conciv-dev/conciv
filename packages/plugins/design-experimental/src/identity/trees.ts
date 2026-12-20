import type {Edge} from '../model/edge.js'
import type {ComNode, Props, SrcNode} from '../model/nodes.js'
import type {KeyedFile, KeyedOpening} from '../model/opening.js'
import {readFingerprint, type Tree} from '../model/tree.js'
import type {PageStamp} from '../page/stamps.js'
import {digest} from './stamp-machine.js'

export type ComContext = {
  readonly project: string
  readonly session: string
  readonly page: string
  readonly route: string
}

export type PlacedStamp = {readonly stamp: PageStamp; readonly instance: string}

export type Duplicated = {readonly key: string; readonly instance: string; readonly site: string}

export type Instanced = {readonly placed: readonly PlacedStamp[]; readonly duplicated: readonly Duplicated[]}

const DOCUMENT = 'document'

const FIRST = 1

const NO_PROPS: Props = []

export const keyedOpenings = (files: readonly KeyedFile[]): Readonly<Record<string, KeyedOpening>> =>
  Object.fromEntries(
    files.flatMap((file) => Object.values(file.openings).map((opening) => [opening.key, opening] as const)),
  )

export const placeInstances = (stamps: readonly PageStamp[]): Instanced => {
  const seen = new Map<string, number>()
  const duplicated: Duplicated[] = []
  const placed = stamps.map((stamp): PlacedStamp => {
    const count = seen.get(stamp.key) ?? 0
    seen.set(stamp.key, count + FIRST)
    const instance = count === 0 ? stamp.key : `${stamp.key}#${String(count)}`
    if (count !== 0) duplicated.push({key: stamp.key, instance, site: stamp.site})
    return {stamp, instance}
  })
  return {placed, duplicated}
}

const childrenByParent = (placed: readonly PlacedStamp[]): ReadonlyMap<string | null, readonly PlacedStamp[]> => {
  const grouped = new Map<string | null, PlacedStamp[]>()
  for (const one of placed) {
    const held = grouped.get(one.stamp.parent)
    if (held === undefined) grouped.set(one.stamp.parent, [one])
    else held.push(one)
  }
  return grouped
}

export const readComTree = (input: {
  readonly stamps: readonly PageStamp[]
  readonly openings: readonly KeyedFile[]
  readonly context: ComContext
}): Tree<ComNode> => {
  const {placed} = placeInstances(input.stamps)
  const authored = keyedOpenings(input.openings)
  const byParent = childrenByParent(placed)
  const byKey: Record<string, ComNode> = {}
  const grow = (one: PlacedStamp): ComNode => {
    const {stamp} = one
    const fingerprint = digest([stamp.site, stamp.tag, authored[stamp.key]?.text ?? stamp.tag])
    const children = (byParent.get(stamp.hash) ?? []).map(grow)
    const node: ComNode = {
      hash: digest([fingerprint, ...children.map((child) => child.hash)]),
      project: input.context.project,
      session: input.context.session,
      page: input.context.page,
      route: input.context.route,
      site: stamp.site,
      instance: one.instance,
      fingerprint: readFingerprint(fingerprint),
    }
    byKey[one.instance] = node
    return node
  }
  const tops = (byParent.get(null) ?? []).map(grow)
  const fingerprint = digest([input.context.route, ...tops.map((top) => top.fingerprint)])
  const root: ComNode = {
    hash: digest([fingerprint, ...tops.map((top) => top.hash)]),
    project: input.context.project,
    session: input.context.session,
    page: input.context.page,
    route: input.context.route,
    site: input.context.route,
    instance: input.context.page,
    fingerprint: readFingerprint(fingerprint),
  }
  byKey[input.context.page] = root
  return {root, byKey}
}

const childSites = (placed: readonly PlacedStamp[]): readonly string[] => [
  ...new Set(placed.map((one) => one.stamp.site)),
]

export const readSrcTree = (input: {
  readonly stamps: readonly PageStamp[]
  readonly openings: readonly KeyedFile[]
  readonly route: string
}): Tree<SrcNode> => {
  const {placed} = placeInstances(input.stamps)
  const authored = keyedOpenings(input.openings)
  const byParent = childrenByParent(placed)
  const bySite = new Map<string, readonly PlacedStamp[]>()
  for (const one of placed) bySite.set(one.stamp.site, [...(bySite.get(one.stamp.site) ?? []), one])
  const byKey: Record<string, SrcNode> = {}
  const grow = (site: string, above: ReadonlySet<string>): SrcNode | null => {
    if (above.has(site)) return null
    const instances = bySite.get(site) ?? []
    const [first] = instances
    if (first === undefined) return null
    const opening = authored[first.stamp.key]
    const under = new Set([...above, site])
    const children = childSites(instances.flatMap((one) => [...(byParent.get(one.stamp.hash) ?? [])])).flatMap(
      (child) => {
        const grown = grow(child, under)
        return grown === null ? [] : [grown]
      },
    )
    const node: SrcNode = {
      hash: digest([site, opening?.tag ?? first.stamp.tag, ...children.map((child) => child.hash)]),
      site,
      component: opening?.tag ?? first.stamp.tag,
      props: opening?.props ?? NO_PROPS,
      children,
    }
    byKey[site] = node
    return node
  }
  const tops = childSites(byParent.get(null) ?? []).flatMap((site) => {
    const grown = grow(site, new Set())
    return grown === null ? [] : [grown]
  })
  const root: SrcNode = {
    hash: digest([input.route, DOCUMENT, ...tops.map((top) => top.hash)]),
    site: input.route,
    component: DOCUMENT,
    props: NO_PROPS,
    children: tops,
  }
  byKey[input.route] = root
  return {root, byKey}
}

const stamped = (input: {
  readonly kind: Edge['kind']
  readonly left: string
  readonly right: Edge['right']
  readonly cardinality: Edge['cardinality']
}): Edge => ({
  kind: input.kind,
  left: {model: 'com', key: input.left},
  right: input.right,
  cardinality: input.cardinality,
  reason: {by: 'stamp'},
  confidence: 1,
  margin: 1,
  pinned: false,
  moved: null,
})

export const stampEdges = (stamps: readonly PageStamp[]): readonly Edge[] =>
  placeInstances(stamps).placed.flatMap((one) => [
    stamped({
      kind: 'com-dom',
      left: one.instance,
      right: {model: 'dom', key: one.stamp.hash},
      cardinality: 'one',
    }),
    stamped({
      kind: 'com-src',
      left: one.instance,
      right: {model: 'src', key: one.stamp.site},
      cardinality: 'many-to-one',
    }),
  ])
