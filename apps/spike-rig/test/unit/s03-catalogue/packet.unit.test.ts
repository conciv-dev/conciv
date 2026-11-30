import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, test} from 'vitest'
import {parseCsv} from '../../../src/s03/catalogue/csv.js'
import {buildPacket, PACKET_COLUMNS} from '../../../src/s03/catalogue/packet.js'
import {FIXTURES, runCli} from '../../utils/s03-catalogue/cli.js'
import {row, verdict} from '../../utils/s03-catalogue/rows.js'

describe('the rater packet', () => {
  const grep = /\b(?:opus|sonnet|haiku|claude|pin|variant)\b/i

  function prepare(): {dir: string; catalogue: string; out: string} {
    const dir = tempDir('packet-')
    const catalogue = join(dir, 'c.jsonl')
    expect(runCli(['intake', join(FIXTURES, 'catalogue.csv'), catalogue]).status).toBe(0)
    return {dir, catalogue, out: join(dir, 'packet')}
  }

  test('the CLI writes the packet CSV with two raters columns, copies the images and passes the leak grep', () => {
    const {catalogue, out} = prepare()
    const run = runCli(['packet', catalogue, join(FIXTURES, 'verdicts.jsonl'), join(FIXTURES, 'images'), out])
    expect(run.status).toBe(0)
    const text = readFileSync(join(out, 'packet.csv'), 'utf8')
    expect(text.split('\n').filter((line) => grep.test(line))).toHaveLength(0)
    const parsed = parseCsv(text)
    const [header, first, ...rest] = parsed.ok ? parsed.records : []
    expect(header).toEqual(PACKET_COLUMNS)
    expect(header).toEqual(
      expect.arrayContaining([
        'rater1_visuallyCorrect',
        'rater1_guardWarranted',
        'rater2_visuallyCorrect',
        'rater2_guardWarranted',
      ]),
    )
    expect(first?.slice(0, 6)).toEqual([
      'r001',
      'fixture-news',
      'Make the total price on the order summary bigger',
      'images/r001-before.png',
      'images/r001-after.png',
      'block',
    ])
    expect([first?.slice(6), rest.length]).toEqual([['', '', '', ''], 31])
    expect(existsSync(join(out, 'images', 'r032-after.png'))).toBe(true)
  })

  test('a filled packet is never overwritten', () => {
    const {catalogue, out} = prepare()
    const args = ['packet', catalogue, join(FIXTURES, 'verdicts.jsonl'), join(FIXTURES, 'images'), out]
    expect(runCli(args).status).toBe(0)
    writeFileSync(join(out, 'packet.csv'), 'filled by raters')
    expect([runCli(args).status, readFileSync(join(out, 'packet.csv'), 'utf8')]).toEqual([1, 'filled by raters'])
  })

  test.for([
    ['pin', 'Pin the header to the top'],
    ['variant', 'Use the variant B layout'],
    ['claude', 'Ask Claude to change it'],
  ] as const)('a request text with "%s" matches the leak pattern, so no packet is written', ([, text]) => {
    const dir = tempDir('packet-leak-')
    mkdirSync(join(dir, 'images'))
    writeFileSync(join(dir, 'images', 'r001-before.png'), 'x')
    writeFileSync(join(dir, 'images', 'r001-after.png'), 'x')
    const result = buildPacket({rows: [row(1, {text})], records: [verdict(1, 'allow')], imagesIn: join(dir, 'images')})
    expect(result).toEqual({ok: false, errors: ['packet.csv line 2 matches the leak pattern']})
  })

  test.for([
    ['typing', 'Fix the typing indicator'],
    ['shopping', 'Hide the shopping banner'],
    ['spinner', 'Remove the loading spinner'],
  ] as const)('a request text with "%s" only inside a word is written to the packet', ([, text]) => {
    const dir = tempDir('packet-word-')
    mkdirSync(join(dir, 'images'))
    writeFileSync(join(dir, 'images', 'r001-before.png'), 'x')
    writeFileSync(join(dir, 'images', 'r001-after.png'), 'x')
    const result = buildPacket({rows: [row(1, {text})], records: [verdict(1, 'allow')], imagesIn: join(dir, 'images')})
    expect(result.ok).toBe(true)
  })

  test('a missing verdict or a missing image refuses the packet', () => {
    const dir = tempDir('packet-missing-')
    const noVerdict = buildPacket({rows: [row(1)], records: [], imagesIn: dir})
    expect(noVerdict).toEqual({
      ok: false,
      errors: ['UNDECIDED: missing-verdict r001', 'missing image r001-before.png', 'missing image r001-after.png'],
    })
  })
})
