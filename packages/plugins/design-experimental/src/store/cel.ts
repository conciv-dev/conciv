import {Environment, type ParseResult} from '@marcbachmann/cel-js'
import {Context, Effect, Layer} from 'effect'
import {designErrors, type DesignError} from '../errors/errors.js'

export type CelPart = 'where' | 'select'

export type CelProgram = {readonly part: CelPart; readonly run: ParseResult}

export type Cel = {
  readonly compile: (part: CelPart, expression: string) => Effect.Effect<CelProgram, DesignError>
  readonly evaluate: (
    program: CelProgram,
    context: Readonly<Record<string, unknown>>,
  ) => Effect.Effect<unknown, DesignError>
}

export const Cel = Context.Service<Cel>('@conciv/plugin-design-experimental/store/Cel')

const LIMITS = {maxAstNodes: 2000, maxDepth: 64, maxListElements: 500, maxMapEntries: 200, maxCallArguments: 16}

const detail = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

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
        catch: (cause) => designErrors.CEL_PARSE({part, detail: detail(cause)}),
      }),
    evaluate: (program, context) =>
      Effect.try({
        try: (): unknown => program.run(context),
        catch: (cause) => designErrors.CEL_EVAL({part: program.part, detail: detail(cause)}),
      }),
  } satisfies Cel
})

export const greps = (input: {
  readonly row: Readonly<Record<string, unknown>>
  readonly text: string | undefined
}): boolean =>
  input.text === undefined || input.text === ''
    ? true
    : JSON.stringify(input.row).toLowerCase().includes(input.text.toLowerCase())

export const matchesRow = (
  cel: Cel,
  program: CelProgram | null,
  row: Readonly<Record<string, unknown>>,
): Effect.Effect<boolean, DesignError> =>
  program === null
    ? Effect.succeed(true)
    : cel.evaluate(program, celContext(row)).pipe(
        Effect.map((answer) => answer === true),
        Effect.catch(() => Effect.succeed(false)),
      )

const celValue = (value: unknown): unknown => {
  if (typeof value === 'number' && Number.isInteger(value)) return BigInt(value)
  if (Array.isArray(value)) return value.map(celValue)
  return value
}

const celContext = (row: Readonly<Record<string, unknown>>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(row).flatMap(([key, value]) =>
      value === null || value === undefined ? [] : [[key, celValue(value)]],
    ),
  )
