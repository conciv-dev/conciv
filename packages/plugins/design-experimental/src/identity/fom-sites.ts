import {anchorsItsPair, SOLVED_KIND, type Edge} from '../model/edge.js'
import {edgeStanding, type Mapping} from '../model/mapping.js'
import {MEASURED_BAND} from '../pairing/tolerances.js'

const SITE_KIND: Edge['kind'] = 'com-src'

const AMBIGUOUS = null

const WRITTEN_FROM = MEASURED_BAND.scored

const standsWhereItIsWritten = (edge: Edge, mapping: Mapping): boolean =>
  edge.relation === 'equivalent' &&
  anchorsItsPair(edge) &&
  edge.confidence >= WRITTEN_FROM &&
  mapping.at(edgeStanding(edge))?.state === 'matched'

const sitesByNode = (mapping: Mapping): ReadonlyMap<string, string> =>
  new Map(mapping.edges.flatMap((edge) => (edge.kind === SITE_KIND ? [[edge.left.key, edge.right.key] as const] : [])))

const foldInto = (held: Map<string, string | typeof AMBIGUOUS>, mapping: Mapping): void => {
  const sites = sitesByNode(mapping)
  for (const edge of mapping.edges) {
    if (edge.kind !== SOLVED_KIND || !standsWhereItIsWritten(edge, mapping)) continue
    const site = sites.get(edge.right.key)
    if (site === undefined) continue
    const before = held.get(site)
    held.set(site, before === undefined || before === edge.left.key ? edge.left.key : AMBIGUOUS)
  }
}

export const fomsBySite = (mappings: readonly (Mapping | null)[]): ReadonlyMap<string, string> => {
  const held = new Map<string, string | typeof AMBIGUOUS>()
  for (const mapping of mappings) if (mapping !== null) foldInto(held, mapping)
  return new Map([...held].flatMap(([site, node]) => (node === AMBIGUOUS ? [] : [[site, node] as const])))
}
