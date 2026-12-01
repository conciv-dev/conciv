import {existsSync} from 'node:fs'

export function requireNaplBin(env: NodeJS.ProcessEnv = process.env): string {
  const bin = env.NAPL_BIN
  if (bin === undefined || bin === '' || !existsSync(bin)) {
    throw new Error(`NAPL_BIN missing: set it to the absolute path of a built napl binary (got ${bin ?? 'nothing'})`)
  }
  return bin
}
