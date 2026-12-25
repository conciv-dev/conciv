import {Effect, Schema} from 'effect'
import {z} from 'zod'
import {TabIdInput} from '@conciv/protocol/schema/browser-tab'
import type * as Tool from '@conciv/protocol/schema/tool'
import type {CheckerShape, CheckOutcome} from '../check/checker.js'
import {RoundMachine} from '../check/round-machine.js'
import {CheckReply as CheckOutput} from '../model/check.js'
import type {Options} from '../options.js'
import {toToolError} from './tool-error.js'
import {DESIGN_TOOL_OPTIONS} from './tool-options.js'

const FRAMES_DESCRIPTION = 'the frame keys design_get returned (frame); omit them for every frame this session read'

const NODES_DESCRIPTION = 'only the rows of these design node ids'

const CheckInput = Schema.Struct({
  frames: Schema.optional(Schema.Array(Schema.String)).annotate({description: FRAMES_DESCRIPTION}),
  nodes: Schema.optional(Schema.Array(Schema.String)).annotate({description: NODES_DESCRIPTION}),
})

const CheckCallInput = z.object({
  tabId: TabIdInput,
  frames: z.array(z.string()).optional().describe(FRAMES_DESCRIPTION),
  nodes: z.array(z.string()).optional().describe(NODES_DESCRIPTION),
})

function reply(outcome: CheckOutcome, options: Options, nodes: readonly string[] | undefined) {
  return RoundMachine.shapeReply({
    frames: outcome.frames.map((frame) =>
      frame.type === 'unsettled' || frame.type === 'none'
        ? frame
        : {...frame, type: 'round' as const, unchanged: frame.type === 'unchanged'},
    ),
    routed: outcome.routed,
    showProgress: options.show.includes('progress'),
    nodes,
  })
}

export function designCheckTools(input: {readonly checker: CheckerShape; readonly options: Options}) {
  const {checker, options} = input
  const check: Tool.Info<typeof CheckCallInput, typeof CheckOutput> = {
    name: 'check',
    options: DESIGN_TOOL_OPTIONS,
    description:
      'Measure the page against the frames design_get read and return the rows to fix and the verdict (done, not yet, stalled, unsettled, broken). Call it after each round of edits; it waits for the edits to land.',
    input: CheckCallInput,
    output: CheckOutput,
    execute: (args, context) =>
      Effect.gen(function* () {
        const tab = yield* context.tab.get(args.tabId)
        const outcome = yield* checker
          .check({sessionId: context.sessionId, tabId: tab.id}, args.frames ?? [])
          .pipe(Effect.mapError(toToolError))
        return {output: reply(outcome, options, args.nodes)}
      }),
  }
  const status: Tool.Info<typeof CheckInput, typeof CheckOutput> = {
    name: 'status',
    options: DESIGN_TOOL_OPTIONS,
    description: 'The verdict and rows of the last design_check for these frames, without measuring again.',
    input: CheckInput,
    output: CheckOutput,
    execute: (args, context) =>
      checker.status(context.sessionId, args.frames ?? []).pipe(
        Effect.map((outcome) => ({output: reply(outcome, options, args.nodes)})),
        Effect.mapError(toToolError),
      ),
  }
  return {check, status}
}
