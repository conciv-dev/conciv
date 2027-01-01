import {MEASURED_BAND} from '../pairing/tolerances.js'
import {anchorsItsPair, type Edge} from '../model/edge.js'
import {type Mapping, readUnpaired} from '../model/mapping.js'
import {DOCUMENT_SOURCES, type Served} from '../model/tree.js'

const CERTAIN = 1

const NOTHING = 0

const UNASSIGNED_COST = 0.5

const MEASURED =
  'This is coverage and confidence — how much of the design was seated and how far each seat stood above the floors it is refused below — and it does not say whether a seat is on the element the design states. Every term of it, score, fit and decided alike, is read off the same ballots that chose those seats, so a seat on the wrong element scores as a seat on the right one does; decided in particular reads 1 on a seat whose only rivals were the ancestors and descendants of the seated element, because the runner-up it compares against is the best rival outside that chain and there was none, which is the shape a wrong seat most often takes. To judge whether a seat is right read outscored, tentative, the departures and the readings, each of which names the element it describes; read these counts to judge how much of the design is seated at all. It is no more a measure of how far the page is from the design than of whether a seat is right: measured over three sections of one design built two ways, it ordered the two builds as pixels.compared.differing did on two and ordered them the other way round on one, and pixels.compared.differing is the figure to rank two builds of one region by.'

export type Floors = {readonly confidence: number; readonly margin: number}

export type Quality = {
  readonly comparison: string
  readonly measures: string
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
    measures: MEASURED,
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
