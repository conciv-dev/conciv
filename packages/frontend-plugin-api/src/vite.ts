import {isBuiltin} from 'node:module'
import path from 'node:path'
import {build, parseAst, type Environment, type Plugin} from 'vite'
import solid from 'vite-plugin-solid'
import {pluginSharedModules, pluginWindowModules} from './modules.js'

export interface ExperimentalOptions {
  readonly entry?: string
  readonly outFile?: string
  readonly id?: string
  readonly appFile?: string
}

const provided: readonly string[] = [...pluginSharedModules, ...pluginWindowModules]

const DEFAULT_ENTRY = 'src/plugin-experimental.tsx'

const EARLY_QUERY = 'conciv-early'

const SETUP_QUERY = 'conciv-setup'

const SPLIT_SETUP = '__splitSetup'

const DEFAULT_APP_FILE = 'dist/runtime-entry.js'

const APP_ENTRY = '__conciv-app-graph.tsx'

const IDENTIFIER = /[A-Za-z_$][\w$]*/gu

const APP_GRAPH_MODULES = /^(effect|solid-js|zod|@conciv)([/]|$)/u

type Lang = 'js' | 'jsx' | 'ts' | 'tsx'

function langOf(file: string): Lang {
  const extension = path.extname(file)
  if (extension === '.tsx') return 'tsx'
  if (extension === '.jsx') return 'jsx'
  if (extension === '.ts' || extension === '.mts' || extension === '.cts') return 'ts'
  return 'js'
}

function fileOf(id: string): string {
  const mark = id.indexOf('?')
  return mark === -1 ? id : id.slice(0, mark)
}

function queryOf(id: string): string {
  const mark = id.indexOf('?')
  return mark === -1 ? '' : id.slice(mark + 1)
}

type Range = {readonly start: number; readonly end: number}

type Statement = ReturnType<typeof parseAst>['body'][number]

type Declared = Extract<Statement, {type: 'ExportDefaultDeclaration'}>['declaration']

type Callee = Extract<Declared, {type: 'CallExpression'}>['callee']

function nameOf(callee: Callee): string {
  if (callee.type === 'Identifier') return callee.name
  if (callee.type === 'MemberExpression' && callee.property.type === 'Identifier') return callee.property.name

  return ''
}

function definedObject(statement: Statement) {
  const declared: readonly (Declared | null | undefined)[] =
    statement.type === 'VariableDeclaration'
      ? statement.declarations.map((declarator) => declarator.init)
      : [statement.type === 'ExportDefaultDeclaration' ? statement.declaration : undefined]
  const call = declared.find((init) => init?.type === 'CallExpression' && nameOf(init.callee) === 'define')
  const defined = call?.type === 'CallExpression' ? call.arguments[0] : undefined

  return defined?.type === 'ObjectExpression' ? defined : undefined
}

type Defined = NonNullable<ReturnType<typeof definedObject>>

function propertyNamed(defined: Defined, name: string) {
  const property = defined.properties.find(
    (candidate) => candidate.type === 'Property' && candidate.key.type === 'Identifier' && candidate.key.name === name,
  )

  return property?.type === 'Property' ? property : undefined
}

function parsedDefinition(code: string, lang: Lang) {
  const program = parseAst(code, {lang}, `definition.${lang}`)

  return {program, defined: program.body.map(definedObject).find((object) => object)}
}

function splitSetup(code: string, lang: Lang): Range | undefined {
  const {defined} = parsedDefinition(code, lang)

  if (defined === undefined || propertyNamed(defined, 'beforeRegister') === undefined) return undefined

  return propertyNamed(defined, 'setup')
}

function appGraphSource(code: string, lang: Lang, id: string): string | undefined {
  const {program, defined} = parsedDefinition(code, lang)
  const before = defined === undefined ? undefined : propertyNamed(defined, 'beforeRegister')

  if (defined === undefined || before === undefined) return undefined

  const early = code.slice(before.value.start, before.value.end)
  const used = new Set(early.match(IDENTIFIER))
  const enforce = propertyNamed(defined, 'enforce')
  const declared = enforce === undefined ? '' : `enforce: ${code.slice(enforce.value.start, enforce.value.end)}, `
  const imports = program.body
    .filter((statement) => statement.type === 'ImportDeclaration')
    .filter((statement) => statement.specifiers.some((specifier) => used.has(specifier.local.name)))
    .map((statement) => code.slice(statement.start, statement.end))
  const key = JSON.stringify(id)

  return [
    ...imports,
    '',
    `const beforeRegister = ${early}`,
    '',
    `export const definition = {${declared}beforeRegister}`,
    '',
    `if (typeof document !== 'undefined') {`,
    '  const early = (window.__concivEarly ??= {})',
    '',
    '  try {',
    '    beforeRegister({})',
    `    early[${key}] = {}`,
    '  } catch (error) {',
    `    early[${key}] = {error}`,
    '  }',
    '}',
    '',
  ].join('\n')
}

async function buildAppGraph(root: string, entry: string, appFile: string, source: string): Promise<void> {
  const id = path.join(path.dirname(entry), APP_ENTRY)

  await build({
    configFile: false,
    root,
    logLevel: 'warn',
    define: {'process.env.NODE_ENV': '"production"'},
    build: {
      outDir: path.dirname(appFile),
      emptyOutDir: false,
      lib: {entry: id, formats: ['es'], fileName: () => path.basename(appFile)},
      rolldownOptions: {output: {codeSplitting: false}},
    },
    plugins: [
      {
        name: 'conciv-app-graph',
        enforce: 'pre',
        resolveId(source: string) {
          if (source === id) return id

          if (APP_GRAPH_MODULES.test(source))
            this.error(
              `${source} cannot be part of ${path.basename(appFile)}: the host page loads it before conciv exists`,
            )
        },
        load: (loaded: string) => (loaded === id ? source : undefined),
      },
    ],
  })
}

function afterComma(code: string, end: number): number {
  const rest = code.slice(end)
  const spaces = rest.length - rest.trimStart().length

  return rest.trimStart().startsWith(',') ? end + spaces + 1 : end
}

function splitEntry(file: string): string {
  const early = JSON.stringify(`${file}?${EARLY_QUERY}`)
  const setup = JSON.stringify(`${file}?${SETUP_QUERY}`)
  const stub = JSON.stringify(`the conciv app loads this plugin's setup through ${SPLIT_SETUP}`)

  return [
    `import definition from ${early}`,
    `export const ${SPLIT_SETUP} = () => import(${setup}).then((chunk) => chunk.default.setup)`,
    `export default {...definition, setup: () => {throw new Error(${stub})}}`,
    '',
  ].join('\n')
}

/**
 * Builds a plugin's `./plugin-experimental` bundle with Vite: compiles Solid JSX, writes a CommonJS entry plus one
 * chunk per dynamic `import()`, which the app loads on demand over its engine socket, with Vite's manifest beside the
 * entry, and keeps the modules the app provides external, with Node built-ins. Another module of Effect, Solid or
 * conciv fails the build: the app does not provide it, and a bundled copy would not share the app's instance. The app
 * evaluates the bundle as a function body with no module URL, so `import.meta` is an empty object. It configures only
 * Vite's `client` environment, so a build that also has a server environment (the plugin's engine part) keeps it as is.
 *
 * A definition that declares `beforeRegister` is split: the entry keeps the declarations and exports `__splitSetup`,
 * which the app awaits to get the real `setup` out of its own chunk, so the declarations load without the setup's
 * code. The same source also emits `appFile`, the half the host page's own bundler serves, in a build of its own:
 * `enforce`, `beforeRegister` and only what that function reaches, bundled into one file with no import left in it,
 * because the engine serves it as the body of one virtual module and a chunk specifier the app cannot resolve takes
 * the whole page down. It calls `beforeRegister` guarded and records the call under `id` on the page, so the app
 * reports what it caught and does not call it a second time. The author writes one file and declares nothing for it;
 * `id` is the plugin's engine id, which the browser definition does not carry.
 *
 * @param options - The entry and the bundle to write.
 * @returns The Vite plugins.
 *
 * @example
 * ```ts
 * // vite.config.ts
 * export default defineConfig({ plugins: [experimental()] })
 * ```
 */
export function experimental(options: ExperimentalOptions = {}): Plugin[] {
  const outFile = options.outFile ?? 'dist/plugin-experimental.cjs'
  const inClient = (environment: Pick<Environment, 'name'>): boolean => environment.name === 'client'
  const appFile = options.appFile ?? DEFAULT_APP_FILE
  const resolved = {entry: options.entry ?? DEFAULT_ENTRY, root: process.cwd(), source: ''}

  return [
    {...solid(), apply: 'build', applyToEnvironment: inClient},
    {
      name: 'conciv-experimental',
      apply: 'build',
      enforce: 'pre',
      applyToEnvironment: inClient,
      configResolved: (config) => {
        resolved.entry = path.resolve(config.root, options.entry ?? DEFAULT_ENTRY)
        resolved.root = config.root
      },
      configEnvironment: (name) => {
        if (name !== 'client') return
        return {
          define: {'process.env.NODE_ENV': '"production"'},
          build: {
            outDir: path.dirname(outFile),
            emptyOutDir: false,
            manifest: `${path.basename(outFile)}.manifest.json`,
            lib: {
              entry: options.entry ?? DEFAULT_ENTRY,
              formats: ['cjs'],
              fileName: () => path.basename(outFile),
            },
            rolldownOptions: {
              transform: {define: {'import.meta': '{}'}},
              output: {exports: 'named', chunkFileNames: '[name]-[hash].cjs'},
            },
          },
        }
      },
      generateBundle() {
        const types = path.basename(outFile, '.cjs')
        this.emitFile({
          type: 'asset',
          fileName: `${types}.d.cts`,
          source: `declare const definition: typeof import('./${types}.js', {with: {'resolution-mode': 'import'}}).default\nexport default definition\n`,
        })
      },
      transform(code, id) {
        if (fileOf(id) !== resolved.entry) return
        const query = queryOf(id)

        if (query === SETUP_QUERY) return

        const setup = splitSetup(code, langOf(resolved.entry))

        if (query !== EARLY_QUERY) {
          resolved.source = code

          return setup === undefined ? undefined : {code: splitEntry(resolved.entry), map: null}
        }
        if (setup === undefined) this.error(`${resolved.entry} no longer declares the setup to split`)
        if (!code.slice(setup.start).startsWith('setup'))
          this.error(`the setup of ${resolved.entry} could not be read where it was parsed`)

        return {code: code.slice(0, setup.start) + code.slice(afterComma(code, setup.end)), map: null}
      },
      async closeBundle() {
        const source =
          resolved.source === '' ? undefined : appGraphSource(resolved.source, langOf(resolved.entry), options.id ?? '')

        if (source === undefined) return
        if (options.id === undefined)
          this.error(
            `${resolved.entry} declares beforeRegister, so experimental() needs the plugin's id to build ${appFile}`,
          )

        await buildAppGraph(resolved.root, resolved.entry, path.resolve(resolved.root, appFile), source)
      },
      resolveId(source) {
        if (provided.includes(source) || isBuiltin(source)) return {id: source, external: true}

        if (/^(effect|solid-js|@conciv)\//.test(source))
          this.error(`${source} is not a module the conciv app provides to plugins: ${provided.join(', ')}`)
      },
    },
  ]
}
