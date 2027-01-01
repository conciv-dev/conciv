import {existsSync} from 'node:fs'
import {dirname, join, relative} from 'node:path'

const SCRIPT_FILE = /\.[jt]sx?$/
const TEST_SUFFIX = /\.(?:test|spec)\.[jt]sx?$/
const TEST_DIRECTORY = /(?:^|[\\/])test[\\/]/
const LINE_TERMINATORS = ['\n', '\r', '\u2028', '\u2029']

function forwardSlashes(path) {
  return path.split('\\').join('/')
}

export function repoPath(context, path = context.filename) {
  return forwardSlashes(relative(context.cwd, path))
}

export function nearestPackage(filename) {
  const parent = dirname(filename)
  if (existsSync(join(parent, 'package.json'))) return parent
  if (parent === dirname(parent)) return undefined
  return nearestPackage(parent)
}

export function packageFile(packageDirectory, filename) {
  return forwardSlashes(relative(packageDirectory, filename))
}

function readLastLine(filename) {
  return filename.slice(Math.max(0, ...LINE_TERMINATORS.map((terminator) => filename.lastIndexOf(terminator))))
}

export function isTestFile(filename) {
  return TEST_SUFFIX.test(filename) || (SCRIPT_FILE.test(filename) && TEST_DIRECTORY.test(readLastLine(filename)))
}
