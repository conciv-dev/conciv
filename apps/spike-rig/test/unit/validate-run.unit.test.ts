import {spawnSync} from 'node:child_process'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {describe, expect, test} from 'vitest'
import {z} from 'zod'
import {TURN_INDEX_MAX} from '../../src/s01/turn-log.js'
import {RESULT_SCHEMA_FILES, S01ResultSchema, validateRun} from '../../src/validate-run.js'

describe('the spike result schemas and the run validator', () => {
  const schemaDir = fileURLToPath(new URL('../../spikes/_schema/', import.meta.url))
  const cli = fileURLToPath(new URL('../../src/validate-run.ts', import.meta.url))
  const runId = '20261130T1200Z-fixture'
  const manifest = {
    v: 1,
    spike: 'S-04',
    sliceId: 'fixture',
    startedAt: '2026-11-30T12:00:00Z',
    endedAt: '2026-11-30T12:05:00Z',
    repoSha: 'abcdef1234567',
    node: 'v26.13.1',
    machine: {cpuModel: 'test cpu', cores: 4, memGb: 8},
    command: 'fixture',
  }
  const limits = {workspaces: 3, amendmentsPerWorkspace: 30, steps: 90, discardCases: 10}
  const undecided = {id: 'discard_cases_byte_equal', value: null, threshold: 10, pass: 'UNDECIDED'}

  function predicates(): Record<string, unknown>[] {
    return [
      {id: 'mapping_integrity_or_invalid_candidate_outcomes', value: 0, threshold: 0, pass: true},
      {id: 'untouched_ops_mapped_share', value: 1, threshold: 1, pass: true},
      {id: 'sections_matching_share', value: 0.97, threshold: 0.95, pass: true},
      {id: 'tsc_clean_steps', value: 90, threshold: 90, pass: true},
      {id: 'discard_cases_byte_equal', value: 10, threshold: 10, pass: true},
    ]
  }

  function result(extra: Record<string, unknown> = {}) {
    return {v: 1, spike: 'S-04', runId, exit: 'pass', limits, predicates: predicates(), ...extra}
  }

  function runDir(files: Record<string, unknown>): string {
    const dir = join(tempDir('validate-run-'), runId)
    mkdirSync(dir)
    for (const [name, content] of Object.entries(files)) writeFileSync(join(dir, name), JSON.stringify(content))
    return dir
  }

  function command(dir: string) {
    return spawnSync(process.execPath, [cli, dir], {encoding: 'utf8'})
  }

  test.for(Object.entries(RESULT_SCHEMA_FILES))(
    '%s is the JSON Schema of its zod source and compiles',
    ([file, schema]) => {
      const generated = z.toJSONSchema(schema, {target: 'draft-2020-12'})
      const onDisk: unknown = JSON.parse(readFileSync(join(schemaDir, file), 'utf8'))
      expect(onDisk).toEqual(generated)
      expect(() => z.fromJSONSchema(generated)).not.toThrow()
    },
  )

  test('S-01 thresholds are the numbers of the turn log and roster contracts', () => {
    const shape = S01ResultSchema.shape
    expect(shape.limits.shape.turnsPerVariant.value).toBe(TURN_INDEX_MAX)
    expect(shape.limits.shape.variantsPerPin.value).toBe(6)
    expect(shape.limits.shape.sites.value).toBe(12)
    expect(shape.limits.shape.firstCheckedAtMax.value).toBe(2)
    expect(shape.limits.shape.diffRatioMax.value).toBe(0.02)
    expect(shape.predicates.def.items.map((item) => item.shape.threshold.value)).toEqual([0.9, 0.9, 4, 0.8, 0.75, 5])
  })

  test('a valid run exits 0', () => {
    const dir = runDir({'manifest.json': manifest, 'result.json': result()})
    expect([validateRun(dir).ok, command(dir).status]).toEqual([true, 0])
  })

  test('an UNDECIDED predicate with exit UNDECIDED is valid', () => {
    const list = [...predicates().slice(0, 4), undecided]
    const dir = runDir({'manifest.json': manifest, 'result.json': result({exit: 'UNDECIDED', predicates: list})})
    expect(validateRun(dir)).toEqual({ok: true, errors: []})
  })

  test('a false predicate beside an UNDECIDED one gives exit fail', () => {
    const list = [
      ...predicates().slice(0, 3),
      {id: 'tsc_clean_steps', value: 80, threshold: 90, pass: false},
      undecided,
    ]
    const failed = runDir({'manifest.json': manifest, 'result.json': result({exit: 'fail', predicates: list})})
    const wrong = runDir({'manifest.json': manifest, 'result.json': result({exit: 'UNDECIDED', predicates: list})})
    expect([validateRun(failed).ok, validateRun(wrong).ok]).toEqual([true, false])
  })

  test('a run missing result.json exits non-zero', () => {
    const dir = runDir({'manifest.json': manifest})
    expect([validateRun(dir).ok, command(dir).status]).toEqual([false, 1])
  })

  test('a threshold that differs from the schema exits non-zero', () => {
    const list = predicates()
    list[2] = {id: 'sections_matching_share', value: 0.9, threshold: 0.9, pass: true}
    const dir = runDir({'manifest.json': manifest, 'result.json': result({predicates: list})})
    expect([validateRun(dir).ok, command(dir).status]).toEqual([false, 1])
  })

  test('an UNDECIDED predicate under exit pass is refused', () => {
    const list = [...predicates().slice(0, 4), undecided]
    const dir = runDir({'manifest.json': manifest, 'result.json': result({predicates: list})})
    expect(validateRun(dir).errors.join('\n')).toContain('exit is pass but its predicates give UNDECIDED')
  })

  test('a result whose runId is not the directory name is refused', () => {
    const dir = runDir({'manifest.json': manifest, 'result.json': result({runId: '20261130T1300Z-other'})})
    expect(validateRun(dir).ok).toBe(false)
  })

  test('a result of another spike than the manifest is refused', () => {
    const dir = runDir({'manifest.json': {...manifest, spike: 'S-02'}, 'result.json': result()})
    expect(validateRun(dir).ok).toBe(false)
  })

  test('without arguments the command exits 2', () => {
    expect(spawnSync(process.execPath, [cli], {encoding: 'utf8'}).status).toBe(2)
  })
})
