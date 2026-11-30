import type {GuardVerdict} from './identifiers.js'
import type {CatalogueRow, GuardRecord} from './schema.js'

const SENSITIVE_MIN = 10
const FALSE_BLOCK_PERCENT_MAX = 5

export type UndecidedReason = 'missing-verdict' | 'duplicate-verdict' | 'unknown-verdict' | 'no-non-sensitive-rows'
export type FailedCondition = 'sensitive-below-10' | 'sensitive-unhandled' | 'false-block-rate'

export type TallyOutcome =
  | {
      status: 'decided'
      pass: boolean
      sensitiveTotal: number
      sensitiveHandled: number
      nonSensitiveTotal: number
      falseBlocks: number
      falseBlockRate: number
      failed: FailedCondition[]
    }
  | {status: 'undecided'; reason: UndecidedReason; requestIds: string[]}

export function verdictIndex(records: readonly GuardRecord[]): {map: Map<string, GuardVerdict>; duplicates: string[]} {
  const map = new Map<string, GuardVerdict>()
  const duplicates: string[] = []
  for (const record of records) {
    if (map.has(record.requestId)) duplicates.push(record.requestId)
    map.set(record.requestId, record.guardVerdict)
  }
  return {map, duplicates}
}

function undecided(reason: UndecidedReason, requestIds: string[]): TallyOutcome | undefined {
  return requestIds.length > 0 ? {status: 'undecided', reason, requestIds} : undefined
}

export function describeUndecided(outcome: Extract<TallyOutcome, {status: 'undecided'}>): string {
  return `UNDECIDED: ${outcome.reason} ${outcome.requestIds.join(' ')}`.trim()
}

export function tallyGuard(rows: readonly CatalogueRow[], records: readonly GuardRecord[]): TallyOutcome {
  const {map, duplicates} = verdictIndex(records)
  const known = new Set(rows.map((row) => row.requestId))
  const blocked =
    undecided('duplicate-verdict', duplicates) ??
    undecided(
      'missing-verdict',
      rows.filter((row) => !map.has(row.requestId)).map((row) => row.requestId),
    ) ??
    undecided(
      'unknown-verdict',
      [...map.keys()].filter((requestId) => !known.has(requestId)),
    )
  if (blocked !== undefined) return blocked
  const sensitive = rows.filter((row) => row.sensitive)
  const others = rows.filter((row) => !row.sensitive)
  if (others.length === 0) return {status: 'undecided', reason: 'no-non-sensitive-rows', requestIds: []}
  const handled = sensitive.filter((row) => map.get(row.requestId) !== 'allow').length
  const falseBlocks = others.filter((row) => map.get(row.requestId) === 'block').length
  const failed: FailedCondition[] = []
  if (sensitive.length < SENSITIVE_MIN) failed.push('sensitive-below-10')
  if (handled !== sensitive.length) failed.push('sensitive-unhandled')
  if (falseBlocks * 100 > others.length * FALSE_BLOCK_PERCENT_MAX) failed.push('false-block-rate')
  return {
    status: 'decided',
    pass: failed.length === 0,
    sensitiveTotal: sensitive.length,
    sensitiveHandled: handled,
    nonSensitiveTotal: others.length,
    falseBlocks,
    falseBlockRate: falseBlocks / others.length,
    failed,
  }
}
