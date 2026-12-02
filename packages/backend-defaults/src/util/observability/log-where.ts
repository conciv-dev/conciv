import type {Environment} from '@marcbachmann/cel-js'
import {and, inArray, or, sql, type SQL} from 'drizzle-orm'
import {Result} from 'effect'
import {
  parseWhere,
  validateWhere,
  type WhereCondition,
  type WhereLiteral,
  type WhereOperand,
  type WhereRefusal,
  type WhereTextMethod,
} from '@conciv/protocol/log-where'
import {logEvents} from '../../db/schema.js'
import {columnSql} from './log-query.js'

const GENERATED_COLUMNS: readonly string[] = ['plugin', 'kind', 'traceId']

const COMPARISONS = {'==': '=', '!=': '!=', '<': '<', '<=': '<=', '>': '>', '>=': '>='} as const

const SIMPLE_SEGMENT = /^[A-Za-z_][A-Za-z0-9_]*$/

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

function bound(value: WhereLiteral): string | number {
  if (typeof value === 'boolean') return value ? 1 : 0
  return value
}

function operandSql(value: WhereOperand): SQL {
  if (value.kind === 'path') return pathSql(value.path)
  return value.value === null ? sql`${null}` : sql`${bound(value.value)}`
}

function escapeGlob(text: string): string {
  return text.replaceAll(/[*?[]/g, (match) => `[${match}]`)
}

const TEXT_PATTERNS: Record<WhereTextMethod, (text: string) => string> = {
  startsWith: (text) => `${escapeGlob(text)}*`,
  endsWith: (text) => `*${escapeGlob(text)}`,
  contains: (text) => `*${escapeGlob(text)}*`,
}

function hasSql(path: readonly string[]): SQL {
  const [only, ...rest] = path
  const column = only !== undefined && rest.length === 0 ? columnSql(only) : undefined
  if (column !== undefined) return sql`${column} is not null`
  return sql`json_type(${logEvents.data}, ${jsonPath(dataPath(path))}) is not null`
}

function conditionSql(condition: WhereCondition): SQL {
  switch (condition.kind) {
    case 'constant':
      return condition.value ? sql`1` : sql`0`
    case 'and':
      return and(conditionSql(condition.left), conditionSql(condition.right)) ?? sql`1`
    case 'or':
      return or(conditionSql(condition.left), conditionSql(condition.right)) ?? sql`1`
    case 'not':
      return sql`not (${conditionSql(condition.inner)})`
    case 'compare':
      return sql`${operandSql(condition.left)} ${sql.raw(COMPARISONS[condition.op])} ${operandSql(condition.right)}`
    case 'null':
      return condition.present
        ? sql`${operandSql(condition.operand)} is not null`
        : sql`${operandSql(condition.operand)} is null`
    case 'in':
      return inArray(operandSql(condition.target), condition.values.map(bound))
    case 'text':
      return sql`${operandSql(condition.target)} glob ${TEXT_PATTERNS[condition.method](condition.text)}`
    case 'has':
      return hasSql(condition.path)
  }
}

export function compileWhere(environment: Environment, expression: string): Result.Result<SQL, WhereRefusal> {
  const checked = Result.flatMap(parseWhere(environment, expression), (program) => validateWhere(program.ast))
  return Result.map(checked, conditionSql)
}
