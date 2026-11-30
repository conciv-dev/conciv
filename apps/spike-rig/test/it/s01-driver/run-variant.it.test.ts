import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {describe, expect} from 'vitest'
import {test} from '@conciv/backend-test-utils'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {runS01Driver} from '../../../src/s01/driver/cli.js'
import {DriverLineSchema, isCanonicalToolName} from '../../../src/s01/driver/records.js'
import {runVariant} from '../../../src/s01/driver/run-variant.js'
import {kitEngines} from '../../utils/s01-driver/kit-engine.js'
import {silentIo} from '../../utils/s01-driver/io.js'
import {
  OVERLAY_PACKAGE_DIR,
  PIN,
  PROMPTS,
  REBASE_TURNS,
  REGENERATED_OVERLAY,
  requireNaplBin,
  RUN_ID,
  SITE,
  VARIANT_TURNS,
} from '../../utils/s01-driver/variant-script.js'

describe('the S-01 driver runs a Variant through the engine', () => {
  test('keeps, discards and keeps three scripted turns, then rebases the Site', async ({createEngine}) => {
    const root = tempDir('s01-driver-')
    const runDir = join(root, RUN_ID)
    const conducted: Promise<void>[] = []
    const kit = kitEngines(createEngine, [VARIANT_TURNS, REBASE_TURNS], conducted)

    const result = await runVariant({
      runDir,
      runId: RUN_ID,
      pin: PIN,
      variantId: 'vx',
      prompts: PROMPTS,
      workRoot: join(root, 'work'),
      overlayPackageDir: OVERLAY_PACKAGE_DIR,
      naplBin: requireNaplBin(),
      startEngine: kit.start,
    })
    await Promise.all(conducted)
    const requests = (await Promise.all(kit.engines.map((engine) => engine.requests()))).flat()

    const heads = result.turns.flatMap((turn) => [turn.headBefore, turn.headAfter])
    const [start, afterFirst] = heads
    const end = heads.at(-1)
    expect(result.turns.map((turn) => turn.kept)).toEqual([true, false, true])
    expect(result.turns.map((turn) => turn.specRecord.firstCheckedAt)).toEqual([1, null, 1])
    expect(heads).toEqual([start, afterFirst, afterFirst, afterFirst, afterFirst, end])
    expect(new Set([start, afterFirst, end]).size).toBe(3)
    expect(result.rebases).toEqual([
      expect.objectContaining({kind: 'rebase', siteKey: SITE, sourceHead: end, ok: true}),
    ])

    const vxDir = join(runDir, PIN, 'vx')
    const lines = readFileSync(join(runDir, PIN, 'vx.jsonl'), 'utf8')
      .trim()
      .split('\n')
    const parsed = lines.map((line) => DriverLineSchema.parse(JSON.parse(line)))
    expect(parsed.map((line) => line.kind)).toEqual(['turn', 'turn', 'turn', 'rebase'])
    expect(parsed.flatMap((line) => (line.kind === 'turn' ? line.toolCalls : [])).map((call) => call.name)).toEqual([
      'overlay_preview',
      'spec_record',
      'overlay_preview',
      'spec_record',
      'overlay_preview',
      'spec_record',
    ])
    expect(
      parsed.every((line) => line.kind !== 'turn' || line.toolCalls.every((call) => isCanonicalToolName(call.name))),
    ).toBe(true)
    expect(readFileSync(join(vxDir, 'turn-00', 'variant.napl'), 'utf8')).toContain(`# Variant for ${SITE}`)
    expect(readFileSync(join(vxDir, 'turn-02', 'variant.napl'), 'utf8')).toContain('Hide the footer.')
    expect(readFileSync(join(vxDir, 'head', 'variant.napl'), 'utf8')).not.toContain('Hide the footer.')
    expect(readFileSync(join(vxDir, 'rebase', SITE, 'overlay.ts'), 'utf8')).toBe(REGENERATED_OVERLAY)
    expect(await runS01Driver(['check', runDir], silentIo())).toBe(0)
    expect(requests.length).toBeGreaterThan(0)
    expect(requests.map((request) => request.model)).toEqual(requests.map(() => PIN))
  })
})
