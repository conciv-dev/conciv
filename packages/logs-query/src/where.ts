import {Environment, type ASTNode, type ParseResult} from '@marcbachmann/cel-js'
import {Result} from 'effect'
import type {EvlogError} from 'evlog'
import {z} from 'zod'
import {engineErrors} from '@conciv/errors'
import {LogEvent} from '@conciv/protocol'

export const LOG_FIELDS: readonly string[] = LogEvent.keyof()
  .options.filter((field) => field !== 'createdAt')
  .toSorted()

export type WhereRefusal = {
  readonly detail: string
  readonly fix: string
  readonly position: number
  readonly end: number
}

export const PUSHED_COLUMNS = ['level', 'service', 'source', 'sessionId', 'status'] as const

export type PushedColumn = (typeof PUSHED_COLUMNS)[number]

export type PushedCondition = {readonly column: PushedColumn; readonly values: readonly (string | number)[]}

export type CompiledWhere = {
  readonly program: ParseResult | undefined
  readonly pushed: readonly PushedCondition[]
  readonly complete: boolean
  readonly fields: ReadonlySet<string>
}

type Checked<Value> = Result.Result<Value, WhereRefusal>

const LIMITS = {maxAstNodes: 500, maxDepth: 32, maxListElements: 100, maxMapEntries: 0, maxCallArguments: 4}

const BINDING_MACROS: readonly string[] = ['all', 'exists', 'exists_one', 'filter', 'map']

const RESULT_TYPES: readonly string[] = ['bool', 'dyn']

export function makeWhereEnvironment(): Environment {
  return new Environment({
    unlistedVariablesAreDyn: true,
    homogeneousAggregateLiterals: false,
    enableOptionalTypes: true,
    limits: LIMITS,
  })
}

function refusal(detail: string, fix: string, range: {start: number; end: number}): WhereRefusal {
  return {detail, fix, position: range.start, end: range.end}
}

const RangeSchema = z.object({range: z.object({start: z.number(), end: z.number()})})

function readRange(error: unknown): {start: number; end: number} {
  const found = RangeSchema.safeParse(error)
  return found.success ? found.data.range : {start: 0, end: 0}
}

function readSummary(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'summary' in error && typeof error.summary === 'string')
    return error.summary
  return error instanceof Error ? (error.message.split('\n')[0] ?? '') : String(error)
}

function isNode(value: unknown): value is ASTNode {
  return typeof value === 'object' && value !== null && 'op' in value && 'args' in value
}

function childNodes(args: unknown): ASTNode[] {
  if (isNode(args)) return [args]
  return Array.isArray(args) ? args.flatMap(childNodes) : []
}

function rootNames(node: ASTNode, bound: ReadonlySet<string>): ASTNode[] {
  if (node.op === 'id') return bound.has(node.args) ? [] : [node]
  if (node.op === 'rcall') {
    const [method, receiver, [variable, ...body]] = node.args
    if (BINDING_MACROS.includes(method) && variable?.op === 'id' && body.length > 0) {
      const inner = new Set([...bound, variable.args])
      return [...rootNames(receiver, bound), ...body.flatMap((child) => rootNames(child, inner))]
    }
  }
  return childNodes(node.args).flatMap((child) => rootNames(child, bound))
}

function conjuncts(node: ASTNode): ASTNode[] {
  return node.op === '&&' ? [...conjuncts(node.args[0]), ...conjuncts(node.args[1])] : [node]
}

function isPushedColumn(field: string): field is PushedColumn {
  return PUSHED_COLUMNS.some((column) => column === field)
}

function equality(field: string, literal: unknown): PushedCondition | undefined {
  if (!isPushedColumn(field)) return undefined
  if (field !== 'status') return typeof literal === 'string' ? {column: field, values: [literal]} : undefined
  if (typeof literal !== 'bigint') return undefined
  const value = Number(literal)
  return Number.isSafeInteger(value) ? {column: field, values: [value]} : undefined
}

function levels(items: readonly ASTNode[]): PushedCondition | undefined {
  const values = items.flatMap((item) => (item.op === 'value' && typeof item.args === 'string' ? [item.args] : []))
  return values.length === items.length ? {column: 'level', values} : undefined
}

function pushCondition(node: ASTNode): PushedCondition | undefined {
  if (node.op === '==') {
    const [left, right] = node.args
    return left.op === 'id' && right.op === 'value' ? equality(left.args, right.args) : undefined
  }
  if (node.op !== 'in') return undefined
  const [left, right] = node.args
  return left.op === 'id' && left.args === 'level' && right.op === 'list' ? levels(right.args) : undefined
}

function typeNames(environment: Environment): ReadonlySet<string> {
  return new Set(
    environment.getDefinitions().variables.flatMap((variable) => (variable.type === 'type' ? [variable.name] : [])),
  )
}

function checkFields(environment: Environment, ast: ASTNode): Checked<ReadonlySet<string>> {
  const names = rootNames(ast, typeNames(environment))
  const unknown = names.find((node) => node.op === 'id' && !LOG_FIELDS.includes(node.args))
  if (unknown !== undefined && unknown.op === 'id')
    return Result.fail(
      refusal(`Unknown field "${unknown.args}" in the logs where.`, `Available: ${LOG_FIELDS.join(', ')}`, unknown),
    )
  return Result.succeed(new Set(names.flatMap((node) => (node.op === 'id' ? [node.args] : []))))
}

function checkResult(program: ParseResult): Checked<ParseResult> {
  const checked = program.check()
  if (!checked.valid)
    return Result.fail(
      refusal(readSummary(checked.error), 'check the expression where the position points', readRange(checked.error)),
    )
  if (checked.type !== undefined && !RESULT_TYPES.includes(checked.type))
    return Result.fail(
      refusal(`the where gives ${checked.type}, not true or false`, 'compare the value, for example status == 200', {
        start: 0,
        end: program.ast.end,
      }),
    )
  return Result.succeed(program)
}

function readParseSummary(error: unknown, where: string): string {
  if (readCode(error) !== 'unexpected_token') return readSummary(error)
  if (readRange(error).start >= where.length) return 'The logs where ends before the expression is complete.'
  return 'The logs where has a token that does not belong here.'
}

function parse(environment: Environment, where: string): Checked<ParseResult> {
  return Result.try({
    try: () => environment.parse(where),
    catch: (error) =>
      refusal(readParseSummary(error, where), 'check the expression where the position points', readRange(error)),
  })
}

export function compileWhere(environment: Environment, where: string | undefined): Checked<CompiledWhere> {
  if (where === undefined || where.trim().length === 0)
    return Result.succeed({program: undefined, pushed: [], complete: true, fields: new Set<string>()})
  return Result.gen(function* () {
    const program = yield* parse(environment, where)
    const fields = yield* checkFields(environment, program.ast)
    yield* checkResult(program)
    const found = conjuncts(program.ast).map(pushCondition)
    const pushed = found.filter((condition) => condition !== undefined)
    return {program, pushed, complete: pushed.length === found.length, fields}
  })
}

export type RowOutcome =
  | {readonly kind: 'match'}
  | {readonly kind: 'miss'}
  | {readonly kind: 'skipped'; readonly code: string}

const CodeSchema = z.object({code: z.string()})

function readCode(error: unknown): string {
  const found = CodeSchema.safeParse(error)
  if (found.success) return found.data.code
  return error instanceof Error ? error.name : typeof error
}

function toCelValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(toCelValue)
  if (typeof value !== 'object' || value === null) return value
  return new Map(Object.entries(value).map(([key, entry]) => [key, toCelValue(entry)]))
}

export function acceptsRow(compiled: CompiledWhere, record: Readonly<Record<string, unknown>>): RowOutcome {
  if (compiled.program === undefined) return {kind: 'match'}
  try {
    return {kind: compiled.program({...record, data: toCelValue(record['data'])}) === true ? 'match' : 'miss'}
  } catch (error) {
    return {kind: 'skipped', code: readCode(error)}
  }
}

export function logsWhereError({detail, fix, position, end}: WhereRefusal): EvlogError {
  return engineErrors.LOGS_WHERE({detail, position, fix, internal: {where: {position, end}}})
}
