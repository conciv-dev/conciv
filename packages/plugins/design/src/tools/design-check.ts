import {Effect, Schema} from 'effect'
import type * as Tool from '@conciv/protocol/schema/tool'
import type {CheckerShape, CheckOutcome} from '../check/checker.js'
import {RoundMachine} from '../check/round-machine.js'
import type {Options} from '../options.js'
import {toToolError} from './tool-error.js'

const CheckInput = Schema.Struct({
  frames: Schema.optional(Schema.Array(Schema.String)).annotate({
    description: 'the frame keys design_get returned (frame); omit them for every frame this session read',
  }),
  nodes: Schema.optional(Schema.Array(Schema.String)).annotate({description: 'only the rows of these design node ids'}),
})

const CheckOutput = Schema.Struct({
  verdict: Schema.String,
  reasons: Schema.Array(Schema.String),
  frames: Schema.Array(Schema.Unknown),
})

function reply(outcome: CheckOutcome, options: Options, nodes: readonly string[] | undefined) {
  return RoundMachine.shapeReply({
    frames: outcome.frames.map((frame) =>
      frame.type === 'unsettled' ? frame : {...frame, type: 'round' as const, unchanged: frame.type === 'unchanged'},
    ),
    routed: outcome.routed,
    showProgress: options.show.includes('progress'),
    nodes,
  })
}

export function designCheckTools(input: {readonly checker: CheckerShape; readonly options: Options}) {
  const {checker, options} = input
  const check: Tool.Info<typeof CheckInput, typeof CheckOutput> = {
    name: 'check',
    description:
      'Measure the page against the frames design_get read and return the rows to fix and the verdict (done, not yet, stalled, unsettled, broken). Call it after each round of edits; it waits for the edits to land.',
    input: CheckInput,
    output: CheckOutput,
    execute: (args, context) =>
      checker.check(context.sessionId, args.frames ?? []).pipe(
        Effect.map((outcome) => ({output: reply(outcome, options, args.nodes)})),
        Effect.mapError(toToolError),
      ),
  }
  const status: Tool.Info<typeof CheckInput, typeof CheckOutput> = {
    name: 'status',
    description: 'The verdict and rows of the last design_check for these frames, without measuring again.',
    input: CheckInput,
    output: CheckOutput,
    execute: (args, context) =>
      checker.status(context.sessionId, args.frames ?? []).pipe(
        Effect.map((outcome) => ({output: reply(outcome, options, args.nodes)})),
        Effect.mapError(toToolError),
      ),
  }
  return [check, status]
}
