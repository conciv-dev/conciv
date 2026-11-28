export * as CatalogMachine from './catalog-machine.js'
import {createHash} from 'node:crypto'
import {basename, extname, isAbsolute, relative, resolve} from 'node:path'
import {countBy, groupBy, minBy, omit, orderBy, pascalCase, takeRightWhile, uniq, uniqBy} from 'es-toolkit'
import {
  SEE_FILE,
  type Component,
  type Counted,
  type Flag,
  type Hint,
  type NodeRef,
  type PropSketch,
  type Ranked,
  type Scan,
  type Tier,
} from '../model/catalog.js'

const DO_NOT_USE: Flag = 'do-not-use'
const PREFER: Flag = 'prefer'
const FLAG_ORDER: readonly (Flag | null)[] = [DO_NOT_USE, null, PREFER]
const TIERS: readonly Tier[] = ['kit', 'app', 'other']
const KIT_WORDS = ['ui', 'kit']
const KIT_PAIR = ['design', 'system'] as const
const SHARED_WORD = 'components'
const SEPARATORS = ['/', '-', '@', '.']
const APP_FOLDER = 'src/'
const SOURCE_SEPARATOR = ':'
const DEFAULT_EXPORT = 'default'
const NONE = 'no components found in this project'
const BLOCK_GAP = '\n\n'
const FACT_GAP = ' · '

export type CatalogMark = Flag | 'clear'

export type StoredScan = {readonly scan: Scan; readonly fingerprint: string}

type LogRow = {
  readonly session: string
  readonly frames: string
  readonly round: number
  readonly fields: Readonly<Record<string, unknown>>
}

export function componentNodes(records: readonly LogRow[], id: string): NodeRef[] {
  return records.flatMap((record) => {
    const {node, source} = record.fields
    if (record.fields.component_id !== id || typeof node !== 'string' || typeof source !== 'string') return []
    return [{session: record.session, frames: record.frames, round: record.round, node, source}]
  })
}

export function emptyScan(): Scan {
  return {modules: [], edges: [], components: [], unreadable: []}
}

export function unionScans(scans: readonly Scan[]): Scan {
  return {
    modules: uniq(scans.flatMap((scan) => scan.modules)),
    edges: uniqBy(
      scans.flatMap((scan) => scan.edges),
      (edge) => `${edge.from}>${edge.to}`,
    ),
    components: uniqBy(
      scans.flatMap((scan) => scan.components),
      (component) => component.id,
    ),
    unreadable: uniq(scans.flatMap((scan) => scan.unreadable)),
  }
}

export function importCounts(scan: Scan): Readonly<Record<string, number>> {
  return countBy(scan.edges, (edge) => edge.to)
}

export function fingerprintHash(lines: readonly string[]): string {
  return createHash('sha256').update(lines.join('\n')).digest('hex')
}

export function located(source: string): {readonly file: string; readonly line: number} {
  const parts = source.split(SOURCE_SEPARATOR)
  const position = takeRightWhile(parts, (part) => part !== '' && Number.isInteger(Number(part)))
  return {
    file: parts.slice(0, parts.length - position.length).join(SOURCE_SEPARATOR),
    line: Number(position[0] ?? Number.NaN),
  }
}

export function sourceFile(source: string): string {
  return located(source).file
}

function projectPath(cwd: string, file: string): string {
  const path = relative(cwd, file)
  return path !== '' && !path.startsWith('..') && !isAbsolute(path) ? path : file
}

export function sameFile(input: {readonly walked: string; readonly source: string; readonly cwd: string}): boolean {
  const {walked, source, cwd} = input
  return walked === projectPath(cwd, isAbsolute(source) ? source : resolve(cwd, source))
}

export function enclosing<Found extends Component>(input: {
  readonly found: readonly Found[]
  readonly source: string
  readonly cwd: string
}): Found | null {
  const {found, cwd} = input
  const {file, line} = located(input.source)
  const rendered = found.find((component) =>
    component.sites.some((site) => sameFile({walked: site.file, source: file, cwd}) && site.line === line),
  )
  if (rendered !== undefined) return rendered
  const holding = found.filter(
    (component) =>
      sameFile({walked: component.file, source: file, cwd}) &&
      component.lines.start <= line &&
      line <= component.lines.end,
  )
  return minBy(holding, (component) => component.lines.end - component.lines.start) ?? null
}

function words(text: string): string[] {
  return SEPARATORS.reduce<string[]>(
    (pieces, separator) => pieces.flatMap((piece) => piece.split(separator)),
    [text.toLowerCase()],
  )
}

function kitNamed(named: readonly string[]): boolean {
  if (named.some((word) => KIT_WORDS.includes(word))) return true
  const [first, second] = KIT_PAIR
  return named.some((word, index) => word === first && named[index + 1] === second)
}

export function tierFor(component: Counted): Tier {
  const named = [component.pkg ?? '', component.file].map(words)
  if (named.some(kitNamed)) return 'kit'
  if (component.pkg !== null && named.some((each) => each.includes(SHARED_WORD))) return 'kit'
  if (component.file.startsWith(APP_FOLDER)) return 'app'
  return 'other'
}

export function rankComponents(input: {
  readonly components: readonly Counted[]
  readonly flags: Readonly<Record<string, Flag>>
  readonly onPage: Readonly<Record<string, number>>
  readonly hidden: boolean
}): Ranked[] {
  const {flags, onPage} = input
  const shown = input.components
    .filter((component) => input.hidden || flags[component.id] !== DO_NOT_USE)
    .map((component): Ranked => ({
      ...component,
      rank: 0,
      onPage: onPage[component.id] ?? 0,
      tier: tierFor(component),
      flag: flags[component.id] ?? null,
    }))
  return orderBy(
    shown,
    [
      (component) => FLAG_ORDER.indexOf(component.flag),
      (component) => component.onPage,
      (component) => component.imports,
      (component) => TIERS.indexOf(component.tier),
      (component) => (component.story === null ? 0 : 1),
      (component) => (component.sentence === null ? 0 : 1),
    ],
    ['desc', 'desc', 'desc', 'asc', 'desc', 'desc'],
  ).map((component, index) => ({...component, rank: index + 1}))
}

export function onPageCounts(input: {
  readonly found: readonly Counted[]
  readonly live: readonly string[]
  readonly cwd: string
}): Readonly<Record<string, number>> {
  const rendering = input.live.flatMap((source) => {
    const component = enclosing({found: input.found, source, cwd: input.cwd})
    return component === null ? [] : [component.id]
  })
  return countBy(rendering, (id) => id)
}

export function findNamed<Found extends Component>(found: readonly Found[], name: string): Found | null {
  return (
    found.find((candidate) => candidate.names[0] === name) ??
    found.find((candidate) => candidate.names.includes(name)) ??
    null
  )
}

export function catalogKey(hidden: readonly Ranked[]): string {
  return JSON.stringify(hidden.map((component) => omit(component, ['previewError'])))
}

export function importLine(component: Pick<Component, 'names' | 'file' | 'specifier'>): string {
  const own = component.names.find((name) => name !== DEFAULT_EXPORT)
  if (own !== undefined) return `import {${own}} from '${component.specifier}'`
  return `import ${pascalCase(basename(component.file, extname(component.file)))} from '${component.specifier}'`
}

function wanted(ranked: readonly Ranked[], hints: readonly Hint[]): readonly Ranked[] {
  if (hints.length === 0) return ranked
  return orderBy(
    ranked,
    [
      (component) => (component.flag === PREFER ? 1 : 0),
      (component) =>
        hints.filter((hint) => hint.specifier === component.specifier && component.names.includes(hint.component))
          .length,
    ],
    ['desc', 'desc'],
  )
}

function propText(prop: PropSketch): string {
  const name = prop.required ? `${prop.name} (required)` : prop.name
  if (prop.values.length === 0) return name
  return `${name}: ${prop.values.map((value) => `'${value}'`).join(' | ')}`
}

function propsLine(sketched: Ranked['props']): string[] {
  if (sketched === SEE_FILE) return [`props: ${SEE_FILE}`]
  const matter = sketched.filter((prop) => prop.required || prop.values.length > 0)
  if (matter.length === 0) return []
  return [`props: ${matter.map(propText).join(', ')}`]
}

function facts(component: Ranked): string {
  return [
    component.tier,
    `${component.imports} imports`,
    ...(component.onPage > 0 ? [`${component.onPage} on this page`] : []),
    ...(component.flag === null ? [] : [component.flag]),
  ].join(FACT_GAP)
}

function block(component: Ranked): string {
  return [
    importLine(component),
    component.file,
    ...(component.sentence === null ? [] : [component.sentence]),
    ...propsLine(component.props),
    ...(component.usage === null ? [] : [component.usage]),
    facts(component),
  ].join('\n')
}

export function renderComponents(input: {
  readonly ranked: readonly Ranked[]
  readonly appTierFull: number
  readonly hints: readonly Hint[]
}): string {
  if (input.ranked.length === 0) return NONE
  const {kit = [], app = [], other = []} = groupBy(wanted(input.ranked, input.hints), (component) => component.tier)
  const shownApp = app.slice(0, input.appTierFull)
  return [
    ...kit.map(block),
    ...shownApp.map(block),
    ...(app.length > shownApp.length ? [`${app.length - shownApp.length} more app components, ask show`] : []),
    ...(other.length > 0 ? [`${other.length} other components, ask show`] : []),
  ].join(BLOCK_GAP)
}

export function shownText(component: Component, nodes: readonly NodeRef[]): string {
  return [
    `${component.names.join(', ')} from '${component.specifier}'`,
    component.file,
    ...(component.sentence === null ? [] : [component.sentence]),
    ...(component.props === SEE_FILE
      ? [`props: ${SEE_FILE}`]
      : component.props.map((prop) => `${prop.name}${prop.required ? '' : '?'}: ${prop.type}`)),
    ...(component.usage === null ? [] : [`usage: ${component.usage}`]),
    ...(nodes.length === 0 ? [] : [`renders ${nodes.length} design nodes`]),
  ].join('\n')
}

export function requestedMarks(input: {
  readonly prefer?: string | undefined
  readonly doNotUse?: string | undefined
  readonly clear?: string | undefined
}): {readonly name: string; readonly mark: CatalogMark}[] {
  const asked: readonly [string | undefined, CatalogMark][] = [
    [input.prefer, 'prefer'],
    [input.doNotUse, 'do-not-use'],
    [input.clear, 'clear'],
  ]
  return asked.flatMap(([name, mark]) => (name === undefined ? [] : [{name, mark}]))
}

export function liveSources(records: readonly LogRow[], frames: string | null): string[] {
  const kept = records.filter((record) => frames === null || record.frames === frames)
  const last = kept.at(-1)
  if (last === undefined) return []
  return kept
    .filter((record) => record.frames === last.frames && record.round === last.round)
    .flatMap((record) => (typeof record.fields.source === 'string' ? [record.fields.source] : []))
}
