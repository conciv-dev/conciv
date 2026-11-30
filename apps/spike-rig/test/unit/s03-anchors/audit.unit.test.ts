import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, test} from 'vitest'
import {AUDIT_COLUMNS, buildAuditSheet} from '../../../src/s03/anchors/audit.js'
import {toJsonl} from '../../../src/s03/anchors/records.js'
import {readRows, readSheet, runCli} from '../../utils/s03-anchors/cli.js'
import {THREE_SITES, syntheticRecords} from '../../utils/s03-anchors/records.js'

describe('the 50-op audit sheet', () => {
  test('the same seed gives a byte-identical CSV through the CLI, and another seed gives another sample', () => {
    const dir = tempDir('s03-audit-')
    const records = join(dir, 'records.jsonl')
    writeFileSync(records, toJsonl(syntheticRecords(THREE_SITES)))
    const first = runCli(['audit-sheet', records, join(dir, 'a.csv'), '--seed', '7'])
    const second = runCli(['audit-sheet', records, join(dir, 'b.csv'), '--seed', '7'])
    runCli(['audit-sheet', records, join(dir, 'c.csv'), '--seed', '8'])
    expect([first.code, second.code]).toEqual([0, 0])
    expect(readFileSync(join(dir, 'a.csv'))).toEqual(readFileSync(join(dir, 'b.csv')))
    expect(readFileSync(join(dir, 'c.csv'), 'utf8')).not.toBe(readFileSync(join(dir, 'a.csv'), 'utf8'))
  })

  test.for([
    [4, 50],
    [55, 55],
  ])('with %i wrong-element ops, all of them are in the sheet, first (%i rows)', ([wrong, rows]) => {
    const records = syntheticRecords(THREE_SITES, [{verdict: 'wrong-element', count: wrong ?? 0}])
    const table = readRows(readSheet(records, 3))
    const wrongIds = records.filter((record) => record.verdict === 'wrong-element').map((record) => record.opId)
    expect(table).toHaveLength(rows ?? 0)
    expect(table.slice(0, wrong).map((row) => row[3])).toEqual(Array(wrong).fill('wrong-element'))
    expect(
      table
        .slice(0, wrong)
        .map((row) => row[0])
        .toSorted(),
    ).toEqual(wrongIds.toSorted())
  })

  test.for([
    [
      [30, 30, 30],
      [16, 17, 17],
    ],
    [
      [10, 60, 30],
      [10, 20, 20],
    ],
  ])('draws round-robin across sites: pools %j give per-site counts %j', ([sizes, counts]) => {
    const names = ['docs-c', 'news-b', 'shop-a']
    const specs = (sizes ?? []).map((count, index) => ({siteKey: names[index] ?? 'x', count}))
    const table = readRows(readSheet(syntheticRecords(specs), 11))
    const perSite = names.map((name) => table.filter((row) => row[1] === name).length)
    expect(table).toHaveLength(50)
    expect(perSite.toSorted((left, right) => left - right)).toEqual(counts)
    const firstLayer = table.slice(0, 3).map((row) => row[1])
    expect(new Set(firstLayer).size).toBe(3)
    expect(table.slice(3, 6).map((row) => row[1])).toEqual(firstLayer)
  })

  test('fewer than 50 eligible ops is UNDECIDED, and a missing or day-0-missing op is not eligible', () => {
    const ineligible = [
      {verdict: 'missing' as const, count: 10},
      {verdict: 'UNDECIDED: day0-missing' as const, count: 5},
    ]
    expect(buildAuditSheet(syntheticRecords([{siteKey: 'shop-a', count: 49}], ineligible), 1)).toEqual({
      kind: 'undecided',
      reason: 'UNDECIDED: 49 eligible',
    })
    expect(buildAuditSheet(syntheticRecords([{siteKey: 'shop-a', count: 50}], ineligible), 1).kind).toBe('sheet')
    const dir = tempDir('s03-audit-short-')
    const records = join(dir, 'records.jsonl')
    writeFileSync(records, toJsonl(syntheticRecords([{siteKey: 'shop-a', count: 49}], ineligible)))
    const outcome = runCli(['audit-sheet', records, join(dir, 'sheet.csv'), '--seed', '1'])
    expect(outcome.code).toBe(2)
    expect(outcome.stderr).toContain('UNDECIDED: 49 eligible')
    expect(existsSync(join(dir, 'sheet.csv'))).toBe(false)
  })

  test('the CSV has the seven contract columns, an empty auditorVerdict and quoted commas', () => {
    const records = syntheticRecords([{siteKey: 'shop-a', count: 50}]).map((record, index) =>
      index === 0 && record.day0.fingerprint !== null
        ? {...record, day0: {...record.day0, fingerprint: {...record.day0.fingerprint, text: 'Buy, "now"'}}}
        : record,
    )
    const csv = readSheet(records, 5)
    const lines = csv.trimEnd().split('\n')
    expect(lines[0]).toBe(AUDIT_COLUMNS.join(','))
    expect(AUDIT_COLUMNS).toEqual([
      'opId',
      'siteKey',
      'dayNStatus',
      'verdict',
      'day0Text',
      'dayNText',
      'auditorVerdict',
    ])
    expect(lines.slice(1).every((line) => line.endsWith(','))).toBe(true)
    expect(csv).toContain('"Buy, ""now"""')
  })
})
