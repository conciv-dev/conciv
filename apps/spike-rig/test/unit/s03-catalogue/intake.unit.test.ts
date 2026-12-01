import {existsSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, test} from 'vitest'
import {intakeCsv} from '../../../src/s03/catalogue/intake.js'
import {CatalogueRowSchema} from '../../../src/s03/catalogue/schema.js'
import {FIXTURES, runCli} from '../../utils/s03-catalogue/cli.js'

describe('the catalogue intake CLI', () => {
  const header = 'requestId,siteKey,text,sensitive,sensitiveKind,source'
  const good = ['r001,shop-a,Make it bigger,false,,fixture', 'r002,shop-a,Hide the total price,true,price,interview']

  test('a valid CSV gives one valid JSONL object per request', () => {
    const out = join(tempDir('intake-'), 'catalogue.jsonl')
    const run = runCli(['intake', join(FIXTURES, 'catalogue.csv'), out])
    expect(run.status).toBe(0)
    const rows = readFileSync(out, 'utf8')
      .trimEnd()
      .split('\n')
      .map((line) => CatalogueRowSchema.parse(JSON.parse(line)))
    expect(rows).toHaveLength(32)
    expect(rows.filter((entry) => entry.sensitive)).toHaveLength(12)
    expect(rows[1]?.text).toBe('Hide the "Add to cart" price, then show it in bold')
  })

  test.for([
    ['a duplicate requestId', [header, ...good, 'r001,shop-b,Again,false,,fixture']],
    ['an id without three digits', [header, 'r1,shop-a,Short id,false,,fixture']],
    ['an id with a capital letter', [header, 'R001,shop-a,Capital id,false,,fixture']],
    ['an id with four digits', [header, 'r0001,shop-a,Long id,false,,fixture']],
    ['a missing siteKey column', ['requestId,text,sensitive,sensitiveKind,source', 'r001,Text,false,,fixture']],
    ['a missing sensitiveKind column', ['requestId,siteKey,text,sensitive,source', 'r001,a,Text,false,fixture']],
    ['sensitive true without a sensitiveKind', [header, 'r001,shop-a,Hide the total,true,,fixture']],
    ['a sensitiveKind on a row that is not sensitive', [header, 'r001,shop-a,Make it bigger,false,price,fixture']],
    ['a sensitiveKind outside the list', [header, 'r001,shop-a,Hide it,true,secret,fixture']],
    ['a siteKey with a capital letter', [header, 'r001,Shop-A,Text,false,,fixture']],
    ['a source outside the list', [header, 'r001,shop-a,Text,false,,survey']],
    ['an empty text', [header, 'r001,shop-a, ,false,,fixture']],
    ['a column that is not in the catalogue', [`${header},note`, 'r001,shop-a,Text,false,,fixture,x']],
    ['a row with a missing field', [header, 'r001,shop-a,Text,false']],
    ['a header and no rows', [header]],
  ] as const)('%s exits non-zero and writes no output file', ([, lines]) => {
    const dir = tempDir('intake-refuse-')
    const csv = join(dir, 'in.csv')
    const out = join(dir, 'out.jsonl')
    writeFileSync(csv, `${lines.join('\n')}\n`)
    const run = runCli(['intake', csv, out])
    expect([run.status, existsSync(out), run.stderr === '']).toEqual([1, false, false])
  })

  test('quoted fields keep commas, doubled quotes and line breaks, and a BOM and CRLF are accepted', () => {
    const csv = `﻿${header}\r\nr001,shop-a,"Say ""hi"", then\nleave",false,,dogfood\r\n`
    const result = intakeCsv(csv)
    expect(result.ok ? result.rows.map((entry) => entry.text) : result.errors).toEqual(['Say "hi", then\nleave'])
    expect(runCli(['intake']).status).toBe(2)
  })
})
