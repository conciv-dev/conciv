import {isBuiltin} from 'node:module'
import path from 'node:path'
import {parseAst, type Environment, type Plugin} from 'vite'
import solid from 'vite-plugin-solid'
import {pluginSharedModules, pluginWindowModules} from './modules.js'

export interface ExperimentalOptions {
  readonly entry?: string
  readonly outFile?: string
}

const provided: readonly string[] = [...pluginSharedModules, ...pluginWindowModules]

const DEFAULT_ENTRY = 'src/plugin-experimental.tsx'

const EARLY_QUERY = 'conciv-early'

const SETUP_QUERY = 'conciv-setup'

const SPLIT_SETUP = '__splitSetup'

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

function splitSetup(code: string, lang: Lang): Range | undefined {
  const defined = parseAst(code, {lang}, `definition.${lang}`)
    .body.map(definedObject)
    .find((object) => object)
  const named = (name: string) =>
    defined?.properties.find(
      (property) => property.type === 'Property' && property.key.type === 'Identifier' && property.key.name === name,
    )

  return named('beforeRegister') === undefined ? undefined : named('setup')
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
 * code. The author writes one file and declares nothing for it.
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
  const resolved = {entry: options.entry ?? DEFAULT_ENTRY}

  return [
    {...solid(), apply: 'build', applyToEnvironment: inClient},
    {
      name: 'conciv-experimental',
      apply: 'build',
      enforce: 'pre',
      applyToEnvironment: inClient,
      configResolved: (config) => {
        resolved.entry = path.resolve(config.root, options.entry ?? DEFAULT_ENTRY)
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

        if (query !== EARLY_QUERY)
          return setup === undefined ? undefined : {code: splitEntry(resolved.entry), map: null}
        if (setup === undefined) this.error(`${resolved.entry} no longer declares the setup to split`)
        if (!code.slice(setup.start).startsWith('setup'))
          this.error(`the setup of ${resolved.entry} could not be read where it was parsed`)

        return {code: code.slice(0, setup.start) + code.slice(afterComma(code, setup.end)), map: null}
      },
      resolveId(source) {
        if (provided.includes(source) || isBuiltin(source)) return {id: source, external: true}

        if (/^(effect|solid-js|@conciv)\//.test(source))
          this.error(`${source} is not a module the conciv app provides to plugins: ${provided.join(', ')}`)
      },
    },
  ]
}
