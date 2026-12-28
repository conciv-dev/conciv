import {anchorsItsPair, SOLVED_KIND, type Edge} from '../model/edge.js'
import {edgeStanding, type Mapping} from '../model/mapping.js'
import {MEASURED_BAND} from '../pairing/tolerances.js'

const SITE_KIND: Edge['kind'] = 'com-src'

const AMBIGUOUS = null

const WRITTEN_FROM = MEASURED_BAND.scored

type Held = Map<string, string | typeof AMBIGUOUS>

const alone = (held: Held): ReadonlyMap<string, string> =>
  new Map([...held].flatMap(([at, named]) => (named === AMBIGUOUS ? [] : [[at, named] as const])))

const hold = (held: Held, at: string, named: string): void => {
  const before = held.get(at)
  held.set(at, before === undefined || before === named ? named : AMBIGUOUS)
}

const standsWhereItIsWritten = (edge: Edge, mapping: Mapping): boolean =>
  edge.relation === 'equivalent' &&
  anchorsItsPair(edge) &&
  edge.confidence >= WRITTEN_FROM &&
  mapping.at(edgeStanding(edge))?.state === 'matched'

const renderedBySite = (mapping: Mapping): ReadonlyMap<string, string> => {
  const held: Held = new Map()
  for (const edge of mapping.edges) if (edge.kind === SITE_KIND) hold(held, edge.right.key, edge.left.key)
  return alone(held)
}

const designByNode = (mapping: Mapping): ReadonlyMap<string, string> => {
  const held: Held = new Map()
  for (const edge of mapping.edges)
    if (edge.kind === SOLVED_KIND && standsWhereItIsWritten(edge, mapping)) hold(held, edge.right.key, edge.left.key)
  return alone(held)
}

const foldInto = (held: Held, mapping: Mapping): void => {
  const design = designByNode(mapping)
  for (const [site, node] of renderedBySite(mapping)) {
    const named = design.get(node)
    if (named !== undefined) hold(held, site, named)
  }
}

export const fomsBySite = (mappings: readonly (Mapping | null)[]): ReadonlyMap<string, string> => {
  const held: Held = new Map()
  for (const mapping of mappings) if (mapping !== null) foldInto(held, mapping)
  return alone(held)
}
