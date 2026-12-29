import {anchorsItsPair, type Edge} from '../model/edge.js'
import {readUnpaired, type Mapping} from '../model/mapping.js'
import {DOCUMENT_SOURCES, type Served} from '../model/tree.js'
import {MEASURED_BAND} from '../pairing/tolerances.js'

const CERTAIN = 1

const NOTHING = 0

const UNASSIGNED_COST = 0.5

export type Floors = {readonly confidence: number; readonly margin: number}

export type Quality = {
  readonly comparison: string
  readonly score: number
  readonly distance: number
  readonly nodes: number
  readonly seated: number
  readonly kept: number
  readonly localisation: number
  readonly missed: number
  readonly invented: number
  readonly fit: number | null
  readonly decided: number | null
}

const clamped = (value: number): number => Math.min(CERTAIN, Math.max(NOTHING, value))

const aboveFloor = (value: number, floor: number): number => clamped((value - floor) / (CERTAIN - floor))

const readFit = (edge: Edge, floors: Floors): number => aboveFloor(edge.confidence, floors.confidence)

const readDecided = (edge: Edge, floors: Floors): number => aboveFloor(edge.margin, floors.margin)

const seatedEdges = (mapping: Mapping): readonly Edge[] => {
  const byDesign = new Map<string, Edge>()
  for (const {standing} of mapping.standings) {
    if (standing.state !== 'matched' && standing.state !== 'tentative') continue
    const {edge} = standing
    if (anchorsItsPair(edge) || !byDesign.has(edge.left.key)) byDesign.set(edge.left.key, edge)
  }
  return [...byDesign.values()]
}

const summed = (values: readonly number[]): number => values.reduce((total, value) => total + value, NOTHING)

const readMean = (values: readonly number[]): number | null =>
  values.length === NOTHING ? null : summed(values) / values.length

export const readQuality = (mapping: Mapping, served: Served | null, floors: Floors = MEASURED_BAND): Quality => {
  const seated = seatedEdges(mapping)
  const refused = readUnpaired(mapping).length
  const evidence = seated.map((edge) => readFit(edge, floors))
  const kept = evidence.filter((one) => one > NOTHING)
  const nodes = seated.length + refused
  const localisation = summed(kept.map((one) => CERTAIN - one))
  const invented = seated.length - kept.length
  const missed = refused + invented
  const distance = localisation + UNASSIGNED_COST * (missed + invented)
  return {
    comparison: `The design source is ${served?.designSource ?? DOCUMENT_SOURCES.unknown}. Do not compare these counts or the score across design sources. Different sources can report different nodes and facts for the same frame, changing unpaired, departures, readings and unexplained too.`,
    score: nodes === NOTHING ? CERTAIN : clamped(CERTAIN - distance / nodes),
    distance,
    nodes,
    seated: seated.length,
    kept: kept.length,
    localisation,
    missed,
    invented,
    fit: readMean(seated.map((edge) => readFit(edge, floors))),
    decided: readMean(seated.map((edge) => readDecided(edge, floors))),
  }
}
