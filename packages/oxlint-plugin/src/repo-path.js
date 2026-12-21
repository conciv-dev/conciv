import {relative, sep} from 'node:path'

export function repoPath(context) {
  return relative(context.cwd, context.filename).split(sep).join('/')
}
