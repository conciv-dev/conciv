import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect} from 'effect'
import type {DesignError} from '../errors/errors.js'
import {mappingOfKind, pairingMoved, type Moved} from '../model/mapping.js'
import {SOLVED_KIND} from '../model/edge.js'
import type {Measured} from '../model/nodes.js'
import {CHECK_DEADLINE} from '../pairing/tolerances.js'
import {readDesignTree, type DesignSource} from '../services/design-source.js'
import type {Measurer} from '../services/measurer.js'
import type {MappingStore} from '../services/mapping-store.js'
import type {CallerSession} from '../services/session.js'
import type {DesignRef, PageRef} from '../tools/schemas.js'
import type {Standing} from './overlay-rpc.js'

const NO_WIDTHS: readonly number[] = []

const NO_BOUNDARIES: readonly number[] = []

const LIVE = 'live'

const NOTHING_STORED =
  'the store holds no pairing of this route and this design, so there is nothing to draw and nothing to stand on'

const DESIGN_UNREAD =
  'the design door answered no design, so whether the design moved under this pairing could not be read; the boxes are drawn as history'

const PAGE_UNREAD =
  'the page answered no reading this call could read a dom from, so whether the page moved under this pairing could not be read'

const MOVED_REASONS: Readonly<Record<Moved, string>> = {
  keys: 'the pairing names page elements this page no longer has, so a box drawn on them would point at nothing',
  page: 'page elements at the keys this pairing names now render different content, so its boxes describe a page that is gone',
  design:
    'the design states different content at a node this pairing names, so its boxes rest on a partner the design no longer has',
  content: 'content this pairing was settled against is no longer rendered anywhere on this page',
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
}): Effect.Effect<Standing, DesignError> =>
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
    const measured = yield* input.measurer.read({
      session: input.session,
      page: input.page,
      widths: NO_WIDTHS,
      boundaries: NO_BOUNDARIES,
      region: null,
      deadline: CHECK_DEADLINE,
    })
    const live: Measured | undefined = measured.value.find((one) => one.taken === LIVE) ?? measured.value[0]
    if (live === undefined) return {stands: 'unchecked', revision, reason: PAGE_UNREAD} as const
    const moved = pairingMoved({mapping: stored, left: read.tree, right: live.dom, styles: live.cssom, seen})
    yield* Log.debug('the design overlay read whether the page still matches the pairing it draws', {
      route,
      revision,
      width: live.width,
      moved: moved ?? 'nothing',
    })
    return moved === null
      ? ({stands: 'unmoved', revision} as const)
      : ({stands: 'moved', revision, what: moved, reason: MOVED_REASONS[moved]} as const)
  })
