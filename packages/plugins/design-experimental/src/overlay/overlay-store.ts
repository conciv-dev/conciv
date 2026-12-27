import {Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import type {StoredRun} from '../model/row.js'
import {readDesignTree, type DesignSource} from '../services/design-source.js'
import type {MappingStore} from '../services/mapping-store.js'
import type {WidthInterval} from '../page/intervals.js'
import type {DesignRef} from '../tools/schemas.js'
import type {Targets} from '../tools/targets.js'
import {overlayNodes} from './overlay-nodes-machine.js'
import {readPositionsByKey, readStatedByKey} from './overlay-stated.js'
import {chooseBand, chooseFrame} from './overlay-width-machine.js'
import {
  OVERLAY_ROW_CEILING,
  type OverlayRevision,
  type OverlayUnread,
  type Positions,
  type Scene,
  type Stated,
} from './overlay-rpc.js'

const REVISIONS_SHOWN = 40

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

const sayNoSighting = (width: number): OverlayUnread => ({
  about: 'the boxes of this revision at this viewport width',
  reason: `this revision holds no node sighting at all, so there is nothing it names to draw at ${String(width)}px`,
})

const sayAnotherBand = (input: {readonly width: number; readonly band: WidthInterval}): OverlayUnread => ({
  about: 'the width this revision read the page at',
  reason: `this revision read the page over ${String(input.band.from)}–${String(input.band.to)}px and none of its runs of widths covers ${String(input.width)}px, so the page layers here are measured on the page as it stands and the design is projected onto them, while every name, text, pair and finding beside them was read at that width and not at this one`,
})

const sayUngovernedWidth = (input: {readonly width: number; readonly frame: number}): OverlayUnread => ({
  about: 'the design frame that governs this viewport width',
  reason: `no frame this route is paired against is drawn at or below ${String(input.width)}px, so the narrowest one it states, at ${String(input.frame)}px, is the frame drawn here`,
})

const sayDesignUnread = (designSources: readonly string[]): OverlayUnread => ({
  about: 'what each design node states of its own',
  reason: `${designSources.join('; ')}, so no design node could be read as painting or positioning anything, and every one of them is drawn rather than collapsed`,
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

const readStated = (input: {
  readonly source: DesignSource
  readonly design: DesignRef
}): Effect.Effect<{
  readonly stated: ReadonlyMap<string, Stated> | null
  readonly positions: ReadonlyMap<string, Positions> | null
  readonly designSources: readonly string[]
}> =>
  Effect.map(readDesignTree(input.source.read({ref: input.design})), (read) => ({
    stated: read.tree === null ? null : readStatedByKey(read.tree),
    positions: read.tree === null ? null : readPositionsByKey(read.tree),
    designSources: read.unreached.map(
      (one) => `${one.designSource} answered nothing this call could read a design from: ${one.reason}`,
    ),
  }))

export const readScene = (input: {
  readonly store: MappingStore
  readonly source: DesignSource
  readonly targets: Targets
  readonly route: string
  readonly design: DesignRef | null
  readonly revision: string | null
  readonly width: number
}): Effect.Effect<Scene, DesignError> =>
  Effect.gen(function* () {
    const {route, store, width} = input
    const frames = yield* store.readFrames(route)
    const framed = chooseFrame({frames, width})
    const recalled = yield* input.targets.recall(route)
    const design = input.design ?? framed.design ?? recalled[0] ?? null
    if (design === null) return emptyScene({route, design: null, unread: [sayNoDesign(route)]})
    const target = {route, design}
    const runs = yield* store.runsWhere({...target, limit: REVISIONS_SHOWN, sort: NEWEST_FIRST})
    const revisions = runs.results.map(readRevision)
    const newest = revisions[0]?.revision ?? null
    const revision = input.revision ?? newest
    if (revision === null) return emptyScene({route, design, unread: [sayNoRun(route)], revisions, newest})
    const asked = {...target, revision}
    const banded = chooseBand({bands: yield* store.readBands(asked), width})
    if (banded === null)
      return {
        ...emptyScene({route, design, unread: [sayNoSighting(width)], revisions, newest}),
        revision,
      }
    const sighted = yield* store.observationsWhere({...asked, width: banded.at, limit: OVERLAY_ROW_CEILING})
    if (sighted.results.length === 0)
      return {
        ...emptyScene({route, design, unread: [sayNoSighting(width)], revisions, newest}),
        revision,
      }
    const paired = yield* store.edgesWhere({...asked, limit: OVERLAY_ROW_CEILING})
    const reported = yield* store.findingsWhere({...asked, limit: OVERLAY_ROW_CEILING})
    const read = yield* readStated({source: input.source, design})
    const built = overlayNodes({
      observations: sighted.results,
      edges: paired.results,
      findings: reported.results,
      stated: read.stated,
      positions: read.positions,
      designNode: design.node,
    })
    const [first] = sighted.results
    const unread: OverlayUnread[] = []
    if (read.stated === null) unread.push(sayDesignUnread(read.designSources))
    if (!banded.covers) unread.push(sayAnotherBand({width, band: banded.band}))
    if (!framed.governs && framed.width !== null && input.design === null)
      unread.push(sayUngovernedWidth({width, frame: framed.width}))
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
