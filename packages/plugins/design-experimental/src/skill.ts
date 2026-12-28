import {fileURLToPath} from 'node:url'
import {Log, Skill} from '@conciv/backend-plugin-api/effect'
import type {Context as PluginContext} from '@conciv/backend-plugin-api/effect/plugin'
import {AbsolutePath} from '@conciv/protocol/schema'
import {Effect, FileSystem, Result} from 'effect'

const SKILL_ID = 'design'

const SKILL_FILE = fileURLToPath(new URL('../skills/design/SKILL.md', import.meta.url))

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/

const stated = (frontmatter: string, key: string): string | null =>
  new RegExp(`^${key}:[ \\t]+(.+?)[ \\t]*$`, 'm').exec(frontmatter)?.[1] ?? null

const UNPARSED = 'it carries no name and description frontmatter block, so the agent would be offered an unnamed skill'

const readSkill = (markdown: string): Skill.Info | string => {
  const parsed = FRONTMATTER.exec(markdown)
  if (parsed === null) return UNPARSED
  const [, frontmatter = '', content = ''] = parsed
  const name = stated(frontmatter, 'name')
  const description = stated(frontmatter, 'description')
  if (name === null || description === null) return UNPARSED
  return {
    id: Skill.Id.make(SKILL_ID),
    name: Skill.Name.make(name),
    description,
    path: AbsolutePath.make(SKILL_FILE),
    content: content.trim(),
  }
}

export const contributeSkill = Effect.fn('design-experimental.skill')(function* (ctx: PluginContext) {
  const fs = yield* FileSystem.FileSystem
  const read = yield* Effect.result(fs.readFileString(SKILL_FILE))
  if (Result.isFailure(read)) {
    yield* Log.warn('design could not read its own skill file, so it contributes no skill and starts anyway', {
      file: SKILL_FILE,
      cause: read.failure.message,
    })
    return
  }
  const skill = readSkill(read.success)
  if (typeof skill === 'string') {
    yield* Log.warn('design read its own skill file and did not add it, so it contributes no skill', {
      file: SKILL_FILE,
      reason: skill,
    })
    return
  }
  let held = false
  yield* ctx.skill.transform((editor) => {
    held = editor.get(skill.id) !== undefined
    if (!held) editor.add(skill)
  })
  yield* Log.info(
    held
      ? 'design left the skill already registered under its id alone, so a skill someone wrote is never overwritten'
      : 'design contributed its skill, so an agent is told how to use these tools before it calls one',
    {id: skill.id, name: skill.name, file: SKILL_FILE, held},
  )
})
