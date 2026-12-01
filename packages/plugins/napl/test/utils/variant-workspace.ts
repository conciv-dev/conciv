import {createHash} from 'node:crypto'
import {execFile} from 'node:child_process'
import {readdir, readFile, writeFile} from 'node:fs/promises'
import {join, relative} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'
import {tempDir} from '@internal/vitest-config/temp-dir'
import {createNaplDriver, type NaplDriver} from '../../src/driver.js'
import {createVariantWorkspace, type VariantWorkspace} from '../../src/workspace.js'
import {requireNaplBin} from './napl-bin.js'

const run = promisify(execFile)
const OVERLAY_PACKAGE_DIR = fileURLToPath(new URL('../../../../overlay', import.meta.url))
const GRAB_CAPTURE_SOURCE = fileURLToPath(new URL('../../../../grab/src/capture/capture.ts', import.meta.url))
const TSC = fileURLToPath(new URL('../../node_modules/typescript/bin/tsc', import.meta.url))

export type TestWorkspace = VariantWorkspace & {napl: NaplDriver; bin: string}

export async function makeVariantWorkspace(variantId = 'v1', siteKey = 'fixture.test'): Promise<TestWorkspace> {
  const bin = requireNaplBin()
  const driver = (cwd: string) => createNaplDriver({bin, cwd})
  const workspace = await createVariantWorkspace({
    root: tempDir('variants-'),
    variantId,
    siteKey,
    driver,
    overlayPackageDir: OVERLAY_PACKAGE_DIR,
  })
  return {...workspace, napl: driver(workspace.dir), bin}
}

export async function typecheck(dir: string): Promise<{exitCode: number; output: string}> {
  const project = join(tempDir('tsc-'), 'tsconfig.json')
  await writeFile(
    project,
    JSON.stringify({
      extends: join(dir, 'tsconfig.json'),
      compilerOptions: {paths: {'@conciv/grab/capture': [GRAB_CAPTURE_SOURCE]}},
    }),
  )
  const outcome = await run(process.execPath, [TSC, '--noEmit', '-p', project]).then(
    (done) => ({exitCode: 0, output: done.stdout + done.stderr}),
    (failed: {code?: number; stdout?: string; stderr?: string}) => ({
      exitCode: failed.code ?? 1,
      output: `${failed.stdout ?? ''}${failed.stderr ?? ''}`,
    }),
  )
  return outcome
}

async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, {withFileTypes: true})
  const nested = await Promise.all(
    entries.map((entry) => (entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)])),
  )
  return nested.flat().toSorted()
}

export async function fingerprint(
  dir: string,
  skip: readonly string[] = ['.napl-tmp', 'node_modules'],
): Promise<string> {
  const files = (await listFiles(dir)).filter((file) => !skip.some((name) => relative(dir, file).startsWith(name)))
  const hash = createHash('sha256')
  for (const file of files) hash.update(relative(dir, file)).update(await readFile(file))
  return hash.digest('hex')
}
