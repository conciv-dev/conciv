import {Environment, type ParseResult} from '@marcbachmann/cel-js'
import {Context, Effect, Layer} from 'effect'
import type {EvlogError} from 'evlog'
import {causeFrom, designErrors} from '../errors/errors.js'

export type CelPart = 'where' | 'select'

export type CelProgram = {readonly part: CelPart; readonly run: ParseResult}

export interface CelShape {
  readonly compile: (part: CelPart, expression: string) => Effect.Effect<CelProgram, EvlogError>
  readonly evaluate: (
    program: CelProgram,
    context: Readonly<Record<string, unknown>>,
  ) => Effect.Effect<unknown, EvlogError>
}

export const Cel = Context.Service<CelShape>('@conciv/plugin-design/Cel')

const LIMITS = {maxAstNodes: 2000, maxDepth: 64, maxListElements: 500, maxMapEntries: 200, maxCallArguments: 16}

function detail(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause)
}

export const celLayer = Layer.sync(Cel)(() => {
  const environment = new Environment({
    unlistedVariablesAreDyn: true,
    homogeneousAggregateLiterals: false,
    limits: LIMITS,
  })
  return {
    compile: (part, expression) =>
      Effect.try({
        try: () => ({part, run: environment.parse(expression)}),
        catch: (cause) => designErrors.CEL_PARSE({part, detail: detail(cause), ...causeFrom(cause)}),
      }),
    evaluate: (program, context) =>
      Effect.try({
        try: (): unknown => program.run(context),
        catch: (cause) => designErrors.CEL_EVAL({part: program.part, detail: detail(cause), ...causeFrom(cause)}),
      }),
  } satisfies CelShape
})
