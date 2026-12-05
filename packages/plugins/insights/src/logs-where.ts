import type {IR} from '@tanstack/db'

type Render = (
  first: IR.BasicExpression,
  second: IR.BasicExpression | undefined,
  args: readonly IR.BasicExpression[],
) => string

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/

function refuse(what: string): never {
  throw new Error(`The Insights logs cannot filter with ${what}`)
}

function celLiteral(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (Array.isArray(value)) return `[${value.map(celLiteral).join(', ')}]`
  return refuse(`a ${typeof value} value`)
}

function celPath(path: readonly string[]): string {
  const [head = '', ...rest] = path
  return rest.reduce(
    (cel, segment) => (IDENTIFIER.test(segment) ? `${cel}.${segment}` : `${cel}[${JSON.stringify(segment)}]`),
    head,
  )
}

function likePattern(pattern: IR.BasicExpression | undefined, caseless: boolean): string {
  if (pattern?.type !== 'val' || typeof pattern.value !== 'string') return refuse('a pattern that is not text')
  const text = caseless ? pattern.value.toLowerCase() : pattern.value
  const escaped = text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')
  return JSON.stringify(`^${escaped.replaceAll('%', '[\\s\\S]*').replaceAll('_', '[\\s\\S]')}$`)
}

function textMatches(operand: string, fold: string, pattern: string): string {
  return `type(${operand}) == string && ${operand}${fold}.matches(${pattern})`
}

function infix(operator: string): Render {
  return (first, second) => `${toCel(first)} ${operator} ${toCel(second ?? refuse(`${operator} with one operand`))}`
}

function joined(operator: string): Render {
  return (_first, _second, args) => args.map(toCel).join(operator)
}

const CALLS: Readonly<Record<string, Render>> = {
  eq: infix('=='),
  gt: infix('>'),
  gte: infix('>='),
  lt: infix('<'),
  lte: infix('<='),
  in: infix('in'),
  and: joined(' && '),
  or: joined(' || '),
  not: (first) => `!${toCel(first)}`,
  isNull: (first) => `${toCel(first)} == null`,
  lower: (first) => `${toCel(first)}.lowerAscii()`,
  upper: (first) => `${toCel(first)}.upperAscii()`,
  like: (first, second) => textMatches(toCel(first), '', likePattern(second, false)),
  ilike: (first, second) => textMatches(toCel(first), '.lowerAscii()', likePattern(second, true)),
}

function celCall(name: string, args: readonly IR.BasicExpression[]): string {
  const render = Object.hasOwn(CALLS, name) ? CALLS[name] : undefined
  const [first, second] = args
  if (render === undefined || first === undefined) return refuse(name)
  return render(first, second, args)
}

function toCel(expression: IR.BasicExpression): string {
  if (expression.type === 'ref') return celPath(expression.path)
  if (expression.type === 'val') return celLiteral(expression.value)
  return `(${celCall(expression.name, expression.args)})`
}

const DEV_SERVER_LOADS: readonly string[] = ['script', 'link', 'css', 'other']

const PLUMBING = `!has(data.rpc) && !(has(data.kind) && data.kind == "request" && has(data.initiatorType) && data.initiatorType in ${celLiteral(DEV_SERVER_LOADS)})`

export function logsWhere(where: IR.BasicExpression<boolean> | undefined, plumbing: boolean): string | undefined {
  const conditions = [where === undefined ? undefined : toCel(where), plumbing ? undefined : PLUMBING]
  const kept = conditions.filter((condition) => condition !== undefined)
  return kept.length > 0 ? kept.join(' && ') : undefined
}
