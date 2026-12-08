import type {PlainLog} from '@internal/log'
import {access, mkdir, rm, symlink} from 'node:fs/promises'
import {join, delimiter} from 'node:path'
import {createConcivStateDir} from '@conciv/home/state-dir'
import {fileURLToPath} from 'node:url'

async function linkConcivBin(binDir: string): Promise<void> {
  const target = fileURLToPath(import.meta.resolve('@conciv/cli/bin'))
  await access(target)
  const shim = join(binDir, 'conciv')
  await rm(shim, {force: true})
  await symlink(target, shim)
}

export async function installConcivBinShim(stateDir: string, log: PlainLog): Promise<string> {
  const binDir = join(stateDir, 'bin')
  try {
    await createConcivStateDir(stateDir)
    await mkdir(binDir, {recursive: true})
    await linkConcivBin(binDir)
  } catch (error) {
    log.error('could not link the conciv command', {action: 'unplugin', path: binDir, cause: error})
  }
  return `${binDir}${delimiter}${process.env.PATH ?? ''}`
}
