import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, test} from 'vitest'
import {readSiteOps} from '../../../src/s03/anchors/reresolve.js'
import {
  summarise,
  verdictFor,
  type ReresolveRecord,
  type Resolution,
  type Verdict,
} from '../../../src/s03/anchors/records.js'
import {fixture, readRecords, runCli} from '../../utils/s03-anchors/cli.js'
import {BEFORE, GONE, resolved, seen} from '../../utils/s03-anchors/records.js'

describe('the anchor verdict', () => {
  test.for<[string, Resolution, Resolution, string]>([
    ['unchanged', resolved('applied', BEFORE), resolved('applied', BEFORE), 'applied'],
    [
      'moved, same tag and text, new path',
      resolved('applied', BEFORE),
      resolved('moved', seen('li', 'Item 03 Buy 03', 'body > ul > li:nth-of-type(4)')),
      'moved',
    ],
    [
      'moved, text edited, same path',
      resolved('applied', BEFORE),
      resolved('moved', seen('li', 'Item 3', 'body > ul > li:nth-of-type(3)')),
      'moved',
    ],
    [
      'applied but a different tag, text and path',
      resolved('applied', BEFORE),
      resolved('applied', seen('span', 'Free', 'body > footer > span:nth-of-type(1)')),
      'wrong-element',
    ],
    [
      'a different tag and path with the same text',
      resolved('applied', BEFORE),
      resolved('moved', seen('p', 'Item 03 Buy 03', 'body > p:nth-of-type(1)')),
      'wrong-element',
    ],
    ['removed on day N', resolved('applied', BEFORE), GONE, 'missing'],
    ['missing on day 0', GONE, resolved('applied', BEFORE), 'UNDECIDED: day0-missing'],
  ])('%s gives %s', ([, day0, dayN, verdict]) => {
    expect(verdictFor(day0, dayN)).toBe(verdict)
  })

  test('appliedOrMovedShare and wrongElementCount equal hand-computed values', () => {
    const verdicts: Verdict[] = [
      'applied',
      'applied',
      'applied',
      'applied',
      'moved',
      'moved',
      'missing',
      'wrong-element',
      'UNDECIDED: day0-missing',
      'UNDECIDED: day0-missing',
    ]
    const wrongAfter = resolved('applied', seen('span', 'Free', 'body > footer > span:nth-of-type(1)'))
    const records: ReresolveRecord[] = verdicts.map((verdict, index) => {
      const status = verdict === 'moved' ? 'moved' : 'applied'
      const day0 = verdict === 'UNDECIDED: day0-missing' ? GONE : resolved('applied', BEFORE)
      const dayN = verdict === 'missing' ? GONE : verdict === 'wrong-element' ? wrongAfter : resolved(status, BEFORE)
      return {opId: `r001.${index}`, siteKey: 'shop-a', day0, dayN, verdict: verdictFor(day0, dayN)}
    })
    expect(records.map((record) => record.verdict)).toEqual(verdicts)
    expect(summarise(records)).toMatchObject({
      eligible: 8,
      undecided: 2,
      wrongElementCount: 1,
      appliedOrMovedShare: 6 / 8,
    })
  })
})

describe('the re-resolve tool on two synthetic DOM versions of one fixture page', () => {
  test('resolves day 0 from the stored page and day N from a fresh load, through the CLI', async () => {
    const dir = tempDir('s03-reresolve-')
    const mhtml = join(dir, 'shop-a.mhtml')
    const records = join(dir, 'records.jsonl')
    expect(runCli(['snapshot', fixture('shop-a', 'day0.html'), mhtml]).code).toBe(0)
    const outcome = runCli([
      'reresolve',
      '--ops',
      fixture('shop-a', 'ops.json'),
      '--day0',
      mhtml,
      '--dayN',
      fixture('shop-a', 'dayN.html'),
      '--out',
      records,
    ])
    expect(outcome.code).toBe(0)
    expect(JSON.parse(outcome.stdout)).toMatchObject({
      eligible: 21,
      undecided: 1,
      applied: 14,
      moved: 5,
      missing: 1,
      wrongElementCount: 1,
      appliedOrMovedShare: 19 / 21,
    })
    const site = await readSiteOps(fixture('shop-a', 'ops.json'))
    const notes = new Map(site.ops.map((op) => [op.opId, op.note]))
    const expected: Record<string, string> = {
      unchanged: 'applied',
      alt: 'moved',
      fingerprint: 'moved',
      removed: 'missing',
      'wrong-element': 'wrong-element',
      'day0-missing': 'UNDECIDED: day0-missing',
    }
    const got = readRecords(records).map((record) => [notes.get(record.opId), record.verdict])
    expect(got.filter(([note, verdict]) => expected[note ?? ''] !== verdict)).toEqual([])
    expect(
      readRecords(records)
        .filter((record) => record.verdict === 'wrong-element')
        .map((record) => record.opId),
    ).toEqual(['r011.0'])
  })
})
