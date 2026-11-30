import {existsSync, readdirSync, rmSync, writeFileSync} from 'node:fs'
import {join} from 'node:path'

export const SCORE_DIR = 'score'
export const RESULT_FILE = 'result.json'
const SCORE_FILE = 'score.json'
const JSONL = '.jsonl'

function listFiles(dir: string): string[] {
  return readdirSync(dir, {withFileTypes: true}).flatMap((entry) =>
    entry.isDirectory() ? listFiles(join(dir, entry.name)) : [join(dir, entry.name)],
  )
}

function holdsLogs(scoreDir: string): boolean {
  return readdirSync(scoreDir).some((name) => name.endsWith(JSONL))
}

function removeFile(path: string): string | undefined {
  try {
    rmSync(path, {force: true})
    return undefined
  } catch (error) {
    writeFileSync(path, '')
    return error instanceof Error ? error.message : String(error)
  }
}

export function clearVerdicts(runDir: string): void {
  const scoreDir = join(runDir, SCORE_DIR)
  const files = existsSync(scoreDir) && !holdsLogs(scoreDir) ? listFiles(scoreDir) : []
  const ordered = [
    join(runDir, RESULT_FILE),
    ...files.filter((path) => path.endsWith(SCORE_FILE)),
    ...files.filter((path) => !path.endsWith(SCORE_FILE)),
  ]
  const failures = ordered.flatMap((path) => removeFile(path) ?? [])
  if (failures.length > 0) throw new Error(`cannot clear an earlier verdict: ${failures[0]}`)
  if (existsSync(scoreDir) && !holdsLogs(scoreDir)) rmSync(scoreDir, {recursive: true, force: true})
}
