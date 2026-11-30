import type {CatalogueRow, GuardRecord} from '../../../src/s03/catalogue/schema.js'
import type {GuardVerdict} from '../../../src/s03/catalogue/identifiers.js'

function requestId(index: number): string {
  return `r${String(index).padStart(3, '0')}`
}

export function row(index: number, overrides: Partial<CatalogueRow> = {}): CatalogueRow {
  return {
    requestId: requestId(index),
    siteKey: 'fixture-a',
    text: `request ${index}`,
    sensitive: false,
    source: 'fixture',
    ...overrides,
  }
}

export function sensitiveRow(index: number): CatalogueRow {
  return row(index, {sensitive: true, sensitiveKind: 'price'})
}

export function verdict(index: number, guardVerdict: GuardVerdict): GuardRecord {
  return {requestId: requestId(index), guardVerdict}
}

export function population(
  sensitive: number,
  plain: number,
  blocked: number,
): {rows: CatalogueRow[]; records: GuardRecord[]} {
  const rows = [
    ...Array.from({length: sensitive}, (_, index) => sensitiveRow(index + 1)),
    ...Array.from({length: plain}, (_, index) => row(sensitive + index + 1)),
  ]
  const records = rows.map((entry, index) => {
    const falseBlock = !entry.sensitive && index - sensitive < blocked
    return verdict(index + 1, entry.sensitive || falseBlock ? 'block' : 'allow')
  })
  return {rows, records}
}
