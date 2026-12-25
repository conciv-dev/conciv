import type {Log} from 'evlog'
import {causeFrom, harnessErrors} from '@conciv/errors'
import {Effect, FileSystem} from 'effect'
import * as NodeFileSystem from '@effect/platform-node/NodeFileSystem'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {codexModels as adapterCodexModels} from '../adapters.js'
import {parse} from 'smol-toml'
import {z} from 'zod'
import {ReasoningEffortSchema, type ReasoningEffort} from '@conciv/types/chat-types'
import type {HarnessModel} from '@conciv/types/harness-types'

const OPENAI_PROVIDER = 'openai'

const CodexConfigSchema = z
  .object({
    model: z.string().optional().catch(undefined),
    model_provider: z.string().optional().catch(undefined),
    model_providers: z
      .record(
        z.string(),
        z
          .object({requires_openai_auth: z.boolean().optional().catch(undefined)})
          .loose()
          .catch({}),
      )
      .optional()
      .catch(undefined),
  })
  .loose()

const ModelsCacheSchema = z
  .object({
    models: z.array(
      z
        .object({
          slug: z.string(),
          display_name: z.string(),
          visibility: z.string(),
          priority: z.number(),
          supported_reasoning_levels: z
            .array(z.object({effort: z.string()}).loose())
            .catch([])
            .default([]),
        })
        .loose(),
    ),
  })
  .loose()

function listedEfforts(levels: readonly {effort: string}[]): ReasoningEffort[] {
  return levels.flatMap((level) => {
    const parsed = ReasoningEffortSchema.safeParse(level.effort)
    return parsed.success ? [parsed.data] : []
  })
}

const fallbackModels = (): HarnessModel[] => adapterCodexModels.map((id) => ({id, name: id, group: 'Codex'}))

const readText = (path: string) =>
  Effect.flatMap(FileSystem.FileSystem, (fs) => fs.readFileString(path).pipe(Effect.catch(() => Effect.succeed(null))))

const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function codexHome(env: Record<string, string | undefined>): string {
  return env.CODEX_HOME ?? join(homedir(), '.codex')
}

export const codexModels = Effect.fn('core.harness.codexModels')(function* (codexDir: string) {
  const text = yield* readText(join(codexDir, 'models_cache.json'))
  const parsed = ModelsCacheSchema.safeParse(text === null ? null : parseJson(text))
  if (!parsed.success) return fallbackModels()
  return parsed.data.models
    .filter((model) => model.visibility === 'list')
    .toSorted((left, right) => left.priority - right.priority)
    .map((model) => {
      const efforts = listedEfforts(model.supported_reasoning_levels)
      return {id: model.slug, name: model.display_name, group: 'Codex', ...(efforts.length > 0 ? {efforts} : {})}
    })
}, Effect.provide(NodeFileSystem.layer))

export type CodexLog = Log

const readConfig = Effect.fn('core.harness.readConfig')(function* (codexDir: string, logger: CodexLog) {
  const path = join(codexDir, 'config.toml')
  const text = yield* readText(path)
  if (text === null) return {}
  const config = yield* Effect.try({
    try: () => parse(text),
    catch: (cause) => harnessErrors.CODEX_CONFIG_INVALID(causeFrom(cause)),
  }).pipe(
    Effect.catch((error) =>
      Effect.sync(() => {
        logger.warn({
          message: 'ignoring an unparsable config',
          action: 'codex models',
          path,
          code: error.code,
          why: error.why,
          fix: error.fix,
        })
        return {}
      }),
    ),
  )
  const parsed = CodexConfigSchema.safeParse(config)
  return parsed.success ? parsed.data : {}
})

export const codexUsesOpenaiLogin = Effect.fn('core.harness.codexUsesOpenaiLogin')(function* (
  codexDir: string,
  logger: CodexLog,
) {
  const config = yield* readConfig(codexDir, logger)
  const provider = config.model_provider ?? OPENAI_PROVIDER
  if (provider === OPENAI_PROVIDER) return true
  return config.model_providers?.[provider]?.requires_openai_auth === true
}, Effect.provide(NodeFileSystem.layer))

export const codexDefaultModel = Effect.fn('core.harness.codexDefaultModel')(function* (
  codexDir: string,
  logger: CodexLog,
) {
  const configured = (yield* readConfig(codexDir, logger)).model
  if (configured) return configured
  return (yield* codexModels(codexDir))[0]?.id ?? adapterCodexModels[0]
}, Effect.provide(NodeFileSystem.layer))
