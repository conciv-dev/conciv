import {z} from 'zod'
import {MEASURED_BAND} from '../pairing/tolerances.js'
import {edgeStanding, type Mapping} from '../model/mapping.js'
import {anchorsItsPair, type Edge, SOLVED_KIND} from '../model/edge.js'

const OPENING_KIND: Edge['kind'] = 'com-src'

const AMBIGUOUS = null

const WRITTEN_FROM = MEASURED_BAND.scored

export const FomRefusalSchema = z.enum([
  'not-equivalent',
  'below-floor',
  'tentative',
  'no-source-place',
  'place-shared',
  'node-shared',
])

export type FomRefusal = z.infer<typeof FomRefusalSchema>

export type FomRefused = {
  readonly design: string
  readonly node: string
  readonly place: string | null
  readonly failed: FomRefusal
}

export type FomPlan = {
  readonly planned: ReadonlyMap<string, string>
  readonly refused: readonly FomRefused[]
}

type Held = Map<string, string | typeof AMBIGUOUS>

const alone = (held: Held): ReadonlyMap<string, string> =>
  new Map([...held].flatMap(([at, named]) => (named === AMBIGUOUS ? [] : [[at, named] as const])))

const hold = (held: Held, at: string, named: string): void => {
  const before = held.get(at)
  held.set(at, before === undefined || before === named ? named : AMBIGUOUS)
}

const refusedByBand = (edge: Edge, mapping: Mapping): FomRefusal | null =>
  edge.relation !== 'equivalent' || !anchorsItsPair(edge)
    ? 'not-equivalent'
    : edge.confidence < WRITTEN_FROM
      ? 'below-floor'
      : mapping.at(edgeStanding(edge))?.state !== 'matched'
        ? 'tentative'
        : null

const standsWhereItIsWritten = (edge: Edge, mapping: Mapping): boolean => refusedByBand(edge, mapping) === null

const renderedByOpening = (mapping: Mapping): ReadonlyMap<string, string> => {
  const held: Held = new Map()
  for (const edge of mapping.edges) if (edge.kind === OPENING_KIND) hold(held, edge.right.key, edge.left.key)
  return alone(held)
}

const designByNode = (mapping: Mapping): ReadonlyMap<string, string> => {
  const held: Held = new Map()
  for (const edge of mapping.edges)
    if (edge.kind === SOLVED_KIND && standsWhereItIsWritten(edge, mapping)) hold(held, edge.right.key, edge.left.key)
  return alone(held)
}

const placeOfNode = (mapping: Mapping): ReadonlyMap<string, string> => {
  const held = new Map<string, string>()
  for (const edge of mapping.edges) if (edge.kind === OPENING_KIND) held.set(edge.left.key, edge.right.key)
  return held
}

const foldInto = (held: Held, mapping: Mapping): void => {
  const design = designByNode(mapping)
  for (const [opening, node] of renderedByOpening(mapping)) {
    const named = design.get(node)
    if (named !== undefined) hold(held, opening, named)
  }
}

const placedAlone = (mapping: Mapping): ReadonlyMap<string, string> =>
  new Map([...renderedByOpening(mapping)].map(([opening, node]) => [node, opening] as const))

const readRefusals = (mapping: Mapping, planned: ReadonlyMap<string, string>): readonly FomRefused[] => {
  const places = placeOfNode(mapping)
  const placed = placedAlone(mapping)
  return mapping.edges.flatMap((edge): readonly FomRefused[] => {
    if (edge.kind !== SOLVED_KIND) return []
    const node = edge.right.key
    const place = places.get(node) ?? null
    const opening = placed.get(node)
    const failed = !standsWhereItIsWritten(edge, mapping)
      ? refusedByBand(edge, mapping)
      : place === null
        ? 'no-source-place'
        : opening === undefined
          ? 'place-shared'
          : planned.get(opening) === edge.left.key
            ? null
            : 'node-shared'
    return failed === null ? [] : [{design: edge.left.key, node, place, failed}]
  })
}

export const planFoms = (mappings: readonly (Mapping | null)[]): FomPlan => {
  const held: Held = new Map()
  for (const mapping of mappings) if (mapping !== null) foldInto(held, mapping)
  const planned = alone(held)
  return {planned, refused: mappings.flatMap((mapping) => (mapping === null ? [] : readRefusals(mapping, planned)))}
}

export const planAgainst = (input: {
  readonly mapping: Mapping | null
  readonly planned: ReadonlyMap<string, string>
}): FomPlan => {
  const edges = input.mapping?.edges ?? []
  const stated = new Set(edges.flatMap((edge) => (edge.kind === SOLVED_KIND ? [edge.left.key] : [])))
  return {
    planned: new Map([...input.planned].filter(([, node]) => stated.has(node))),
    refused: input.mapping === null ? [] : readRefusals(input.mapping, input.planned),
  }
}

export const fomsByOpening = (mappings: readonly (Mapping | null)[]): ReadonlyMap<string, string> =>
  planFoms(mappings).planned
