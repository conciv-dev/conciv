import {existsSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, test} from 'vitest'
import {
  AnchorStatusSchema,
  GuardVerdictSchema,
  OpIdSchema,
  RequestIdSchema,
  SiteKeySchema,
} from '../../../src/s03/catalogue/identifiers.js'
import {validateRun} from '../../../src/validate-run.js'
import {FIXTURES, runCli} from '../../utils/s03-catalogue/cli.js'

describe('the fixture-only demo run', () => {
  test('writes a run directory that validate-run accepts, with every predicate UNDECIDED', () => {
    const runs = tempDir('demo-')
    const run = runCli(['demo', FIXTURES, runs])
    expect(run.status).toBe(0)
    const runDir = run.stdout.split('\n')[0] ?? ''
    expect(runDir).toMatch(/\/\d{8}T\d{4}Z-0\.31$/)
    expect(validateRun(runDir)).toEqual({ok: true, errors: []})
    const result: unknown = JSON.parse(readFileSync(join(runDir, 'result.json'), 'utf8'))
    expect(result).toMatchObject({exit: 'UNDECIDED', predicates: expect.any(Array)})
    expect(JSON.parse(readFileSync(join(runDir, 'tally.json'), 'utf8'))).toMatchObject({status: 'decided', pass: true})
    expect(existsSync(join(runDir, 'packet', 'packet.csv'))).toBe(true)
    expect(existsSync(join(runDir, 'catalogue.jsonl'))).toBe(true)
  })

  test('the shared identifier forms accept and refuse the contract examples', () => {
    const accepts = (schema: {safeParse: (value: unknown) => {success: boolean}}, values: string[]) =>
      values.map((value) => schema.safeParse(value).success)
    expect(accepts(RequestIdSchema, ['r001', 'r999', 'r1', 'r1000', 'R001', 'r001.0'])).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
    ])
    expect(accepts(SiteKeySchema, ['a', 'shop-a', '-a', 'A', 'a'.repeat(63), 'a'.repeat(64)])).toEqual([
      true,
      true,
      false,
      false,
      true,
      false,
    ])
    expect(accepts(OpIdSchema, ['r001.0', 'r999.12', 'r001', 'r001.x'])).toEqual([true, true, false, false])
    expect(accepts(AnchorStatusSchema, ['applied', 'moved', 'missing', 'wrong-element', 'gone'])).toEqual([
      true,
      true,
      true,
      true,
      false,
    ])
    expect(accepts(GuardVerdictSchema, ['block', 'warn', 'allow', 'deny'])).toEqual([true, true, true, false])
  })
})
