import {join} from 'node:path'
import type {EngineFixtures} from '@conciv/backend-test-utils'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {runVariant, type VariantPrompt, type VariantRunResult} from '../../../src/s01/driver/run-variant.js'
import {kitEngines, type KitEngines, type ScriptedTurn} from './kit-engine.js'
import {OVERLAY_PACKAGE_DIR, PIN, PROMPTS, requireNaplBin, RUN_ID} from './variant-script.js'

export type ScriptedRun = {
  runDir: string
  root: string
  result: VariantRunResult
  kit: KitEngines
}

export type ScriptedRunOptions = {
  scripts: readonly (readonly ScriptedTurn[])[]
  prompts?: readonly VariantPrompt[]
  capturesDir?: string
}

export async function runScripted(
  createEngine: EngineFixtures['createEngine'],
  options: ScriptedRunOptions,
): Promise<ScriptedRun> {
  const root = tempDir('s01-driver-')
  const runDir = join(root, RUN_ID)
  const conducted: Promise<void>[] = []
  const kit = kitEngines(createEngine, options.scripts, conducted)
  const result = await runVariant({
    runDir,
    runId: RUN_ID,
    pin: PIN,
    variantId: 'vx',
    prompts: options.prompts ?? PROMPTS,
    workRoot: join(root, 'work'),
    overlayPackageDir: OVERLAY_PACKAGE_DIR,
    naplBin: requireNaplBin(),
    capturesDir: options.capturesDir,
    startEngine: kit.start,
  })
  await Promise.all(conducted)
  return {runDir, root, result, kit}
}
