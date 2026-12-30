import {z} from 'zod'
import {join, posix} from 'node:path'
import {Effect, type FileSystem} from 'effect'
import type {Obtain} from '../model/component.js'
import type {ModuleComponents} from './read-module.js'

const CONFIG = 'components.json'
const MANIFEST = 'package.json'
const ONE = 1
const EXAMPLES = 4
const NONE = 0

const advice = {
  first: 'Compose from the parts already in the catalog.',
  ifMissing:
    'Declare a named local component in the page file that needs it. Avoid repeated inline markup and new shared files.',
}

const LOCAL: Obtain = {state: 'local', ...advice}
const UNKNOWN: Obtain = {state: 'unknown', reason: 'No component source could be established.'}

const DirectorySchema = z.string().regex(/^(?:\.\/)?[\w@#][\w.-]*(?:\/[\w][\w.-]*)*$/)
const SourceSchema = z.url({protocol: /^https?$/}).regex(/^https?:\/\/[\w.-]+(?::\d+)?(?:\/[\w./-]*)?$/)
const SettingsSchema = z.object({
  aliases: z.object({ui: DirectorySchema}),
  iconLibrary: z
    .string()
    .regex(/^[\w-]+$/)
    .optional(),
})
const ConfigSchema = z.union([
  SettingsSchema.extend({registry: SourceSchema}),
  SettingsSchema.extend({registry: z.undefined().optional(), $schema: SourceSchema}),
])
const ManifestSchema = z.object({scripts: z.record(z.string(), z.string()).optional()})

type Config = z.infer<typeof ConfigSchema>

const importedFiles = (modules: readonly ModuleComponents[], alias: string): string[] => {
  const files = modules.flatMap((module) =>
    module.imported.flatMap(({specifier, file}) => (file !== null && posix.dirname(specifier) === alias ? [file] : [])),
  )
  return [...new Set(files)].toSorted()
}

const workflow = (config: Config, files: string[]) => {
  if (config.registry !== undefined)
    return {
      method: `For a shared addition, use the component registry at ${config.registry}.`,
      source: `${CONFIG} registry = ${config.registry}`,
    }
  if (!config.iconLibrary && files.length === NONE) return null
  return {
    method: `For a shared addition, follow the components.json workflow identified by the ${new URL(config.$schema).hostname} schema.`,
    source: `${CONFIG} $schema = ${config.$schema}`,
  }
}

const configured = (config: Config, modules: readonly ModuleComponents[]): Obtain => {
  const alias = config.aliases.ui
  const files = importedFiles(modules, alias)
  const shared = workflow(config, files)
  if (!shared) return UNKNOWN
  const folders = new Set(files.map((file) => posix.dirname(file)))
  if (folders.size > ONE) return UNKNOWN
  const [destination = alias] = folders
  return {
    state: 'established',
    ...advice,
    shared: {
      method: shared.method,
      destination,
      evidence: [
        shared.source,
        `${CONFIG} aliases.ui = ${alias}`,
        ...(config.iconLibrary ? [`${CONFIG} iconLibrary = ${config.iconLibrary}`] : []),
        ...files.slice(NONE, EXAMPLES),
      ],
    },
  }
}

const generatorName =
  /^(?:(?:add|generate|new|create)[:-](?:component|ui)|(?:component|ui)[:-](?:add|generate|new|create))$/
const generatorCommand =
  /^([\w./][\w./-]*(?: +[\w./][\w./-]*)*) +(--(?:out-dir|output-dir|dest|destination))[ =]([\w./-]+)$/
const GeneratorSchema = z.tuple([
  z.string(),
  z.string().regex(/\b(?:add|generate|new|create|component)\b/),
  z.string(),
  DirectorySchema,
])

const generator = ([name, command]: [string, string]): Obtain => {
  const parsed = GeneratorSchema.safeParse(generatorCommand.exec(command))
  if (!parsed.success) return UNKNOWN
  const [, , flag, destination] = parsed.data
  return {
    state: 'established',
    ...advice,
    shared: {
      method: `For a shared addition, use the project's ${name} script.`,
      destination,
      evidence: [`${MANIFEST} scripts.${name}`, `${flag} ${destination}`],
    },
  }
}

const fromManifest = (manifest: z.infer<typeof ManifestSchema>): Obtain => {
  const scripts = Object.entries(manifest.scripts ?? {}).filter(([name]) => generatorName.test(name))
  const [script] = scripts
  if (!script) return LOCAL
  return scripts.length === ONE ? generator(script) : UNKNOWN
}

export const readObtain = (input: {
  readonly fs: FileSystem.FileSystem
  readonly root: string
  readonly modules: readonly ModuleComponents[]
}): Effect.Effect<Obtain> => {
  const read = <T>(file: string, schema: z.ZodType<T>) =>
    input.fs.readFileString(join(input.root, file)).pipe(
      Effect.catchIf(
        (error) => error.reason._tag === 'NotFound',
        () => Effect.succeed(null),
      ),
      Effect.flatMap((text) => Effect.try(() => (text === null ? null : schema.parse(JSON.parse(text))))),
    )
  return Effect.gen(function* () {
    const config = yield* read(CONFIG, ConfigSchema)
    if (config) return configured(config, input.modules)
    const manifest = yield* read(MANIFEST, ManifestSchema)
    if (manifest) return fromManifest(manifest)
    return input.modules.length === NONE ? UNKNOWN : LOCAL
  }).pipe(Effect.orElseSucceed(() => UNKNOWN))
}
