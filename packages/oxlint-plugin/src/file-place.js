import {existsSync} from 'node:fs'
import {dirname, join, relative} from 'node:path'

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
