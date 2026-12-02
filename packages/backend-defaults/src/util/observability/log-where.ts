import {Environment, type ASTNode} from '@marcbachmann/cel-js'
import {and, inArray, or, sql, type SQL} from 'drizzle-orm'
import {Result} from 'effect'
import {z} from 'zod'
import {logEvents} from '../../db/schema.js'
import {columnSql} from './log-query.js'

export type WhereRefusal = {
  readonly detail: string
  readonly fix: string
  readonly position: number
  readonly end: number
}

type Compiled = Result.Result<SQL, WhereRefusal>

type Bound = string | number

type Operand = {readonly kind: 'path'; readonly sql: SQL} | {readonly kind: 'value'; readonly value: Bound | null}

type Node = ASTNode

const GENERAL_FIX =
  'use ==, !=, <, <=, >, >=, &&, ||, !, in [...], startsWith, endsWith, contains and has() on columns and data paths'

const GENERATED_COLUMNS: readonly string[] = ['plugin', 'kind', 'traceId']

const COMPARISONS = {'==': '=', '!=': '!=', '<': '<', '<=': '<=', '>': '>', '>=': '>='} as const

const LIST_MACROS: readonly string[] = ['all', 'exists', 'exists_one', 'map', 'filter']

const ARITHMETIC: readonly string[] = ['+', '-', '*', '/', '%', '-_']

const SIMPLE_SEGMENT = /^[A-Za-z_][A-Za-z0-9_]*$/

const LIMITS = {maxAstNodes: 500, maxDepth: 32, maxListElements: 100, maxMapEntries: 0, maxCallArguments: 4}

export function makeWhereEnvironment(): Environment {
  return new Environment({unlistedVariablesAreDyn: true, homogeneousAggregateLiterals: false, limits: LIMITS})
}

function refuse(node: Node, detail: string, fix = GENERAL_FIX): Compiled {
  return Result.fail({detail, fix, position: node.start, end: node.end})
}

function refuseOperand(node: Node, detail: string, fix = GENERAL_FIX): Result.Result<Operand, WhereRefusal> {
  return Result.fail({detail, fix, position: node.start, end: node.end})
}

function segments(node: Node): string[] | undefined {
  if (node.op === 'id') return [node.args]
  if (node.op === '.') {
    const [object, field] = node.args
    const head = segments(object)
    return head === undefined ? undefined : [...head, field]
  }
  if (node.op === '[]') {
    const [object, key] = node.args
    const head = segments(object)
    if (head === undefined || key.op !== 'value' || typeof key.args !== 'string') return undefined
    return [...head, key.args]
  }
  return undefined
}

function jsonPath(path: readonly string[]): string {
  return `$${path.map((segment) => (SIMPLE_SEGMENT.test(segment) ? `.${segment}` : `."${segment}"`)).join('')}`
}

function dataPath(path: readonly string[]): readonly string[] {
  return path[0] === 'data' && path.length > 1 ? path.slice(1) : path
}

function pathSql(path: readonly string[]): SQL {
  const [only, ...rest] = path
  if (only !== undefined && rest.length === 0) {
    const column = columnSql(only)
    if (column !== undefined) return column
  }
  const inData = dataPath(path)
  const [first, ...more] = inData
  if (path[0] === 'data' && first !== undefined && more.length === 0 && GENERATED_COLUMNS.includes(first)) {
    const generated = columnSql(first)
    if (generated !== undefined) return generated
  }
  return sql`json_extract(${logEvents.data}, ${jsonPath(inData)})`
}

function hasQuote(path: readonly string[]): boolean {
  return path.some((segment) => segment.includes('"') || segment.includes('\\'))
}

function readPath(node: Node): Result.Result<readonly string[], WhereRefusal> {
  const path = segments(node)
  if (path === undefined)
    return Result.fail({
      detail: 'only a column or data path can be read here',
      fix: 'name a column such as status or a data path such as data.name',
      position: node.start,
      end: node.end,
    })
  if (hasQuote(path))
    return Result.fail({
      detail: 'a key with a quote or a backslash cannot be read',
      fix: 'name the key without quotes or backslashes',
      position: node.start,
      end: node.end,
    })
  return Result.succeed(path)
}

const SafeInteger = z.bigint().min(BigInt(Number.MIN_SAFE_INTEGER)).max(BigInt(Number.MAX_SAFE_INTEGER))

function literalValue(value: unknown): Bound | null | undefined {
  if (value === null || typeof value === 'string' || typeof value === 'number') return value
  if (typeof value === 'boolean') return value ? 1 : 0
  const integer = SafeInteger.safeParse(value)
  return integer.success ? Number(integer.data) : undefined
}

function literal(node: Node, value: unknown, negate: boolean): Result.Result<Operand, WhereRefusal> {
  const bound = literalValue(value)
  if (bound === undefined || (negate && typeof bound !== 'number'))
    return refuseOperand(node, 'this literal has no SQL form', 'use a string, a number, true, false or null')
  return Result.succeed({kind: 'value', value: negate && typeof bound === 'number' ? -bound : bound})
}

function operand(node: Node): Result.Result<Operand, WhereRefusal> {
  if (node.op === 'value') return literal(node, node.args, false)
  if (node.op === '-_' && node.args.op === 'value') return literal(node, node.args.args, true)
  if (ARITHMETIC.includes(node.op))
    return refuseOperand(node, 'arithmetic cannot run in the log store', 'compare the field with a literal value')
  if (node.op === 'call' || node.op === 'rcall')
    return refuseOperand(node, `${node.args[0]}() cannot run in the log store`)
  return Result.map(readPath(node), (path): Operand => ({kind: 'path', sql: pathSql(path)}))
}

function operandSql(value: Operand): SQL {
  return value.kind === 'path' ? value.sql : sql`${value.value}`
}

function comparison(node: Node, op: keyof typeof COMPARISONS, left: Node, right: Node): Compiled {
  return Result.gen(function* () {
    const first = yield* operand(left)
    const second = yield* operand(right)
    const nullSide = [first, second].find((side) => side.kind === 'value' && side.value === null)
    const other = nullSide === first ? second : first
    if (nullSide !== undefined && op === '==') return sql`${operandSql(other)} is null`
    if (nullSide !== undefined && op === '!=') return sql`${operandSql(other)} is not null`
    if (nullSide !== undefined)
      return yield* refuse(node, 'null can only be compared with == or !=', 'use == null or != null')
    return sql`${operandSql(first)} ${sql.raw(COMPARISONS[op])} ${operandSql(second)}`
  })
}

function listValues(list: Node): Result.Result<Bound[], WhereRefusal> {
  if (list.op !== 'list')
    return Result.fail({
      detail: 'in takes a list written in the expression',
      fix: 'write the values as a list: field in ["a", "b"]',
      position: list.start,
      end: list.end,
    })
  return Result.all(
    list.args.map((item) =>
      Result.flatMap(operand(item), (value) =>
        value.kind === 'value' && value.value !== null
          ? Result.succeed(value.value)
          : Result.fail({
              detail: 'a list for in holds only strings and numbers',
              fix: 'write each value as a literal',
              position: item.start,
              end: item.end,
            }),
      ),
    ),
  )
}

function membership(left: Node, right: Node): Compiled {
  return Result.gen(function* () {
    const target = yield* operand(left)
    const values = yield* listValues(right)
    return inArray(operandSql(target), values)
  })
}

function escapeGlob(text: string): string {
  return text.replaceAll(/[*?[]/g, (match) => `[${match}]`)
}

const TEXT_PATTERNS = {
  startsWith: (text: string) => `${escapeGlob(text)}*`,
  endsWith: (text: string) => `*${escapeGlob(text)}`,
  contains: (text: string) => `*${escapeGlob(text)}*`,
}

function isTextMethod(name: string): name is keyof typeof TEXT_PATTERNS {
  return Object.hasOwn(TEXT_PATTERNS, name)
}

function textMatch(node: Node, method: keyof typeof TEXT_PATTERNS, receiver: Node, args: readonly Node[]): Compiled {
  const [argument, ...extra] = args
  if (argument === undefined || extra.length > 0 || argument.op !== 'value' || typeof argument.args !== 'string')
    return refuse(node, `${method}() takes one string written in the expression`, `write it as ${method}("text")`)
  const text = argument.args
  return Result.map(operand(receiver), (target) => sql`${operandSql(target)} glob ${TEXT_PATTERNS[method](text)}`)
}

function methodCall(node: Node, method: string, receiver: Node, args: readonly Node[]): Compiled {
  if (isTextMethod(method)) return textMatch(node, method, receiver, args)
  if (method === 'matches')
    return refuse(node, 'matches() cannot run in the log store', 'use startsWith, endsWith or contains')
  if (LIST_MACROS.includes(method))
    return refuse(node, `${method}() cannot run in the log store`, 'filter on one value, or use field in [...]')
  return refuse(node, `${method}() cannot run in the log store`)
}

function hasField(node: Node, args: readonly Node[]): Compiled {
  const [argument] = args
  if (argument === undefined) return refuse(node, 'has() takes one field', 'write it as has(data.name)')
  return Result.map(readPath(argument), (path) => {
    const [only, ...rest] = path
    const column = only !== undefined && rest.length === 0 ? columnSql(only) : undefined
    if (column !== undefined) return sql`${column} is not null`
    return sql`json_type(${logEvents.data}, ${jsonPath(dataPath(path))}) is not null`
  })
}

function functionCall(node: Node, name: string, args: readonly Node[]): Compiled {
  if (name === 'has') return hasField(node, args)
  return refuse(node, `${name}() cannot run in the log store`)
}

function joined(left: Node, right: Node, join: typeof and): Compiled {
  return Result.gen(function* () {
    const first = yield* condition(left)
    const second = yield* condition(right)
    return join(first, second) ?? sql`1`
  })
}

function constant(node: Node, value: unknown): Compiled {
  if (value === true) return Result.succeed(sql`1`)
  if (value === false) return Result.succeed(sql`0`)
  return refuse(node, 'a where must be true or false', 'compare the value, for example status == 200')
}

function leafCondition(node: Node): Compiled {
  switch (node.op) {
    case '==':
    case '!=':
    case '<':
    case '<=':
    case '>':
    case '>=':
      return comparison(node, node.op, node.args[0], node.args[1])
    case 'in':
      return membership(node.args[0], node.args[1])
    case 'rcall':
      return methodCall(node, node.args[0], node.args[1], node.args[2])
    case 'call':
      return functionCall(node, node.args[0], node.args[1])
    case 'value':
      return constant(node, node.args)
    default:
      return refuseShape(node)
  }
}

function refuseShape(node: Node): Compiled {
  if (node.op === '?:') return refuse(node, 'a ternary cannot run in the log store', 'split it into && and ||')
  if (node.op === 'id' || node.op === '.' || node.op === '[]')
    return refuse(node, 'a field alone is not a condition', 'compare it, for example data.ok == true')
  if (ARITHMETIC.includes(node.op))
    return refuse(node, 'arithmetic cannot run in the log store', 'compare the field with a literal value')
  return refuse(node, `${node.op} cannot run in the log store`)
}

function condition(node: Node): Compiled {
  if (node.op === '&&') return joined(node.args[0], node.args[1], and)
  if (node.op === '||') return joined(node.args[0], node.args[1], or)
  if (node.op === '!_') return Result.map(condition(node.args), (inner) => sql`not (${inner})`)
  return leafCondition(node)
}

const ParseFailure = z.object({
  summary: z.string().optional(),
  message: z.string(),
  range: z.object({start: z.number(), end: z.number()}).optional(),
})

function parseRefusal(cause: unknown): WhereRefusal {
  const failure = ParseFailure.safeParse(cause)
  const detail = failure.success ? (failure.data.summary ?? failure.data.message.split('\n')[0] ?? '') : String(cause)
  const range = failure.data?.range ?? {start: 0, end: 0}
  return {detail, fix: 'check the expression where the position points', position: range.start, end: range.end}
}

export function compileWhere(environment: Environment, expression: string): Result.Result<SQL, WhereRefusal> {
  const parsed = Result.try({try: () => environment.parse(expression), catch: parseRefusal})
  return Result.flatMap(parsed, (program) => condition(program.ast))
}
