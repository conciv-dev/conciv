import {Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {ObservationFacts, StoredRun} from '../model/row.js'
import type {MappingStore} from '../services/mapping-store.js'
import type {DesignRef} from '../tools/schemas.js'
import type {Targets} from '../tools/targets.js'
import {overlayNodes} from './overlay-nodes-machine.js'
import {OVERLAY_ROW_CEILING, type OverlayRevision, type OverlayUnread, type Scene} from './overlay-rpc.js'

const REVISIONS_SHOWN = 40

const BANDS_SAMPLED = 400

const NEWEST_FIRST = [{field: 'at', dir: 'desc' as const}]

const NO_REVISIONS: readonly OverlayRevision[] = []

const NO_NODES: Scene['nodes'] = []

const NO_FINDINGS: Scene['findings'] = []

const sayNoDesign = (route: string): OverlayUnread => ({
  about: 'the design this route was paired against',
  reason: `the store names no design for ${route}, so nothing has been paired here yet; call design_get on this route first`,
})

const sayNoRun = (route: string): OverlayUnread => ({
  about: 'a pairing to draw',
  reason: `the store holds no run of ${route} and this design, so there is no revision to draw; call design_get on this route first`,
})

const sayBands = (input: {readonly width: number; readonly bands: readonly string[]}): OverlayUnread => ({
  about: 'the boxes of this revision at this viewport width',
  reason:
    input.bands.length === 0
      ? `this revision recorded no node sighting at all, so there is no box to draw at ${String(input.width)}px`
      : `this revision read the page at ${input.bands.join(', ')} and none of those runs of widths covers ${String(input.width)}px, so its boxes are not drawn here`,
})

const sayCeiling = (input: {readonly about: string; readonly total: number}): OverlayUnread => ({
  about: input.about,
  reason: `the revision holds ${String(input.total)} of them and this call carries at most ${String(OVERLAY_ROW_CEILING)}, so the rest are not drawn`,
})

const readRevision = (run: StoredRun): OverlayRevision => ({
  revision: run.revision,
  at: run.at,
  pairsMatched: run.pairsMatched,
  pairsTentative: run.pairsTentative,
  pairsLost: run.pairsLost,
  pairsOrphaned: run.pairsOrphaned,
  deltasReported: run.deltasReported,
  deltasViolated: run.deltasViolated,
  designFile: run.designFile,
  designNode: run.designNode,
})

const readBands = (rows: readonly ObservationFacts[]): readonly string[] => [
  ...new Set(rows.map((row) => `${String(row.widthFrom)}–${String(row.widthTo)}px`)),
]

const emptyScene = (input: {
  readonly route: string
  readonly design: DesignRef | null
  readonly unread: readonly OverlayUnread[]
  readonly revisions?: readonly OverlayRevision[]
  readonly newest?: string | null
}): Scene => ({
  route: input.route,
  design: input.design,
  revision: null,
  newest: input.newest ?? null,
  revisions: [...(input.revisions ?? NO_REVISIONS)],
  width: null,
  anchor: null,
  nodes: [...NO_NODES],
  findings: [...NO_FINDINGS],
  unread: [...input.unread],
})

export const readScene = (input: {
  readonly store: MappingStore
  readonly targets: Targets
  readonly route: string
  readonly design: DesignRef | null
  readonly revision: string | null
  readonly width: number
}): Effect.Effect<Scene, DesignError> =>
  Effect.gen(function* () {
    const {route, store, width} = input
    const recalled = yield* input.targets.recall(route)
    const design = input.design ?? recalled[0] ?? null
    if (design === null) return emptyScene({route, design: null, unread: [sayNoDesign(route)]})
    const target = {route, design}
    const runs = yield* store.runsWhere({...target, limit: REVISIONS_SHOWN, sort: NEWEST_FIRST})
    const revisions = runs.results.map(readRevision)
    const newest = revisions[0]?.revision ?? null
    const revision = input.revision ?? newest
    if (revision === null) return emptyScene({route, design, unread: [sayNoRun(route)], revisions, newest})
    const asked = {...target, revision}
    const sighted = yield* store.observationsWhere({...asked, width, limit: OVERLAY_ROW_CEILING})
    if (sighted.results.length === 0) {
      const sampled = yield* store.observationsWhere({...asked, limit: BANDS_SAMPLED})
      return {
        ...emptyScene({
          route,
          design,
          unread: [sayBands({width, bands: readBands(sampled.results)})],
          revisions,
          newest,
        }),
        revision,
      }
    }
    const paired = yield* store.edgesWhere({...asked, limit: OVERLAY_ROW_CEILING})
    const reported = yield* store.findingsWhere({...asked, limit: OVERLAY_ROW_CEILING})
    const built = overlayNodes({
      observations: sighted.results,
      edges: paired.results,
      findings: reported.results,
      designNode: design.node,
    })
    const [first] = sighted.results
    const unread: OverlayUnread[] = []
    if (sighted.total > sighted.results.length)
      unread.push(sayCeiling({about: 'the node sightings of this revision', total: sighted.total}))
    if (paired.total > paired.results.length)
      unread.push(sayCeiling({about: 'the edges of this revision', total: paired.total}))
    if (reported.total > reported.results.length)
      unread.push(sayCeiling({about: 'the findings of this revision', total: reported.total}))
    return {
      route,
      design,
      revision,
      newest,
      revisions,
      width: first === undefined ? null : {asked: width, from: first.widthFrom, to: first.widthTo},
      anchor: built.anchor,
      nodes: [...built.nodes],
      findings: [...reported.results],
      unread,
    }
  })
