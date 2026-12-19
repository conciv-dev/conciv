import * as Tool from '@conciv/protocol/schema/tool'
import {Context, Effect} from 'effect'
import {GET_DEADLINE, PAGE_WIDTHS} from '../pairing/tolerances.js'
import {CheckScorer} from '../services/check-scorer.js'
import {settleTarget, type SettleServices} from '../settle/settle.js'
import {readDesignRef} from './design-link.js'
import {readPageRef, type OpenTabs} from './page.js'
import {GetInputSchema, GetOutputSchema, RegionSchema, type GetOutput} from './schemas.js'
import {readScored, readPins, readUnpaired} from './standings.js'
import {toolFailure} from './tool-error.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'
import type {Targets} from './targets.js'

const DESCRIPTION =
  'Read a Figma region as hints: the design and the page are paired once, the pairing is stored, and a later call on an unchanged page reads it back instead of matching again. Pass the Figma URL as design, the page to pair it with, and a region to narrow it to one frame.'

export const designGetTool = (input: {
  readonly services: Context.Context<SettleServices | CheckScorer>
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
      const design = readDesignRef(args.design)
      const page = yield* readPageRef({page: args.page, tabId: context.browserTabId, tabs: input.tabs})
      const settled = yield* settleTarget({
        design,
        document: args.document,
        page,
        region: args.region,
        widths: PAGE_WIDTHS,
        deadline: GET_DEADLINE,
      })
      yield* input.targets.remember({route: page.route, design})
      const scorer = yield* CheckScorer
      const region = args.region ?? RegionSchema.parse({model: 'fom', key: design.node})
      const output: GetOutput = {
        design,
        regions: [{region, verdict: scorer.verdict(readScored({mapping: settled.value, complete: settled.complete}))}],
        hints: [],
        unpaired: [...readUnpaired(settled.value)],
        pins: readPins(settled.value),
        complete: settled.complete,
        pending: [...settled.pending],
      }
      return {output: GetOutputSchema.parse(output)}
    }).pipe(Effect.provideContext(input.services), Effect.catch(toolFailure)),
})
