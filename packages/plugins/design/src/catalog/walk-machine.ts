export * as WalkMachine from './walk-machine.js'
import {createHash} from 'node:crypto'
import {basename, dirname, extname, isAbsolute, join, relative, sep} from 'node:path'
import {minBy, uniq, uniqBy} from 'es-toolkit'
import type {NapiResolveOptions} from 'oxc-resolver'
import {SEE_FILE, type Component, type PropSketch, type Scan} from '../model/catalog.js'
import {ParseModuleMachine} from './parse-module-machine.js'

export type WalkRoot = {readonly root: string; readonly entries: readonly string[]}

export type WalkItem = {
  readonly file: string
  readonly via: string | null
  readonly entry: string | null
  readonly depth: number
  readonly root: string
  readonly packageJson: string | null
}

export type Resolution = {readonly path?: string | undefined; readonly packageJsonPath?: string | undefined}

export type Resolved = {readonly path: string; readonly packageJson: string | null}

export type Visit = WalkItem & {
  readonly parsed: ParseModuleMachine.ParsedModule | null
  readonly built: boolean
  readonly resolved: Readonly<Record<string, Resolved>>
}

export type Visited = Readonly<Record<string, Visit>>

export type Definition = {readonly local: string; readonly names: readonly string[]}

export type Found = {readonly visit: Visit; readonly definition: Definition}

export type PackageFacts = {readonly name: string | null; readonly version: string | null}

export type Origin = {
  readonly packageDir: string
  readonly dependency: boolean
  readonly pkg: string | null
  readonly version: string | null
}

export type ReadKind = 'html' | 'code' | 'other'

export type SourceChoice =
  | {readonly kind: 'skip'}
  | {readonly kind: 'own'}
  | {readonly kind: 'parse'; readonly file: string; readonly source: string}

export type ImportPlan = {readonly kind: 'import'; readonly request: string; readonly imported: string}

export type PropsPlan = {readonly kind: 'done'; readonly props: readonly PropSketch[] | typeof SEE_FILE} | ImportPlan

export type Story = {readonly file: string; readonly parsed: ParseModuleMachine.ParsedModule | null}

export type HtmlNode = {
  readonly nodeName: string
  readonly attrs?: readonly {readonly name: string; readonly value: string}[]
  readonly childNodes?: readonly HtmlNode[]
}

type Use = ParseModuleMachine.JsxUse

type Site = Use & {readonly file: string}

export const CONFIG_GLOB = '**/vite.config.*'
export const IGNORED_GLOBS = ['**/node_modules/**', '**/dist/**', '**/.git/**']
const CONFIG_NAMES = ['vite.config.ts', 'vite.config.mts', 'vite.config.js', 'vite.config.mjs']
const HTML_ENTRY = 'index.html'
const TSCONFIG = 'tsconfig.json'
const README = 'README.md'
const NODE_MODULES = `${sep}node_modules${sep}`
const CODE_EXTENSIONS = ['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.mts', '.cts']
const DECLARATION_EXTENSIONS: Readonly<Record<string, string>> = {'.js': '.d.ts', '.mjs': '.d.mts', '.cjs': '.d.cts'}
const DECLARATION_SUFFIXES = Object.values(DECLARATION_EXTENSIONS)
const BUILT_DIRECTORY = 'dist'
const HTML_EXTENSION = '.html'
const STORY_SUFFIXES = ['.stories.tsx', '.stories.ts', '.stories.jsx', '.stories.js']
const ALL_EXPORTS = '*'
const LISTED_DEPTH = 1
const MODULE_TYPE = 'module'
const PARENT = '..'
const DEFAULT_CONDITIONS = ['import', 'module', 'browser', 'development', 'default']
const DEFAULT_MAIN_FIELDS = ['browser', 'module', 'jsnext:main', 'jsnext', 'main']
const DEFAULT_EXTENSIONS = ['.mjs', '.js', '.mts', '.ts', '.jsx', '.tsx', '.json']
const EXTENSION_ALIAS = {
  '.js': ['.ts', '.tsx', '.js'],
  '.jsx': ['.tsx', '.jsx'],
  '.mjs': ['.mts', '.mjs'],
  '.cjs': ['.cts', '.cjs'],
}
const DECLARATION_ALIAS = Object.fromEntries(
  Object.entries(DECLARATION_EXTENSIONS).map(([code, declaration]) => [code, [declaration, code]]),
)

export function indexFile(cwd: string): string {
  return join(cwd, HTML_ENTRY)
}

export function readRoots(input: {
  readonly cwd: string
  readonly configs: readonly string[]
  readonly index: boolean
}): readonly WalkRoot[] {
  const {cwd} = input
  const configs = input.configs.filter((path) => CONFIG_NAMES.includes(basename(path))).toSorted()
  if (configs.length > 0) {
    const roots = configs.map((path) => dirname(join(cwd, path)))
    return uniq(roots).map((root) => ({root, entries: [join(root, HTML_ENTRY)]}))
  }
  return input.index ? [{root: cwd, entries: [indexFile(cwd)]}] : []
}

export function tsconfigCandidates(directory: string): readonly string[] {
  const parent = dirname(directory)
  const own = join(directory, TSCONFIG)
  return parent === directory ? [own] : [own, ...tsconfigCandidates(parent)]
}

export function resolveOptions(tsconfig: string | null): NapiResolveOptions {
  return {
    conditionNames: DEFAULT_CONDITIONS,
    mainFields: DEFAULT_MAIN_FIELDS,
    extensions: DEFAULT_EXTENSIONS,
    extensionAlias: EXTENSION_ALIAS,
    ...(tsconfig === null ? {} : {tsconfig: {configFile: tsconfig, references: 'auto'}}),
  }
}

export function declarationOptions(tsconfig: string | null): NapiResolveOptions {
  return {...resolveOptions(tsconfig), extensionAlias: DECLARATION_ALIAS}
}

export function moduleScripts(node: HtmlNode): readonly string[] {
  const type = attribute(node, 'type')
  const src = attribute(node, 'src')
  const own = node.nodeName === 'script' && type === MODULE_TYPE && src !== null ? [src] : []
  return [...own, ...(node.childNodes ?? []).flatMap((child) => moduleScripts(child))]
}

function attribute(node: HtmlNode, name: string): string | null {
  return node.attrs?.find((attr) => attr.name === name)?.value ?? null
}

export function startItems(root: WalkRoot, starts: readonly Resolution[]): readonly WalkItem[] {
  return starts.flatMap((start) =>
    start.path === undefined
      ? []
      : [
          {
            file: start.path,
            via: null,
            entry: null,
            depth: 0,
            root: root.root,
            packageJson: start.packageJsonPath ?? null,
          },
        ],
  )
}

export function freshItems(frontier: readonly WalkItem[], visited: Visited): readonly WalkItem[] {
  return uniqBy(frontier, (item) => item.file).filter((item) => !Object.hasOwn(visited, item.file))
}

export function readKind(file: string): ReadKind {
  const extension = extname(file)
  if (extension === HTML_EXTENSION) return 'html'
  return CODE_EXTENSIONS.includes(extension) ? 'code' : 'other'
}

export function packageDirectory(item: WalkItem): string | null {
  if (item.file.includes(NODE_MODULES) || item.packageJson === null) return null
  return dirname(item.packageJson)
}

export function isBuilt(item: WalkItem, packageRoot: string | null): boolean {
  if (item.file.includes(NODE_MODULES)) return true
  if (packageRoot === null) return false
  const [first] = relative(packageRoot, item.file).split(sep)
  return first === BUILT_DIRECTORY
}

export function declarationPath(file: string, built: boolean): string | null {
  const extension = extname(file)
  const declaration = ParseModuleMachine.lookupOwn(DECLARATION_EXTENSIONS, extension)
  return built && declaration !== undefined ? file.slice(0, -extension.length) + declaration : null
}

export function sourceChoice(input: {
  readonly file: string
  readonly built: boolean
  readonly typed: string | null
  readonly typedSource: string | null
}): SourceChoice {
  const {file, built, typed, typedSource} = input
  if (typed !== null && typedSource !== null) return {kind: 'parse', file: typed, source: typedSource}
  if (built && !DECLARATION_SUFFIXES.some((suffix) => file.endsWith(suffix))) return {kind: 'skip'}
  return {kind: 'own'}
}

export function readRequests(parsed: ParseModuleMachine.ParsedModule, built: boolean): readonly string[] {
  return built ? parsed.reexports : [...parsed.imports, ...parsed.reexports]
}

export function requestDirectory(item: WalkItem): string {
  return extname(item.file) === HTML_EXTENSION ? item.root : dirname(item.file)
}

export function rooted(request: string): string {
  return request.startsWith('/') ? `.${request}` : request
}

export function toVisit(input: {
  readonly item: WalkItem
  readonly parsed: ParseModuleMachine.ParsedModule | null
  readonly built: boolean
  readonly results: readonly {readonly request: string; readonly result: Resolution}[]
}): Visit {
  const resolved = input.results.flatMap(({request, result}) =>
    result.path === undefined ? [] : [[request, {path: result.path, packageJson: result.packageJsonPath ?? null}]],
  )
  return {...input.item, parsed: input.parsed, built: input.built, resolved: Object.fromEntries(resolved)}
}

export function nextFrontier(cwd: string, visits: readonly Visit[]): readonly WalkItem[] {
  return visits.flatMap((visit) =>
    Object.entries(visit.resolved).map(([request, target]) => {
      const crossing = bare(request) && external(cwd, target.path)
      return {
        file: target.path,
        via: crossing ? request : visit.via,
        entry: crossing ? target.path : visit.entry,
        depth: crossing ? visit.depth + 1 : visit.depth,
        root: visit.root,
        packageJson: target.packageJson,
      }
    }),
  )
}

function external(cwd: string, file: string): boolean {
  return file.includes(NODE_MODULES) || isAbsolute(projectPath(cwd, file))
}

function projectPath(cwd: string, file: string): string {
  const inside = relative(cwd, file)
  return inside.startsWith(PARENT) || isAbsolute(inside) ? file : inside
}

function bare(request: string): boolean {
  return !request.startsWith('.') && !request.startsWith('/')
}

export function definitions(visited: Visited): readonly Found[] {
  return Object.values(visited).flatMap((visit) => definedIn(visit, visited).map((definition) => ({visit, definition})))
}

function definedIn(visit: Visit, visited: Visited): readonly Definition[] {
  const parsed = visit.parsed
  if (parsed === null || visit.depth > LISTED_DEPTH) return []
  return parsed.renders.flatMap((local) => {
    const own = parsed.exports.filter((fact) => fact.local === local).map((fact) => fact.name)
    const names =
      visit.built && visit.entry !== null ? entryNames({entry: visit.entry, visit, local, own, visited}) : own
    if (names.length === 0) return []
    return [{local, names: [...names.filter((name) => name === local), ...names.filter((name) => name !== local)]}]
  })
}

function entryNames(input: {
  readonly entry: string
  readonly visit: Visit
  readonly local: string
  readonly own: readonly string[]
  readonly visited: Visited
}): readonly string[] {
  const {entry, visit, local, own, visited} = input
  const key = definitionKey(visit.file, local)
  const listed = (ParseModuleMachine.lookupOwn(visited, entry)?.parsed?.exports ?? []).map((fact) => fact.name)
  return uniq([...listed, ...own]).filter(
    (name) => name !== ALL_EXPORTS && definitionTarget(visited, entry, name) === key,
  )
}

function definitionTarget(visited: Visited, file: string, name: string): string | null {
  return followDefinition({visited, file, name, seen: new Set()})
}

function followDefinition(input: {
  readonly visited: Visited
  readonly file: string
  readonly name: string
  readonly seen: Set<string>
}): string | null {
  const {visited, file, name, seen} = input
  const visit = ParseModuleMachine.lookupOwn(visited, file)
  const step = definitionKey(file, name)
  if (visit === undefined || visit.parsed === null || seen.has(step)) return null
  seen.add(step)
  const exports = visit.parsed.exports
  const direct = exports.find((fact) => fact.name === name)
  if (direct !== undefined && direct.local !== null) return definitionKey(file, direct.local)
  const chained = direct === undefined ? exports.filter((fact) => fact.name === ALL_EXPORTS) : [direct]
  return (
    chained
      .map((fact) => {
        const target = fact.request === null ? undefined : ParseModuleMachine.lookupOwn(visit.resolved, fact.request)
        return target === undefined
          ? null
          : followDefinition({visited, file: target.path, name: fact.imported ?? name, seen})
      })
      .find((found) => found !== null) ?? null
  )
}

function definitionKey(file: string, local: string): string {
  return `${file}#${local}`
}

export function origin(visit: Visit, facts: PackageFacts | null): Origin {
  const dependency = visit.file.includes(NODE_MODULES)
  return {
    packageDir: visit.packageJson === null ? visit.root : dirname(visit.packageJson),
    dependency,
    pkg: visit.via === null ? null : (facts?.name ?? null),
    version: dependency ? (facts?.version ?? null) : null,
  }
}

export function storyFiles(file: string): readonly string[] {
  const base = file.slice(0, -extname(file).length)
  return STORY_SUFFIXES.map((suffix) => base + suffix)
}

export function pickStory(
  stories: readonly {readonly file: string; readonly source: string | null}[],
): {readonly file: string; readonly source: string} | null {
  const [story] = stories.flatMap(({file, source}) => (source === null ? [] : [{file, source}]))
  return story ?? null
}

export function readmeFiles(file: string, packageDir: string): readonly string[] {
  return uniq([dirname(file), packageDir]).map((directory) => join(directory, README))
}

export function ownDoc(visit: Visit, local: string): string | null {
  return visit.parsed === null ? null : (ParseModuleMachine.lookupOwn(visit.parsed.docs, local) ?? null)
}

export function propsPlan(visit: Visit, local: string): PropsPlan {
  const parsed = visit.parsed
  const fact = parsed === null ? undefined : ParseModuleMachine.lookupOwn(parsed.props, local)
  if (parsed === null || fact === undefined || fact.kind === 'unknown') return {kind: 'done', props: SEE_FILE}
  if (fact.kind === 'members') return {kind: 'done', props: fact.members}
  const own = ParseModuleMachine.lookupOwn(parsed.types, fact.name)
  if (own !== undefined) return {kind: 'done', props: own}
  const binding = parsed.bindings.find((candidate) => candidate.local === fact.name)
  if (binding === undefined) return {kind: 'done', props: SEE_FILE}
  return {kind: 'import', request: binding.request, imported: binding.imported}
}

export function importedProps(
  visited: Visited,
  path: string | null,
  imported: string,
): readonly PropSketch[] | typeof SEE_FILE {
  const parsed = path === null ? null : (ParseModuleMachine.lookupOwn(visited, path)?.parsed ?? null)
  return (parsed === null ? undefined : ParseModuleMachine.lookupOwn(parsed.types, imported)) ?? SEE_FILE
}

export function toComponent(input: {
  readonly cwd: string
  readonly found: Found
  readonly visited: Visited
  readonly origin: Origin
  readonly story: Story | null
  readonly readme: string | null
  readonly props: readonly PropSketch[] | typeof SEE_FILE
  readonly framework: string | null
}): Component {
  const {cwd, found, visited, origin: from, story, props, framework} = input
  const {visit, definition} = found
  const [name = definition.local] = definition.names
  const file = projectPath(cwd, visit.file)
  const storyUses = (story?.parsed?.elements ?? []).filter((element) => definition.names.includes(element.tag))
  const sites = callSites(visited, visit.file, definition.local)
  const uses = storyUses.length > 0 ? storyUses : sites
  return {
    id: componentId({...from, file, name}),
    names: definition.names,
    file,
    pkg: from.pkg,
    version: from.version,
    specifier: visit.via ?? `./${relative(from.packageDir, visit.file)}`,
    renders: true,
    framework,
    sentence: ownDoc(visit, definition.local) ?? input.readme ?? story?.parsed?.title ?? null,
    props,
    usage: minBy(outermost(uses), (use) => use.text.length)?.text ?? null,
    story: story === null ? null : projectPath(cwd, story.file),
    lines: definitionLines(visit, definition.local),
    sites: uniqBy(
      sites.map((site) => ({file: projectPath(cwd, site.file), line: site.line})),
      (site) => `${site.file}:${site.line}`,
    ),
  }
}

function definitionLines(visit: Visit, local: string): ParseModuleMachine.LineSpan {
  const lines = visit.parsed === null ? undefined : ParseModuleMachine.lookupOwn(visit.parsed.lines, local)
  return lines ?? {start: 0, end: 0}
}

function componentId(input: {
  readonly dependency: boolean
  readonly pkg: string | null
  readonly version: string | null
  readonly file: string
  readonly name: string
}): string {
  const {dependency, pkg, version, file, name} = input
  return createHash('sha256')
    .update(dependency && pkg !== null ? `${pkg}@${version ?? ''}:${name}` : `${file}:${name}`)
    .digest('hex')
}

function callSites(visited: Visited, file: string, local: string): readonly Site[] {
  const key = definitionKey(file, local)
  return Object.values(visited).flatMap((visit) =>
    (visit.parsed?.elements ?? [])
      .filter((element) => elementTarget(visited, visit, element.tag) === key)
      .map((element) => ({...element, file: visit.file})),
  )
}

function elementTarget(visited: Visited, visit: Visit, tag: string): string | null {
  const parsed = visit.parsed
  if (parsed === null) return null
  const binding = parsed.bindings.find((candidate) => candidate.local === tag)
  if (binding === undefined) return parsed.renders.includes(tag) ? definitionKey(visit.file, tag) : null
  const target = ParseModuleMachine.lookupOwn(visit.resolved, binding.request)
  return target === undefined ? null : definitionTarget(visited, target.path, binding.imported)
}

function outermost(uses: readonly Use[]): readonly Use[] {
  return uses.filter((use) => !uses.some((other) => other !== use && other.start <= use.start && other.end >= use.end))
}

export function toScan(cwd: string, visited: Visited, components: readonly Component[]): Scan {
  const visits = Object.values(visited)
  return {
    modules: Object.keys(visited).map((file) => projectPath(cwd, file)),
    edges: uniqBy(
      visits.flatMap((visit) =>
        Object.values(visit.resolved).map((target) => ({
          from: projectPath(cwd, visit.file),
          to: projectPath(cwd, target.path),
        })),
      ),
      (edge) => `${edge.from}>${edge.to}`,
    ),
    components,
    unreadable: [],
  }
}
