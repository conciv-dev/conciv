import {z} from 'zod'
import {MEASURED_BAND} from '../pairing/tolerances.js'
import {edgeStanding, type Mapping} from '../model/mapping.js'
import {anchorsItsPair, type Edge, SOLVED_KIND} from '../model/edge.js'
import {KEY_WITHIN, readListedOpening, toldApartByOrder} from '../page/stamps.js'

const OPENING_KIND: Edge['kind'] = 'com-src'

const AMBIGUOUS = null

const NOTHING_READ = 0

const WRITTEN_FROM = MEASURED_BAND.scored

export const FomRefusalSchema = z.enum([
  'crowded',
  'joined-under',
  'below-floor',
  'tentative',
  'no-source-place',
  'place-shared',
  'row-shared',
  'rows-by-order',
  'node-shared',
])

export type FomRefusal = z.infer<typeof FomRefusalSchema>

export type FomRefused = {
  readonly design: string
  readonly node: string
  readonly place: string | null
  readonly failed: FomRefusal
}

export type PlannedFom = {readonly opening: string; readonly list: string | null; readonly node: string}

export type FomPlan = {
  readonly planned: ReadonlyMap<string, PlannedFom>
  readonly refused: readonly FomRefused[]
}

type Held<V> = Map<string, V | typeof AMBIGUOUS>

const alone = <V>(held: Held<V>): ReadonlyMap<string, V> =>
  new Map([...held].flatMap(([at, named]) => (named === AMBIGUOUS ? [] : [[at, named] as const])))

const hold = (held: Held<PlannedFom>, at: string, named: PlannedFom): void => {
  const before = held.get(at)
  held.set(at, before === undefined || (before !== AMBIGUOUS && before.node === named.node) ? named : AMBIGUOUS)
}

const CROWDED: Edge['relation'] = 'related'

const refusedByBand = (edge: Edge, mapping: Mapping): FomRefusal | null =>
  edge.relation === CROWDED
    ? 'crowded'
    : !anchorsItsPair(edge)
      ? 'joined-under'
      : edge.confidence < WRITTEN_FROM
        ? 'below-floor'
        : mapping.at(edgeStanding(edge))?.state !== 'matched'
          ? 'tentative'
          : null

const standsWhereItIsWritten = (edge: Edge, mapping: Mapping): boolean => refusedByBand(edge, mapping) === null

type RenderedRow = {readonly opening: string; readonly list: string | null; readonly instance: string}

const readRow = (edge: Edge): readonly (readonly [string, RenderedRow])[] => {
  const opening = edge.right.key
  const row = readListedOpening({instance: edge.left.key, opening})
  if (row === null) return []
  const list = row === opening ? null : row.slice(opening.length + KEY_WITHIN.length)
  return [[row, {opening, list, instance: edge.left.key}]]
}

type PageRows = {readonly rows: ReadonlyMap<string, RenderedRow>; readonly shared: ReadonlySet<string>}

const renderedRows = (mapping: Mapping): PageRows => {
  const openings = mapping.edges.filter((edge) => edge.kind === OPENING_KIND)
  const unread = new Set(openings.flatMap((edge) => (readRow(edge).length === NOTHING_READ ? [edge.right.key] : [])))
  const read = openings.flatMap((edge) => readRow(edge))
  const held = new Map<string, RenderedRow | typeof AMBIGUOUS>()
  for (const [row, rendered] of read) held.set(row, held.has(row) ? AMBIGUOUS : rendered)
  return {
    rows: new Map(
      [...held].flatMap(([row, rendered]) =>
        rendered === AMBIGUOUS || unread.has(rendered.opening) ? [] : [[row, rendered] as const],
      ),
    ),
    shared: new Set(read.flatMap(([row, rendered]) => (held.get(row) === AMBIGUOUS ? [rendered.instance] : []))),
  }
}

const designByNode = (mapping: Mapping): ReadonlyMap<string, string> => {
  const held: Held<string> = new Map()
  for (const edge of mapping.edges)
    if (edge.kind === SOLVED_KIND && standsWhereItIsWritten(edge, mapping)) {
      const before = held.get(edge.right.key)
      held.set(edge.right.key, before === undefined || before === edge.left.key ? edge.left.key : AMBIGUOUS)
    }
  return alone(held)
}

const placesToldApartByOrder = (mapping: Mapping): ReadonlySet<string> =>
  new Set(
    mapping.edges.flatMap((edge) =>
      edge.kind === OPENING_KIND && toldApartByOrder(edge.left.key) ? [edge.right.key] : [],
    ),
  )

const placeOfNode = (mapping: Mapping): ReadonlyMap<string, string> => {
  const held = new Map<string, string>()
  for (const edge of mapping.edges) if (edge.kind === OPENING_KIND) held.set(edge.left.key, edge.right.key)
  return held
}

const foldInto = (held: Held<PlannedFom>, mapping: Mapping): void => {
  const design = designByNode(mapping)
  for (const [row, rendered] of renderedRows(mapping).rows) {
    const named = design.get(rendered.instance)
    if (named !== undefined) hold(held, row, {opening: rendered.opening, list: rendered.list, node: named})
  }
}

const placedAlone = (rows: ReadonlyMap<string, RenderedRow>): ReadonlyMap<string, string> =>
  new Map([...rows].map(([row, rendered]) => [rendered.instance, row] as const))

const refusedAtPlace = (input: {
  readonly place: string | null
  readonly node: string
  readonly row: string | undefined
  readonly design: string
  readonly ordered: ReadonlySet<string>
  readonly shared: ReadonlySet<string>
  readonly planned: ReadonlyMap<string, PlannedFom>
}): FomRefusal | null => {
  if (input.place === null) return 'no-source-place'
  if (input.row !== undefined) return input.planned.get(input.row)?.node === input.design ? null : 'node-shared'
  if (input.ordered.has(input.place)) return 'rows-by-order'
  return input.shared.has(input.node) ? 'row-shared' : 'place-shared'
}

const readRefusals = (mapping: Mapping, planned: ReadonlyMap<string, PlannedFom>): readonly FomRefused[] => {
  const places = placeOfNode(mapping)
  const {rows, shared} = renderedRows(mapping)
  const placed = placedAlone(rows)
  const ordered = placesToldApartByOrder(mapping)
  return mapping.edges.flatMap((edge): readonly FomRefused[] => {
    if (edge.kind !== SOLVED_KIND) return []
    const node = edge.right.key
    const place = places.get(node) ?? null
    const failed = standsWhereItIsWritten(edge, mapping)
      ? refusedAtPlace({place, node, row: placed.get(node), design: edge.left.key, ordered, shared, planned})
      : refusedByBand(edge, mapping)
    return failed === null ? [] : [{design: edge.left.key, node, place, failed}]
  })
}

export const planFoms = (mappings: readonly (Mapping | null)[]): FomPlan => {
  const held: Held<PlannedFom> = new Map()
  for (const mapping of mappings) if (mapping !== null) foldInto(held, mapping)
  const planned = alone(held)
  return {planned, refused: mappings.flatMap((mapping) => (mapping === null ? [] : readRefusals(mapping, planned)))}
}

export const planAgainst = (input: {
  readonly mapping: Mapping | null
  readonly planned: ReadonlyMap<string, PlannedFom>
}): FomPlan => {
  const edges = input.mapping?.edges ?? []
  const stated = new Set(edges.flatMap((edge) => (edge.kind === SOLVED_KIND ? [edge.left.key] : [])))
  return {
    planned: new Map([...input.planned].filter(([, one]) => stated.has(one.node))),
    refused: input.mapping === null ? [] : readRefusals(input.mapping, input.planned),
  }
}

export type PlannedOpening = {readonly alone: string | null; readonly rows: ReadonlyMap<string, string>}

export const fomsByOpening = (mappings: readonly (Mapping | null)[]): ReadonlyMap<string, PlannedOpening> => {
  const held = new Map<string, {alone: string | null; rows: Map<string, string>}>()
  for (const one of planFoms(mappings).planned.values()) {
    const at = held.get(one.opening) ?? {alone: null, rows: new Map<string, string>()}
    if (one.list === null) held.set(one.opening, {alone: one.node, rows: at.rows})
    else {
      at.rows.set(one.list, one.node)
      held.set(one.opening, at)
    }
  }
  return held
}
