import type {Edge} from '../model/edge.js'
import {mintFingerprint} from '../model/fingerprint.js'
import {edgeStanding, seenAt, standsAt, type StandingEntry} from '../model/mapping.js'
import type {ComNode, Props, SrcNode} from '../model/nodes.js'
import {readOpenedComponent, type KeyedFile, type KeyedOpening} from '../model/opening.js'
import type {Tree} from '../model/tree.js'
import type {PageStamp} from '../page/stamps.js'

type ComContext = {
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

const keyedOpenings = (files: readonly KeyedFile[]): Readonly<Record<string, KeyedOpening>> =>
  Object.fromEntries(
    files.flatMap((file) => Object.values(file.openings).map((opening) => [opening.key, opening] as const)),
  )

const listedOpening = (stamp: PageStamp): string => JSON.stringify([stamp.key, stamp.list])

export const placeInstances = (stamps: readonly PageStamp[]): Instanced => {
  const seen = new Map<string, number>()
  const duplicated: Duplicated[] = []
  const placed = stamps.map((stamp): PlacedStamp => {
    const listed = listedOpening(stamp)
    const count = seen.get(listed) ?? 0
    seen.set(listed, count + FIRST)
    if (count !== 0) duplicated.push({key: stamp.key, instance: stamp.node, site: stamp.site})
    return {stamp, instance: stamp.node}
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
    for (const child of byParent.get(stamp.node) ?? []) grow(child)
    const node: ComNode = {
      key: one.instance,
      fingerprint: mintFingerprint({site: stamp.site, tag: stamp.tag, text: authored[stamp.key]?.text ?? null}),
      project: input.context.project,
      session: input.context.session,
      page: input.context.page,
      route: input.context.route,
      site: stamp.site,
    }
    byKey[one.instance] = node
    return node
  }
  for (const top of byParent.get(null) ?? []) grow(top)
  const root: ComNode = {
    key: input.context.page,
    fingerprint: mintFingerprint({site: input.context.route, tag: DOCUMENT, text: null}),
    project: input.context.project,
    session: input.context.session,
    page: input.context.page,
    route: input.context.route,
    site: input.context.route,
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
    const children = childSites(instances.flatMap((one) => [...(byParent.get(one.stamp.node) ?? [])])).flatMap(
      (child) => {
        const grown = grow(child, under)
        return grown === null ? [] : [grown]
      },
    )
    const element = opening?.tag ?? first.stamp.tag
    const content = {
      site,
      component: readOpenedComponent(element),
      element,
      props: opening?.props ?? NO_PROPS,
      source: opening?.source ?? null,
    }
    const node: SrcNode = {key: site, fingerprint: mintFingerprint(content), ...content, children}
    byKey[site] = node
    return node
  }
  const tops = childSites(byParent.get(null) ?? []).flatMap((site) => {
    const grown = grow(site, new Set())
    return grown === null ? [] : [grown]
  })
  const rootContent = {site: input.route, component: null, element: DOCUMENT, props: NO_PROPS, source: null}
  const root: SrcNode = {key: input.route, fingerprint: mintFingerprint(rootContent), ...rootContent, children: tops}
  byKey[input.route] = root
  return {root, byKey}
}

const stamped = (input: {
  readonly kind: Edge['kind']
  readonly left: string
  readonly right: Edge['right']
  readonly relation: Edge['relation']
}): Edge => ({
  kind: input.kind,
  left: {model: 'com', key: input.left},
  right: input.right,
  relation: input.relation,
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
      right: {model: 'dom', key: one.stamp.node},
      relation: 'equivalent',
    }),
    stamped({
      kind: 'com-src',
      left: one.instance,
      right: {model: 'src', key: one.stamp.site},
      relation: 'related',
    }),
  ])

const FIRST_RUN = 1

export type Stampings = {
  readonly edges: readonly Edge[]
  readonly standings: readonly StandingEntry[]
  readonly dropped: readonly string[]
}

export const heldStampings = (input: {
  readonly stamps: readonly PageStamp[]
  readonly anchored: ReadonlySet<string>
}): Stampings => {
  const edges: Edge[] = []
  const standings: StandingEntry[] = []
  const dropped: string[] = []
  const stood = new Set<string>()
  for (const edge of stampEdges(input.stamps)) {
    const at = edgeStanding(edge)
    const where = standsAt(at)
    if (stood.has(where)) continue
    if (!input.anchored.has(seenAt(edge.left)) || !input.anchored.has(seenAt(edge.right))) {
      dropped.push(where)
      continue
    }
    stood.add(where)
    edges.push(edge)
    standings.push({at, standing: {state: 'matched', edge, runs: FIRST_RUN}})
  }
  return {edges, standings, dropped}
}
