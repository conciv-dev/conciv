import type {EdgeFacts, FindingFacts, ObservationFacts} from '../model/row.js'
import type {
  Anchor,
  Box,
  ComNodeView,
  CssomNodeView,
  DomNodeView,
  FomNodeView,
  OverlayNode,
  Positions,
  SrcNodeView,
  Stated,
} from './overlay-rpc.js'

export type NodesInput = {
  readonly observations: readonly ObservationFacts[]
  readonly edges: readonly EdgeFacts[]
  readonly findings: readonly FindingFacts[]
  readonly stated: ReadonlyMap<string, Stated> | null
  readonly positions: ReadonlyMap<string, Positions> | null
  readonly designNode: string
}

export type NodesOutput = {
  readonly nodes: readonly OverlayNode[]
  readonly anchor: Anchor | null
}

const NONE = 0

const ONCE = 1

const NO_DOM_CSSOM = 'no dom-cssom edge of this revision names this node, so no page element carries its box'

const NO_COM_DOM = 'no com-dom edge of this revision names this instance, so no page element carries its box'

const NO_FOM_DOM = 'no fom-dom row of this revision names this design node, not even as an orphan'

const NO_COM_SRC =
  'no com-src edge of this revision names this source node, so the page built no instance of it and nothing carries its box'

const NO_SRC_DOM =
  'the instance this source node was built into names no page element of this revision, so no element carries its box'

const readBox = (row: ObservationFacts): Box | null => {
  const {boxX, boxY, boxW, boxH} = row
  if (boxX === null || boxY === null || boxW === null || boxH === null) return null
  return {x: boxX, y: boxY, w: boxW, h: boxH}
}

const countBy = <Row>(rows: readonly Row[], key: (row: Row) => string | null): ReadonlyMap<string, number> => {
  const counted = new Map<string, number>()
  for (const row of rows) {
    const at = key(row)
    if (at !== null) counted.set(at, (counted.get(at) ?? NONE) + ONCE)
  }
  return counted
}

const firstBy = <Row>(rows: readonly Row[], key: (row: Row) => string | null): ReadonlyMap<string, Row> => {
  const held = new Map<string, Row>()
  for (const row of rows) {
    const at = key(row)
    if (at !== null && !held.has(at)) held.set(at, row)
  }
  return held
}

const ofKind = (edges: readonly EdgeFacts[], kind: EdgeFacts['kind']): readonly EdgeFacts[] =>
  edges.filter((edge) => edge.kind === kind)

const DESIGN_UNREAD: Stated = 'unread'

const pairedBy = (edge: EdgeFacts | undefined, absent: string) => ({
  pairedTo: edge?.rightKey ?? null,
  state: edge?.state ?? null,
  confidence: edge?.confidence ?? null,
  margin: edge?.margin ?? null,
  reason: edge === undefined ? absent : (edge.reason ?? null),
})

const designNode = (input: {
  readonly row: ObservationFacts
  readonly paired: EdgeFacts | undefined
  readonly source: EdgeFacts | undefined
  readonly component: EdgeFacts | undefined
  readonly stated: ReadonlyMap<string, Stated> | null
  readonly positions: ReadonlyMap<string, Positions> | null
  readonly findings: ReadonlyMap<string, number>
  readonly violated: ReadonlyMap<string, number>
}): FomNodeView => {
  const {paired, row} = input
  return {
    layer: 'fom',
    key: row.key,
    name: row.name,
    parentKey: row.parentKey,
    coverId: paired?.coverId ?? null,
    coverLevel: paired?.coverLevel ?? null,
    stated: readBox(row),
    states: input.stated === null ? DESIGN_UNREAD : (input.stated.get(row.key) ?? DESIGN_UNREAD),
    positions: input.positions?.get(row.key) ?? null,
    boxless: row.boxless,
    drawnAt: paired?.rightKey ?? null,
    ...pairedBy(paired, NO_FOM_DOM),
    text: row.text,
    unitKey: row.unitKey,
    sourceKey: input.source?.rightKey ?? null,
    componentKey: input.component?.rightKey ?? null,
    findings: input.findings.get(row.key) ?? NONE,
    violated: input.violated.get(row.key) ?? NONE,
  }
}

const pageNode = (input: {
  readonly row: ObservationFacts
  readonly findings: ReadonlyMap<string, number>
  readonly violated: ReadonlyMap<string, number>
}): DomNodeView => ({
  layer: 'dom',
  key: input.row.key,
  name: input.row.name,
  parentKey: input.row.parentKey,
  drawnAt: input.row.key,
  reason: null,
  text: input.row.text,
  unitKey: input.row.unitKey,
  findings: input.findings.get(input.row.key) ?? NONE,
  violated: input.violated.get(input.row.key) ?? NONE,
})

const paintedNode = (input: {
  readonly row: ObservationFacts
  readonly painted: EdgeFacts | undefined
}): CssomNodeView => ({
  layer: 'cssom',
  key: input.row.key,
  name: input.row.name,
  parentKey: input.row.parentKey,
  drawnAt: null,
  pairedTo: input.painted?.leftKey ?? null,
  state: input.painted?.state ?? null,
  confidence: input.painted?.confidence ?? null,
  margin: input.painted?.margin ?? null,
  reason: input.painted === undefined ? NO_DOM_CSSOM : (input.painted.reason ?? null),
  findings: NONE,
  violated: NONE,
})

const instanceNode = (input: {
  readonly row: ObservationFacts
  readonly rendered: EdgeFacts | undefined
  readonly authored: EdgeFacts | undefined
}): ComNodeView => ({
  layer: 'com',
  key: input.row.key,
  name: input.row.name,
  parentKey: input.row.parentKey,
  drawnAt: input.rendered?.rightKey ?? null,
  ...pairedBy(input.rendered, NO_COM_DOM),
  sourceKey: input.authored?.rightKey ?? null,
  findings: NONE,
  violated: NONE,
})

const sourceReason = (input: {
  readonly built: EdgeFacts | undefined
  readonly drawn: EdgeFacts | undefined
}): string | null => {
  if (input.built === undefined) return NO_COM_SRC
  if (input.drawn === undefined) return NO_SRC_DOM
  return input.drawn.reason ?? null
}

const sourceNode = (input: {
  readonly row: ObservationFacts
  readonly built: EdgeFacts | undefined
  readonly rendered: ReadonlyMap<string, EdgeFacts>
  readonly named: EdgeFacts | undefined
  readonly elements: ReadonlyMap<string, string | null>
  readonly instances: number
}): SrcNodeView => {
  const drawn = input.built === undefined ? undefined : input.rendered.get(input.built.leftKey)
  const element = input.built === undefined ? null : (input.elements.get(input.built.leftKey) ?? null)
  return {
    layer: 'src',
    key: input.row.key,
    name: input.row.name ?? element,
    parentKey: input.row.parentKey,
    drawnAt: drawn?.rightKey ?? null,
    reason: sourceReason({built: input.built, drawn}),
    element,
    instanceKey: input.built?.leftKey ?? null,
    instances: input.instances,
    namedBy: input.named?.leftKey ?? null,
    findings: NONE,
    violated: NONE,
  }
}

const readAnchor = (input: {
  readonly design: readonly ObservationFacts[]
  readonly paired: ReadonlyMap<string, EdgeFacts>
  readonly designNode: string
}): Anchor | null => {
  const named = input.design.find((row) => row.key === input.designNode)
  const rooted = input.design.find((row) => row.parentKey === null)
  for (const row of [named, rooted]) {
    if (row === undefined) continue
    const box = readBox(row)
    const domKey = input.paired.get(row.key)?.rightKey ?? null
    if (box !== null && domKey !== null) return {fomKey: row.key, fomBox: box, domKey}
  }
  return null
}

export const overlayNodes = (input: NodesInput): NodesOutput => {
  const byModel = (model: ObservationFacts['model']) => input.observations.filter((row) => row.model === model)
  const paired = firstBy(ofKind(input.edges, 'fom-dom'), (edge) => edge.leftKey)
  const named = firstBy(ofKind(input.edges, 'fom-src'), (edge) => edge.leftKey)
  const componented = firstBy(ofKind(input.edges, 'fom-com'), (edge) => edge.leftKey)
  const painted = firstBy(ofKind(input.edges, 'dom-cssom'), (edge) => edge.rightKey)
  const rendered = firstBy(ofKind(input.edges, 'com-dom'), (edge) => edge.leftKey)
  const authored = firstBy(ofKind(input.edges, 'com-src'), (edge) => edge.leftKey)
  const built = firstBy(ofKind(input.edges, 'com-src'), (edge) => edge.rightKey)
  const instanced = countBy(ofKind(input.edges, 'com-src'), (edge) => edge.rightKey)
  const elements = new Map(byModel('com').map((row) => [row.key, row.name] as const))
  const sourced = firstBy(ofKind(input.edges, 'fom-src'), (edge) => edge.rightKey)
  const atDesign = countBy(input.findings, (row) => row.designKey)
  const violatedAtDesign = countBy(
    input.findings.filter((row) => row.verdict === 'violated'),
    (row) => row.designKey,
  )
  const atPage = countBy(input.findings, (row) => row.pageKey)
  const violatedAtPage = countBy(
    input.findings.filter((row) => row.verdict === 'violated'),
    (row) => row.pageKey,
  )
  return {
    nodes: [
      ...byModel('fom').map((row) =>
        designNode({
          row,
          paired: paired.get(row.key),
          source: named.get(row.key),
          component: componented.get(row.key),
          stated: input.stated,
          positions: input.positions,
          findings: atDesign,
          violated: violatedAtDesign,
        }),
      ),
      ...byModel('dom').map((row) => pageNode({row, findings: atPage, violated: violatedAtPage})),
      ...byModel('cssom').map((row) => paintedNode({row, painted: painted.get(row.key)})),
      ...byModel('com').map((row) =>
        instanceNode({row, rendered: rendered.get(row.key), authored: authored.get(row.key)}),
      ),
      ...byModel('src').map((row) =>
        sourceNode({
          row,
          built: built.get(row.key),
          rendered,
          named: sourced.get(row.key),
          elements,
          instances: instanced.get(row.key) ?? NONE,
        }),
      ),
    ],
    anchor: readAnchor({design: byModel('fom'), paired, designNode: input.designNode}),
  }
}
