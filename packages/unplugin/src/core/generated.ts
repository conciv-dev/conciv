import {existsSync, mkdirSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {log} from 'evlog'
import {concivStateDir} from '@conciv/home/state-dir'

const STATE_GITIGNORE = ['*', '!.gitignore', '!settings/', '!settings/**', ''].join('\n')

function createStateDirNow(stateDir: string): void {
  mkdirSync(stateDir, {recursive: true})
  const ignoreFile = join(stateDir, '.gitignore')
  if (existsSync(ignoreFile)) return
  try {
    writeFileSync(ignoreFile, STATE_GITIGNORE, {flag: 'wx'})
  } catch (error) {
    log.error({message: 'could not write the state folder ignore file', action: 'unplugin', path: ignoreFile, error})
  }
}

export function writeGeneratedFile(input: {readonly root: string; readonly name: string; readonly source: string}): {
  readonly path: string
  readonly error?: unknown
} {
  const stateDir = concivStateDir(input.root)
  const path = join(stateDir, input.name)
  try {
    createStateDirNow(stateDir)
    writeFileSync(path, input.source, 'utf8')
  } catch (error) {
    return {path, error}
  }
  return {path}
}
