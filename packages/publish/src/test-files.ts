import {execFileSync} from 'node:child_process'
import {relative} from 'node:path'

const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/
const FIXTURE_SEGMENT = /(^|\/)fixtures\//
const LS_FILES_BUFFER_BYTES = 50_000_000

export function trackedTestFiles(cwd: string): string[] {
  const stdout = execFileSync('git', ['ls-files', '-z'], {
    cwd,
    encoding: 'utf8',
    maxBuffer: LS_FILES_BUFFER_BYTES,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  return stdout.split('\0').filter((path) => TEST_FILE.test(path) && !FIXTURE_SEGMENT.test(path))
}

export function testFileCounts(rootDir: string, packages: {name: string; dir: string}[]): Record<string, number> {
  const owners = packages
    .map((entry) => ({name: entry.name, prefix: `${relative(rootDir, entry.dir)}/`}))
    .toSorted((a, b) => b.prefix.length - a.prefix.length)
  const counts: Record<string, number> = {}
  for (const path of trackedTestFiles(rootDir)) {
    const owner = owners.find((entry) => path.startsWith(entry.prefix))
    if (owner === undefined) continue
    counts[owner.name] = (counts[owner.name] ?? 0) + 1
  }
  return counts
}
