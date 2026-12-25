import {causeFrom, engineErrors} from '@conciv/errors'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {Effect, FileSystem} from 'effect'
import {Log} from '@internal/log'
import {dirname, join, resolve} from 'node:path'
import {z} from 'zod'
import type {Project} from '@conciv/protocol'

export type ProjectDeps = {readonly root: string; readonly instructions: string | null}

const PackageNameSchema = z.object({name: z.string()})

const AbsentFileSchema = z.object({code: z.enum(['ENOENT', 'ENOTDIR', 'EISDIR'])})

const HEAD_REF = 'ref: refs/heads/'

const BranchSchema = z
  .string()
  .trim()
  .startsWith(HEAD_REF)
  .transform((head) => head.slice(HEAD_REF.length))

const GITDIR = 'gitdir: '

const GitdirSchema = z
  .string()
  .trim()
  .startsWith(GITDIR)
  .transform((line) => line.slice(GITDIR.length))

export const readProject = Effect.fn('core.project.read')(function* (deps: ProjectDeps) {
  const [name, branch] = yield* Effect.all([projectName(deps.root), gitBranch(deps.root)], {concurrency: 'unbounded'})
  return {name, root: deps.root, branch, instructions: deps.instructions} satisfies Project
}, Effect.provide(NodeFileSystem.layer))

const readText = Effect.fn('core.project.readText')(function* (path: string) {
  const fs = yield* FileSystem.FileSystem
  return yield* fs.readFileString(path).pipe(
    Effect.catchIf(
      (error) => AbsentFileSchema.safeParse(error.reason.cause).success,
      () => Effect.succeed(null),
    ),
    Effect.mapError((error) =>
      ((cause: unknown) => engineErrors.PROJECT_READ_FAILED(causeFrom(cause)))(error.reason.cause ?? error),
    ),
  )
})

const projectName = Effect.fn('core.project.name')(function* (root: string) {
  const text = yield* readText(join(root, 'package.json'))
  if (text === null) return null
  return yield* Effect.try({
    try: () => PackageNameSchema.safeParse(JSON.parse(text)).data?.name ?? null,
    catch: (cause: unknown) => engineErrors.PROJECT_PARSE_FAILED(causeFrom(cause)),
  }).pipe(
    Effect.catch((cause) =>
      Log.warn('The project package file could not be parsed, omitting its name', {cause}).pipe(Effect.as(null)),
    ),
  )
})

const gitBranch = Effect.fn('core.project.gitBranch')(function* (root: string) {
  let directory = root
  while (true) {
    const head = (yield* readText(join(directory, '.git', 'HEAD'))) ?? (yield* worktreeHead(directory))
    if (head !== null) return BranchSchema.safeParse(head).data ?? null
    const parent = dirname(directory)
    if (parent === directory) return null
    directory = parent
  }
})

const worktreeHead = Effect.fn('core.project.worktreeHead')(function* (root: string) {
  const gitdir = GitdirSchema.safeParse(yield* readText(join(root, '.git')))
  if (!gitdir.success) return null
  return yield* readText(join(resolve(root, gitdir.data), 'HEAD'))
})
