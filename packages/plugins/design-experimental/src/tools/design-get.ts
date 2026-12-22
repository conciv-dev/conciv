import * as Tool from '@conciv/protocol/schema/tool'
import {Context, Effect} from 'effect'
import {comparedAt, designAtIntervals, sayUnevaluable, unionOfIntervals} from '../check/at-intervals.js'
import type {Edge} from '../model/edge.js'
import {GET_DEADLINE, PAGE_WIDTHS} from '../pairing/tolerances.js'
import {readHints} from '../hints/hint-reader.js'
import type {Hint} from '../hints/hint.js'
import {fitUnit, readStatedSpacings} from '../resolve/unit-fit.js'
import {CheckScorer} from '../services/check-scorer.js'
import {MappingStore} from '../services/mapping-store.js'
import {Resolver} from '../services/resolver.js'
import {Vocabulary} from '../services/vocabulary.js'
import {settleTarget, type SettleServices} from '../pairing/settle.js'
import {readDesignRef} from './design-link.js'
import {readExpressible, sayUnexpressible, unionOfUnexpressible} from './expressible.js'
import {readPageRef, type OpenTabs} from './page.js'
import {GetInputSchema, GetOutputSchema, RegionSchema, type GetOutput, type IntervalFindings} from './schemas.js'
import {readPlaces} from './source-place.js'
import {readScored, readPins, readUnpaired} from './standings.js'
import {toolFailure} from './tool-error.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'
import type {Targets} from './targets.js'

const NO_EDGES: readonly Edge[] = []

const NO_HINTS: readonly Hint[] = []

const DESCRIPTION =
  'Read a Figma region as hints: the design and the page are paired once, the pairing is stored, and a later call on an unchanged page reads it back instead of matching again. Pass the Figma URL as design, the page to pair it with, and a region to narrow it to one frame. served says which door answered the design, whether it came from a fresh read or the one the store held, and how old that one is in milliseconds; pass reread to drop the design the store held and read it again, which is what to do when served reports an age the design may have moved on in. unread says what the door that answered could not read: how is bounded when the call was cut short by the deadline it states, refused when the door said no, and unreadable when it answered with nothing a reader could use, so a thin design is never mistaken for a design that states nothing.'

export const designGetTool = (input: {
  readonly services: Context.Context<SettleServices | CheckScorer | Resolver | Vocabulary>
  readonly tabs: OpenTabs
  readonly targets: Targets
}): Tool.Info<typeof GetInputSchema, typeof GetOutputSchema> => ({
  name: 'get',
  description: DESCRIPTION,
  options: DESIGN_TOOL_OPTIONS,
  input: GetInputSchema,
  output: GetOutputSchema,
  execute: (args, context) =>
    Effect.gen(function* () {
      const declared = yield* (yield* Vocabulary).boundaries()
      const design = readDesignRef(args.design)
      const page = yield* readPageRef({page: args.page, tabId: context.browserTabId, tabs: input.tabs})
      const settled = yield* settleTarget({
        session: context.sessionId,
        design,
        document: args.document,
        page,
        region: args.region,
        widths: PAGE_WIDTHS,
        boundaries: declared.viewport.map((boundary) => boundary.px),
        deadline: GET_DEADLINE,
        reread: args.reread === true,
      })
      yield* input.targets.remember({route: page.route, design})
      const store = yield* MappingStore
      const scorer = yield* CheckScorer
      const resolver = yield* Resolver
      const dialect = yield* (yield* Vocabulary).spoken()
      const region = args.region ?? RegionSchema.parse({model: 'fom', key: design.node})
      const unit = settled.design === null ? null : fitUnit(readStatedSpacings(settled.design))
      const tree = settled.design
      const intervals: readonly IntervalFindings[] = yield* Effect.sync(() =>
        tree === null
          ? []
          : designAtIntervals({design: tree, readings: settled.readings}).map((at) => {
              const read =
                at.design === null
                  ? NO_HINTS
                  : comparedAt({
                      hints: readHints({
                        design: at.design,
                        page: at.measured.dom,
                        cssom: at.measured.cssom,
                        mapping: settled.value,
                        dialect,
                        resolver,
                        unit,
                        region,
                      }),
                      unevaluable: at.unevaluable,
                    })
              const expressible = readExpressible(read)
              return {
                interval: at.interval,
                width: at.width,
                unevaluable: [...at.unevaluable],
                hints: [...expressible.hints],
                unexpressible: [...expressible.unexpressible],
              }
            }),
      ).pipe(Effect.withSpan('design.hints'))
      yield* sayUnevaluable(intervals)
      const unexpressible = unionOfUnexpressible(intervals)
      yield* sayUnexpressible(unexpressible)
      const hints = unionOfIntervals(intervals)
      const related = yield* store.read({route: page.route, design})
      const places = yield* readPlaces({
        hints,
        stamps: settled.stamps,
        route: page.route,
        correspondence: related?.edges ?? NO_EDGES,
        openings: store.openings,
      })
      const output: GetOutput = {
        design,
        regions: [
          {
            region,
            verdict: scorer.verdict(readScored({mapping: settled.value, complete: settled.complete, deltas: []})),
          },
        ],
        hints: [...hints],
        unexpressible: [...unexpressible],
        intervals: [...intervals],
        places: [...places],
        unpaired: [...readUnpaired(settled.value)],
        pins: readPins(settled.value),
        complete: settled.complete,
        pending: [...settled.pending],
        unserved: [...settled.unserved],
        unreached: [...settled.unreached],
        unread: settled.design?.unread ?? null,
        served: settled.design?.served ?? null,
      }
      return {output: GetOutputSchema.parse(output)}
    }).pipe(Effect.provideContext(input.services), Effect.catch(toolFailure), Effect.withSpan('design.get')),
})
