import {Effect} from 'effect'
import {SOLVED_KIND} from '../model/edge.js'
import type {Measured} from '../model/nodes.js'
import type {DesignError} from '../errors/errors.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import type {Measurer} from '../services/measurer.js'
import type {OverlayStanding} from './overlay-rpc.js'
import {intervalOfObservation} from '../store/seen.js'
import {CHECK_DEADLINE} from '../pairing/tolerances.js'
import type {CallerSession} from '../services/session.js'
import type {DesignRef, PageRef} from '../tools/schemas.js'
import type {MappingStore} from '../services/mapping-store.js'
import {mappingOfKind, type Moved, pairingMoved} from '../model/mapping.js'
import {type DesignSource, readDesignTree} from '../services/design-source.js'

const NO_WIDTHS: readonly number[] = []

const NO_BOUNDARIES: readonly number[] = []

const LIVE = 'live'

const ONE_RUN = 1

const NOTHING_STORED =
  'the store holds no pairing of this route and this design, so there is nothing to draw and nothing to stand on'

const DESIGN_UNREAD =
  'the design source answered no design, so whether the design moved under this pairing could not be read; the boxes are drawn as history'

const PAGE_UNREAD =
  'the page answered no reading this call could read a dom from, so whether the page moved under this pairing could not be read'

const readingAt = (input: {
  readonly readings: readonly Measured[]
  readonly width: number | null
}): Measured | undefined =>
  input.width === null
    ? (input.readings.find((one) => one.taken === LIVE) ?? input.readings[0])
    : input.readings.find((one) => Math.round(one.width) === input.width)

const sayWidthUnserved = (width: number): string =>
  `this page would not lay out at ${String(width)}px, the width this pairing was read at, so whether it moved could not be read there, and a page laid out at another width renders different content by design rather than by drift`

const MOVED_REASONS: Readonly<Record<Moved, string>> = {
  keys: 'the pairing names page elements this page no longer has, so a box drawn on them would point at nothing',
  page: 'page elements at the keys this pairing names now render different content, so its boxes describe a page that is gone',
  design:
    'the design states different content at a node this pairing names, so its boxes rest on a partner the design no longer has',
  content: 'content this pairing was settled against is no longer rendered anywhere on this page',
  unseen:
    'this pairing seats no node of the design anywhere on this page, so it has no box to draw, and the page now renders nodes the run that settled it never saw',
}

const sayItWasSuperseded = (input: {readonly asked: string; readonly held: string}): string =>
  `revision ${input.asked} is not the pairing the store holds, which is ${input.held}, so its boxes are drawn as history and no check of the page as it stands now speaks for them`

export const readStanding = (input: {
  readonly store: MappingStore
  readonly source: DesignSource
  readonly measurer: Measurer
  readonly session: CallerSession
  readonly route: string
  readonly design: DesignRef
  readonly revision: string
  readonly page: PageRef
}): Effect.Effect<OverlayStanding, DesignError> =>
  Effect.gen(function* () {
    const {design, revision, route} = input
    const target = {route, design}
    const related = yield* input.store.read(target)
    const stored = mappingOfKind(related, SOLVED_KIND)
    if (stored === null) return {stands: 'unpaired', reason: NOTHING_STORED} as const
    if (stored.revision !== revision)
      return {
        stands: 'superseded',
        revision,
        held: stored.revision,
        reason: sayItWasSuperseded({asked: revision, held: stored.revision}),
      } as const
    const seen = yield* input.store.seen(target)
    const read = yield* readDesignTree(input.source.read({ref: design}))
    if (read.tree === null) return {stands: 'unchecked', revision, reason: DESIGN_UNREAD} as const
    const runs = yield* input.store.runsWhere({...target, revision, limit: ONE_RUN})
    const paired = intervalOfObservation(runs.results[0]?.observation ?? '')
    const measured = yield* input.measurer.read({
      session: input.session,
      page: input.page,
      widths: paired === null ? NO_WIDTHS : [paired.width],
      boundaries: NO_BOUNDARIES,
      region: null,
      deadline: CHECK_DEADLINE,
    })
    const live = readingAt({readings: measured.value, width: paired?.width ?? null})
    if (live === undefined)
      return paired === null
        ? ({stands: 'unchecked', revision, reason: PAGE_UNREAD} as const)
        : ({stands: 'unchecked', revision, reason: sayWidthUnserved(paired.width)} as const)
    const at = Math.round(live.width)
    const moved = pairingMoved({mapping: stored, left: read.tree, right: live.dom, styles: live.cssom, seen})
    yield* Log.debug('the design overlay read whether the page still matches the pairing it draws', {
      route,
      revision,
      width: at,
      paired: paired?.width ?? 'unread',
      taken: live.taken,
      moved: moved ?? 'nothing',
    })
    return moved === null
      ? ({stands: 'unmoved', revision, at} as const)
      : ({stands: 'moved', revision, at, what: moved, reason: MOVED_REASONS[moved]} as const)
  })
