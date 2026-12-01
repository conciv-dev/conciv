import {UNDECIDED_DAY0_MISSING, type ReresolveRecord} from './records.js'

const AUDIT_SIZE = 50
export const AUDIT_COLUMNS: readonly string[] = [
  'opId',
  'siteKey',
  'dayNStatus',
  'verdict',
  'day0Text',
  'dayNText',
  'auditorVerdict',
]

export type AuditOutcome =
  | {kind: 'sheet'; csv: string; rows: number; wrongElementRows: number}
  | {kind: 'undecided'; reason: string}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = Math.imul(state ^ (state >>> 15), state | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const copy = [...items]
  for (let index = copy.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1))
    const held = copy[index]
    const swapped = copy[other]
    if (held === undefined || swapped === undefined) continue
    copy[index] = swapped
    copy[other] = held
  }
  return copy
}

function byOpId(left: ReresolveRecord, right: ReresolveRecord): number {
  return left.opId < right.opId ? -1 : left.opId > right.opId ? 1 : 0
}

function isResolved(record: ReresolveRecord): boolean {
  return record.dayN.status !== 'missing' && record.verdict !== UNDECIDED_DAY0_MISSING
}

function bySite(records: readonly ReresolveRecord[]): ReresolveRecord[][] {
  const sites = [...new Set(records.map((record) => record.siteKey))].toSorted()
  return sites.map((site) => records.filter((record) => record.siteKey === site).toSorted(byOpId))
}

function roundRobin(pools: readonly ReresolveRecord[][], quota: number): ReresolveRecord[] {
  const picked: ReresolveRecord[] = []
  for (let round = 0; picked.length < quota; round++) {
    const layer = pools.flatMap((pool) => pool.slice(round, round + 1))
    if (layer.length === 0) break
    picked.push(...layer.slice(0, quota - picked.length))
  }
  return picked
}

function cell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value
}

function row(record: ReresolveRecord): string {
  return [
    record.opId,
    record.siteKey,
    record.dayN.status,
    record.verdict,
    record.day0.fingerprint?.text ?? '',
    record.dayN.fingerprint?.text ?? '',
    '',
  ]
    .map(cell)
    .join(',')
}

export function buildAuditSheet(records: readonly ReresolveRecord[], seed: number): AuditOutcome {
  const eligible = records.filter(isResolved)
  if (eligible.length < AUDIT_SIZE) return {kind: 'undecided', reason: `UNDECIDED: ${eligible.length} eligible`}
  const random = seededRandom(seed)
  const wrong = eligible.filter((record) => record.verdict === 'wrong-element').toSorted(byOpId)
  const rest = eligible.filter((record) => record.verdict !== 'wrong-element')
  const pools = shuffled(bySite(rest), random).map((pool) => shuffled(pool, random))
  const picked = [...wrong, ...roundRobin(pools, AUDIT_SIZE - wrong.length)]
  const lines = [AUDIT_COLUMNS.join(','), ...picked.map(row)]
  return {kind: 'sheet', csv: `${lines.join('\n')}\n`, rows: picked.length, wrongElementRows: wrong.length}
}
