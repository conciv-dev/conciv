import {Context, Effect, Layer} from 'effect'
import {Environment, type ParseResult} from '@marcbachmann/cel-js'
import {type DesignError, designErrors} from '../errors/errors.js'
import {NOTHING_UNEVALUABLE, type Unevaluable} from '../model/row.js'

export type CelPart = 'where' | 'select'

export type CelProgram = {readonly part: CelPart; readonly run: ParseResult}

export type Evaluated = {readonly read: 'value'; readonly value: unknown} | {readonly read: 'absent'}

type CelSource = {readonly part: CelPart; readonly from: string; readonly schema: {readonly shape: object}}

export type Cel = {
  readonly compile: (source: CelSource, expression: string | undefined) => Effect.Effect<CelProgram | null, DesignError>
  readonly evaluate: (
    program: CelProgram,
    context: Readonly<Record<string, unknown>>,
  ) => Effect.Effect<Evaluated, DesignError>
}

export const Cel = Context.Service<Cel>('@conciv/plugin-design-experimental/store/Cel')

const LIMITS = {maxAstNodes: 2000, maxDepth: 64, maxListElements: 500, maxMapEntries: 200, maxCallArguments: 16}

const UNKNOWN_VARIABLE = 'unknown_variable'

const ONE_ROW = 1

const NO_ROWS = 0

const detail = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

const celCode = (cause: unknown): string | null =>
  cause instanceof Error && 'code' in cause && typeof cause.code === 'string' ? cause.code : null

const ABSENT: Evaluated = {read: 'absent'}

const compile: Cel['compile'] = ({part, from, schema}, expression) => {
  if (expression === undefined || expression.trim() === '') return Effect.succeed(null)
  const columns = Object.keys(schema.shape)
  return Effect.try({
    try: () => {
      const environment = new Environment({homogeneousAggregateLiterals: false, limits: LIMITS})
      for (const column of columns) {
        if (!environment.hasVariable(column)) environment.registerVariable(column, 'dyn')
      }
      return environment.parse(expression)
    },
    catch: (cause) => designErrors.CEL_PARSE({part, detail: detail(cause)}),
  }).pipe(
    Effect.flatMap((run) => {
      const {error} = run.check()
      if (error?.code === UNKNOWN_VARIABLE && typeof error.node?.args === 'string')
        return Effect.fail(designErrors.UNKNOWN_COLUMN({from, column: error.node.args, columns}))
      return Effect.succeed({part, run})
    }),
  )
}

export const celLayer = Layer.succeed(Cel)({
  compile,
  evaluate: (program, context) =>
    Effect.try({
      try: (): unknown => program.run(context),
      catch: (cause: unknown) => cause,
    }).pipe(
      Effect.map((value): Evaluated => ({read: 'value', value})),
      Effect.catch((cause) =>
        celCode(cause) === UNKNOWN_VARIABLE
          ? Effect.succeed(ABSENT)
          : Effect.fail(designErrors.CEL_EVAL({part: program.part, detail: detail(cause)})),
      ),
    ),
})

export const greps = (input: {
  readonly row: Readonly<Record<string, unknown>>
  readonly text: string | undefined
}): boolean =>
  input.text === undefined || input.text === ''
    ? true
    : JSON.stringify(input.row).toLowerCase().includes(input.text.toLowerCase())

type Judged =
  | {readonly judged: 'matched'}
  | {readonly judged: 'missed'}
  | {readonly judged: 'unevaluable'; readonly failure: DesignError}

const MATCHED: Judged = {judged: 'matched'}

const MISSED: Judged = {judged: 'missed'}

const judgedBy = (answer: Evaluated): Judged =>
  answer.read === 'absent' ? MISSED : answer.value === true ? MATCHED : MISSED

const judgeRow = (
  cel: Cel,
  program: CelProgram,
  row: Readonly<Record<string, unknown>>,
): Effect.Effect<Judged, never> =>
  cel.evaluate(program, celContext(row)).pipe(
    Effect.map(judgedBy),
    Effect.catch((failure): Effect.Effect<Judged, never> => Effect.succeed({judged: 'unevaluable', failure})),
  )

export type Sifted<Row> = {readonly kept: readonly Row[]; readonly unevaluable: readonly Unevaluable[]}

const countedByReason = (failures: readonly DesignError[]): readonly Unevaluable[] => {
  const held = new Map<string, number>()
  for (const failure of failures) held.set(failure.message, (held.get(failure.message) ?? NO_ROWS) + ONE_ROW)
  return [...held].map(([reason, rows]) => ({reason, rows}))
}

export const sift = <Row extends Readonly<Record<string, unknown>>>(input: {
  readonly cel: Cel
  readonly program: CelProgram | null
  readonly rows: readonly Row[]
}): Effect.Effect<Sifted<Row>, DesignError> => {
  const {program, rows} = input
  if (program === null) return Effect.succeed({kept: rows, unevaluable: NOTHING_UNEVALUABLE})
  return Effect.forEach(rows, (row) =>
    judgeRow(input.cel, program, row).pipe(Effect.map((verdict) => ({row, verdict}))),
  ).pipe(
    Effect.flatMap((judged) => {
      const failures = judged.flatMap((one) => (one.verdict.judged === 'unevaluable' ? [one.verdict.failure] : []))
      const [first] = failures
      if (first !== undefined && failures.length === judged.length) return Effect.fail(first)
      return Effect.succeed({
        kept: judged.flatMap((one) => (one.verdict.judged === 'matched' ? [one.row] : [])),
        unevaluable: countedByReason(failures),
      })
    }),
  )
}

const celValue = (value: unknown): unknown => {
  if (typeof value === 'number' && Number.isInteger(value)) return BigInt(value)
  if (Array.isArray(value)) return value.map(celValue)
  return value
}

const carriedByTheRow = (value: unknown): boolean => value !== null && value !== undefined

const celContext = (row: Readonly<Record<string, unknown>>): Record<string, unknown> =>
  Object.fromEntries(
    Object.entries(row).flatMap(([key, value]) => (carriedByTheRow(value) ? [[key, celValue(value)]] : [])),
  )
