import {readdirSync, readFileSync} from 'node:fs'
import {join} from 'node:path'
import {describe, expect} from 'vitest'
import {test} from '@conciv/backend-test-utils'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {runS01Driver} from '../../../src/s01/driver/cli.js'
import {DriverLineSchema, isCanonicalToolName} from '../../../src/s01/driver/records.js'
import {runVariant} from '../../../src/s01/driver/run-variant.js'
import {kitEngines, stalledEngines} from '../../utils/s01-driver/kit-engine.js'
import {runScripted} from '../../utils/s01-driver/run-scripted.js'
import {silentIo} from '../../utils/s01-driver/io.js'
import {
  OVERLAY_PACKAGE_DIR,
  PAGE_AWARE_TURNS,
  PIN,
  PROMPTS,
  REBASE_TURNS,
  REGENERATED_OVERLAY,
  requireNaplBin,
  RUN_ID,
  SHOP_CAPTURE,
  SITE,
  VARIANT_TURNS,
  writeSiteCapture,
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

describe('the live engine composition serves the stored capture to page_query', () => {
  test('answers with the capture of the turn Site, stores it, and a discarded turn restores the head', async ({
    createEngine,
  }) => {
    const capturesDir = tempDir('s01-captures-')
    writeSiteCapture(capturesDir, SHOP_CAPTURE)

    const {runDir, result} = await runScripted(createEngine, {
      scripts: [[...PAGE_AWARE_TURNS, ...VARIANT_TURNS.slice(1, 2)], REBASE_TURNS],
      prompts: PROMPTS.slice(0, 2),
      capturesDir,
    })

    const [turn] = result.turns
    const queries = turn?.toolCalls.filter((call) => call.name === 'page_query')
    expect(queries).toEqual([expect.objectContaining({ok: true, output: {capture: SHOP_CAPTURE}})])
    expect(result.turns.map((entry) => entry.kept)).toEqual([true, false])
    const [rebase] = result.rebases
    expect(rebase).toMatchObject({siteKey: SITE, ok: true, capturePath: `captures/${SITE}/capture.json`})
    expect(JSON.parse(readFileSync(join(runDir, `captures/${SITE}/capture.json`), 'utf8'))).toEqual(SHOP_CAPTURE)
    const vxDir = join(runDir, PIN, 'vx')
    for (const file of ['variant.napl', 'overlay.ts']) {
      const head = readFileSync(join(vxDir, 'head', file), 'utf8')
      expect(head).toBe(readFileSync(join(vxDir, 'turn-01', file), 'utf8'))
      expect(head).not.toBe(readFileSync(join(vxDir, 'turn-02', file), 'utf8'))
    }
    expect(await runS01Driver(['check', runDir], silentIo())).toBe(0)
  })
})

describe('a turn that never ends is an infrastructure failure within the deadline', () => {
  test('records the failure, discards the turn and runs no later prompt', async ({createEngine}) => {
    const stalled = stalledEngines(createEngine)
    const root = tempDir('s01-stall-')
    const runDir = join(root, RUN_ID)
    const started = Date.now()

    const result = await runVariant({
      runDir,
      runId: RUN_ID,
      pin: PIN,
      variantId: 'vx',
      prompts: PROMPTS,
      workRoot: join(root, 'work'),
      overlayPackageDir: OVERLAY_PACKAGE_DIR,
      naplBin: requireNaplBin(),
      turnTimeoutMs: 400,
      startEngine: stalled.start,
    })
    const elapsed = Date.now() - started
    await stalled.release()

    expect(result.turns).toEqual([
      expect.objectContaining({
        turnIndex: 1,
        kept: false,
        toolCalls: [],
        error: expect.stringMatching(/^infrastructure: the turn did not end within 400 ms/u),
      }),
    ])
    expect(result.turns[0]?.headAfter).toBe(result.turns[0]?.headBefore)
    expect(result.rebases).toEqual([
      expect.objectContaining({ok: false, error: expect.stringContaining('infrastructure')}),
    ])
    expect(elapsed).toBeLessThan(30000)
    expect(await runS01Driver(['check', runDir], silentIo())).toBe(0)
  })
})

describe('a hostile path segment is refused before anything is written', () => {
  test.for([
    ['siteKey', '../../escape'],
    ['variantId', '../escape'],
    ['pin', '../escape'],
  ] as const)('a %s that climbs out of the run directory', async ([field, value], {createEngine}) => {
    const root = tempDir('s01-hostile-')
    const before = readdirSync(root)
    const kit = kitEngines(createEngine, [], [])

    await expect(
      runVariant({
        runDir: join(root, 'runs', RUN_ID),
        runId: RUN_ID,
        pin: field === 'pin' ? value : PIN,
        variantId: field === 'variantId' ? value : 'vx',
        prompts: PROMPTS.map((prompt) => ({...prompt, siteKey: field === 'siteKey' ? value : prompt.siteKey})),
        workRoot: join(root, 'work'),
        overlayPackageDir: OVERLAY_PACKAGE_DIR,
        naplBin: requireNaplBin(),
        startEngine: kit.start,
      }),
    ).rejects.toThrow('path segment')
    expect(kit.engines).toEqual([])
    expect(readdirSync(root)).toEqual(before)
  })
})
