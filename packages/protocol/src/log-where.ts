import {Environment, type ASTNode, type ParseResult} from '@marcbachmann/cel-js'
import {Result} from 'effect'
import type {EvlogError} from 'evlog'
import {engineErrors} from '@conciv/errors'
import {z} from 'zod'

export type WhereRefusal = {
  readonly detail: string
  readonly fix: string
  readonly position: number
  readonly end: number
}

export type WhereLiteral = string | number | boolean

export type WhereOperand =
  | {readonly kind: 'path'; readonly path: readonly string[]}
  | {readonly kind: 'value'; readonly value: WhereLiteral | null}

export type WhereComparison = '==' | '!=' | '<' | '<=' | '>' | '>='

export type WhereTextMethod = 'startsWith' | 'endsWith' | 'contains'

export type WhereCondition =
  | {readonly kind: 'constant'; readonly value: boolean}
  | {readonly kind: 'and' | 'or'; readonly left: WhereCondition; readonly right: WhereCondition}
  | {readonly kind: 'not'; readonly inner: WhereCondition}
  | {readonly kind: 'compare'; readonly op: WhereComparison; readonly left: WhereOperand; readonly right: WhereOperand}
  | {readonly kind: 'null'; readonly operand: WhereOperand; readonly present: boolean}
  | {readonly kind: 'in'; readonly target: WhereOperand; readonly values: readonly WhereLiteral[]}
  | {readonly kind: 'text'; readonly method: WhereTextMethod; readonly target: WhereOperand; readonly text: string}
  | {readonly kind: 'has'; readonly path: readonly string[]}

type Checked<Value> = Result.Result<Value, WhereRefusal>

type Node = ASTNode

const GENERAL_FIX =
  'use ==, !=, <, <=, >, >=, &&, ||, !, in [...], startsWith, endsWith, contains and has() on columns and data paths'

const LIST_MACROS: readonly string[] = ['all', 'exists', 'exists_one', 'map', 'filter']

const ARITHMETIC: readonly string[] = ['+', '-', '*', '/', '%', '-_']

const TEXT_METHODS: readonly string[] = ['startsWith', 'endsWith', 'contains']

const LIMITS = {maxAstNodes: 500, maxDepth: 32, maxListElements: 100, maxMapEntries: 0, maxCallArguments: 4}

export function makeWhereEnvironment(): Environment {
  return new Environment({unlistedVariablesAreDyn: true, homogeneousAggregateLiterals: false, limits: LIMITS})
}

function refuse<Value>(node: Node, detail: string, fix = GENERAL_FIX): Checked<Value> {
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

function hasQuote(path: readonly string[]): boolean {
  return path.some((segment) => segment.includes('"') || segment.includes('\\'))
}

function readPath(node: Node): Checked<readonly string[]> {
  const path = segments(node)
  if (path === undefined)
    return refuse(
      node,
      'only a column or data path can be read here',
      'name a column such as status or a data path such as data.name',
    )
  if (hasQuote(path))
    return refuse(
      node,
      'a key with a quote or a backslash cannot be read',
      'name the key without quotes or backslashes',
    )
  return Result.succeed(path)
}

const SafeInteger = z.bigint().min(BigInt(Number.MIN_SAFE_INTEGER)).max(BigInt(Number.MAX_SAFE_INTEGER))

function literalValue(value: unknown): WhereLiteral | null | undefined {
  if (value === null || typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean')
    return value
  const integer = SafeInteger.safeParse(value)
  return integer.success ? Number(integer.data) : undefined
}

function literal(node: Node, value: unknown, negate: boolean): Checked<WhereOperand> {
  const found = literalValue(value)
  if (found === undefined || (negate && typeof found !== 'number'))
    return refuse(node, 'this literal has no SQL form', 'use a string, a number, true, false or null')
  return Result.succeed({kind: 'value', value: negate && typeof found === 'number' ? -found : found})
}

function operand(node: Node): Checked<WhereOperand> {
  if (node.op === 'value') return literal(node, node.args, false)
  if (node.op === '-_' && node.args.op === 'value') return literal(node, node.args.args, true)
  if (ARITHMETIC.includes(node.op))
    return refuse(node, 'arithmetic cannot run in the log store', 'compare the field with a literal value')
  if (node.op === 'call' || node.op === 'rcall') return refuse(node, `${node.args[0]}() cannot run in the log store`)
  return Result.map(readPath(node), (path): WhereOperand => ({kind: 'path', path}))
}

function isNull(side: WhereOperand): boolean {
  return side.kind === 'value' && side.value === null
}

function comparison(node: Node, op: WhereComparison, left: Node, right: Node): Checked<WhereCondition> {
  return Result.gen(function* () {
    const first = yield* operand(left)
    const second = yield* operand(right)
    if (!isNull(first) && !isNull(second)) return {kind: 'compare', op, left: first, right: second}
    const other = isNull(first) ? second : first
    if (op === '==') return {kind: 'null', operand: other, present: false}
    if (op === '!=') return {kind: 'null', operand: other, present: true}
    return yield* refuse<WhereCondition>(node, 'null can only be compared with == or !=', 'use == null or != null')
  })
}

function listItem(item: Node): Checked<WhereLiteral> {
  return Result.flatMap(operand(item), (value) =>
    value.kind === 'value' && value.value !== null
      ? Result.succeed(value.value)
      : refuse(item, 'a list for in holds only strings and numbers', 'write each value as a literal'),
  )
}

function membership(left: Node, right: Node): Checked<WhereCondition> {
  if (right.op !== 'list')
    return refuse(right, 'in takes a list written in the expression', 'write the values as a list: field in ["a", "b"]')
  const list = right.args
  return Result.gen(function* () {
    const target = yield* operand(left)
    const values = yield* Result.all(list.map(listItem))
    return {kind: 'in', target, values}
  })
}

function isTextMethod(name: string): name is WhereTextMethod {
  return TEXT_METHODS.includes(name)
}

function textMatch(
  node: Node,
  method: WhereTextMethod,
  receiver: Node,
  args: readonly Node[],
): Checked<WhereCondition> {
  const [argument, ...extra] = args
  if (argument === undefined || extra.length > 0 || argument.op !== 'value' || typeof argument.args !== 'string')
    return refuse(node, `${method}() takes one string written in the expression`, `write it as ${method}("text")`)
  const text = argument.args
  return Result.map(operand(receiver), (target): WhereCondition => ({kind: 'text', method, target, text}))
}

function methodCall(node: Node, method: string, receiver: Node, args: readonly Node[]): Checked<WhereCondition> {
  if (isTextMethod(method)) return textMatch(node, method, receiver, args)
  if (method === 'matches')
    return refuse(node, 'matches() cannot run in the log store', 'use startsWith, endsWith or contains')
  if (LIST_MACROS.includes(method))
    return refuse(node, `${method}() cannot run in the log store`, 'filter on one value, or use field in [...]')
  return refuse(node, `${method}() cannot run in the log store`)
}

function functionCall(node: Node, name: string, args: readonly Node[]): Checked<WhereCondition> {
  if (name !== 'has') return refuse(node, `${name}() cannot run in the log store`)
  const [argument, ...extra] = args
  if (argument === undefined || extra.length > 0)
    return refuse(node, 'has() takes one field', 'write it as has(data.name)')
  return Result.map(readPath(argument), (path): WhereCondition => ({kind: 'has', path}))
}

function constant(node: Node, value: unknown): Checked<WhereCondition> {
  if (typeof value === 'boolean') return Result.succeed({kind: 'constant', value})
  return refuse(node, 'a where must be true or false', 'compare the value, for example status == 200')
}

function refuseShape(node: Node): Checked<WhereCondition> {
  if (node.op === '?:') return refuse(node, 'a ternary cannot run in the log store', 'split it into && and ||')
  if (node.op === 'id' || node.op === '.' || node.op === '[]')
    return refuse(node, 'a field alone is not a condition', 'compare it, for example data.ok == true')
  if (ARITHMETIC.includes(node.op))
    return refuse(node, 'arithmetic cannot run in the log store', 'compare the field with a literal value')
  return refuse(node, `${node.op} cannot run in the log store`)
}

function leafCondition(node: Node): Checked<WhereCondition> {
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

function joined(kind: 'and' | 'or', left: Node, right: Node): Checked<WhereCondition> {
  return Result.gen(function* () {
    const first = yield* validateWhere(left)
    const second = yield* validateWhere(right)
    return {kind, left: first, right: second}
  })
}

export function validateWhere(node: Node): Checked<WhereCondition> {
  if (node.op === '&&') return joined('and', node.args[0], node.args[1])
  if (node.op === '||') return joined('or', node.args[0], node.args[1])
  if (node.op === '!_') return Result.map(validateWhere(node.args), (inner): WhereCondition => ({kind: 'not', inner}))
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

export function parseWhere(environment: Environment, expression: string): Checked<ParseResult> {
  return Result.try({try: () => environment.parse(expression), catch: parseRefusal})
}

export function logsWhereError({detail, fix, position, end}: WhereRefusal): EvlogError {
  return engineErrors.LOGS_WHERE({detail, position, fix, internal: {where: {position, end}}})
}
