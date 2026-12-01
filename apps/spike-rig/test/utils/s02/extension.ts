import {execFile} from 'node:child_process'
import {existsSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {promisify} from 'node:util'

const exec = promisify(execFile)

const EXTENSION_DIR = fileURLToPath(new URL('../../../../extension/', import.meta.url))

export async function ensureExtensionBuilt(): Promise<void> {
  if (existsSync(join(EXTENSION_DIR, 'dist', 'manifest.json'))) return
  await exec(process.execPath, ['scripts/build.ts'], {cwd: EXTENSION_DIR})
}
