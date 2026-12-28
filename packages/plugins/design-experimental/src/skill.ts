import {fileURLToPath} from 'node:url'
import {Log, Skill} from '@conciv/backend-plugin-api/effect'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import {AbsolutePath} from '@conciv/protocol/schema'
import {Effect, FileSystem, Result} from 'effect'
import matter from 'gray-matter'
import {z} from 'zod'

const SKILL_ID = 'design'

const SKILL_FILE = fileURLToPath(new URL('../skills/design/SKILL.md', import.meta.url))

const StatedSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  metadata: z.object({'conciv/autoinvoke': z.boolean()}),
})

const readSkill = Effect.fn('design-experimental.skill.read')(function* () {
  const fs = yield* FileSystem.FileSystem
  const markdown = yield* fs.readFileString(SKILL_FILE)
  const parsed = yield* Effect.try(() => matter(markdown))
  const stated = yield* Effect.try(() => StatedSchema.parse(parsed.data))
  return {
    id: Skill.Id.make(SKILL_ID),
    name: Skill.Name.make(stated.name),
    description: stated.description,
    autoinvoke: stated.metadata['conciv/autoinvoke'],
    path: AbsolutePath.make(SKILL_FILE),
    content: parsed.content.trim(),
  } satisfies Skill.Info
})

export const contributeSkill = Effect.fn('design-experimental.skill')(function* (ctx: PluginContext) {
  const read = yield* Effect.result(readSkill())
  if (Result.isFailure(read))
    return yield* Log.warn('design could not read the skill it ships, so it contributes none and starts without it', {
      file: SKILL_FILE,
      cause: read.failure.message,
    })
  const skill = read.success
  yield* ctx.skill.transform((editor) => {
    if (editor.get(skill.id) === undefined) editor.add(skill)
  })
})
