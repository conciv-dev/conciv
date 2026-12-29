import {existsSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import {join, relative, resolve} from 'node:path'
import {execa} from 'execa'
import {z} from 'zod'
import {COMPILER_LIMIT, findOwner, mapInChunks, readWorkspacePackages, type WorkspacePackage} from './workspace.ts'
import {causeFrom, publishErrors} from './errors/errors.ts'

const TYPESCRIPT_PATHSPECS = ['*.ts', '*.tsx', '*.mts', '*.cts', ':(exclude,glob)**/__snapshots__/**']
const PRESET_PREFIX = '@internal/tsconfig/'
const PRESET_OWNED_KEYS = ['include', 'exclude', 'files']
const OFF_PRESET_PACKAGES = [
  'apps/examples/design-playground',
  'apps/examples/nextjs-app',
  'apps/examples/shadcn-start',
  'apps/examples/tanstack-start',
  'e2e/astro',
  'e2e/harnesses',
  'e2e/nextjs',
  'e2e/nextjs-component',
  'e2e/solid-start',
  'e2e/svelte',
  'e2e/tanstack-start',
  'e2e/tanstack-start-redact',
  'e2e/vite-preact-component',
  'e2e/vite-react',
  'e2e/vite-react-component',
  'e2e/vite-solid',
  'e2e/vite-solid-component',
  'e2e/vite-solid2',
  'e2e/vite-vanilla',
  'native/swift',
]

const tsconfigSchema = z.looseObject({extends: z.union([z.string(), z.array(z.string())]).optional()})

type Tsconfig = z.infer<typeof tsconfigSchema>

export async function assertTypecheckCoversTrackedFiles(cwd: string): Promise<void> {
  const [packages, tracked] = await Promise.all([readWorkspacePackages(cwd), trackedTypescriptFiles(cwd)])
  const filesByPackage = Map.groupBy(
    tracked.flatMap((path) => {
      const owner = findOwner(packages, path)
      return owner ? [{owner, path: relative(owner.relativeDir, path)}] : []
    }),
    (entry) => entry.owner,
  )
  const violations = await mapInChunks([...filesByPackage], COMPILER_LIMIT, ([pkg, entries]) =>
    packageViolations(
      pkg,
      entries.map((entry) => entry.path),
    ),
  )
  const messages = violations.flat().toSorted()
  if (messages.length === 0) return
  throw publishErrors.TYPECHECK_COVERAGE_GAPS({violations: messages})
}

async function trackedTypescriptFiles(cwd: string): Promise<string[]> {
  const {stdout} = await execa('git', ['ls-files', '-z', '--', ...TYPESCRIPT_PATHSPECS], {cwd})
  return stdout.split('\0').filter((path) => path.length > 0)
}

async function packageViolations(pkg: WorkspacePackage, files: string[]): Promise<string[]> {
  const main = await readTsconfig(join(pkg.dir, 'tsconfig.json')).catch(() => undefined)
  const onPreset = main !== undefined && extendsPreset(main)
  if (OFF_PRESET_PACKAGES.includes(pkg.relativeDir)) {
    if (onPreset) return [`${pkg.relativeDir}: extends the @internal/tsconfig preset, so it leaves the off-preset list`]
    const repoOwned = files.filter(isRepoOwnedInScaffold)
    return repoOwned.length === 0 ? [] : uncheckedFiles(pkg, repoOwned)
  }
  if (!onPreset) {
    return [
      `${pkg.relativeDir}/tsconfig.json: extends neither the @internal/tsconfig preset nor is on the off-preset list`,
    ]
  }
  const script = pkg.manifest.scripts?.typecheck
  if (script === undefined) return [`${pkg.relativeDir}: has TypeScript files but no "typecheck" script`]
  const projects = typecheckProjects(script)
  if (projects.length === 0) return [`${pkg.relativeDir}: "typecheck" script runs no "tsc -p <tsconfig>"`]
  const configNames = [...new Set(['tsconfig.json', 'tsconfig.build.json', ...projects])]
  const configs = await Promise.all(configNames.map((name) => readTsconfig(join(pkg.dir, name))))
  const ownedKeys = configNames.flatMap((name, index) =>
    PRESET_OWNED_KEYS.filter((key) => key in (configs[index] ?? {})).map(
      (key) => `${pkg.relativeDir}/${name}: sets "${key}", which the @internal/tsconfig preset owns`,
    ),
  )
  return [...ownedKeys, ...(await uncheckedFiles(pkg, files))]
}

function isRepoOwnedInScaffold(file: string): boolean {
  return file.startsWith('test/') || file === 'playwright.config.ts'
}

async function uncheckedFiles(pkg: WorkspacePackage, files: string[]): Promise<string[]> {
  const script = pkg.manifest.scripts?.typecheck
  if (script === undefined) return [`${pkg.relativeDir}: has TypeScript files but no "typecheck" script`]
  const projects = typecheckProjects(script)
  if (projects.length === 0) return [`${pkg.relativeDir}: "typecheck" script runs no "tsc -p <tsconfig>"`]
  const checked = await mapInChunks(projects, 1, (project) => listCheckedFiles(pkg.dir, resolve(pkg.dir, project)))
  const covered = new Set(checked.flat())
  return files.filter((file) => !covered.has(file)).map((file) => `${pkg.relativeDir}/${file}: not checked`)
}

async function readTsconfig(path: string): Promise<Tsconfig | undefined> {
  if (!existsSync(path)) return undefined
  const text = await readFile(path, 'utf8')
  const result = tsconfigSchema.safeParse(parseJson(path, text))
  if (!result.success) throw publishErrors.INVALID_TSCONFIG({path, reason: result.error.message})
  return result.data
}

function parseJson(path: string, text: string): unknown {
  try {
    return JSON.parse(text)
  } catch (error: unknown) {
    throw publishErrors.TSCONFIG_NOT_JSON({path, ...causeFrom(error)})
  }
}

function extendsPreset(config: Tsconfig): boolean {
  const parents = typeof config.extends === 'string' ? [config.extends] : (config.extends ?? [])
  return parents.some((parent) => parent.startsWith(PRESET_PREFIX))
}

export function typecheckProjects(script: string): string[] {
  return script
    .split(/&&|\|\||;/)
    .map((command) => command.trim().split(/\s+/))
    .filter((words) => words[0] === 'tsc')
    .map((words) => {
      const flagIndex = words.findIndex((word) => word === '-p' || word === '--project')
      const project = flagIndex === -1 ? '.' : (words[flagIndex + 1] ?? '.')
      return project.endsWith('.json') ? project : join(project, 'tsconfig.json')
    })
}

async function listCheckedFiles(packageDir: string, config: string): Promise<string[]> {
  const result = await execa('tsc', ['-p', config, '--listFilesOnly'], {
    cwd: packageDir,
    preferLocal: true,
    reject: false,
  })
  if (result.exitCode !== 0) throw publishErrors.LIST_FILES_FAILED({config, output: `${result.stdout}${result.stderr}`})
  return result.stdout
    .split('\n')
    .filter((line) => line.length > 0)
    .map((line) => relative(packageDir, line))
}
