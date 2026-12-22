import {readFile} from 'node:fs/promises'
import {gunzipSync} from 'node:zlib'
import {Effect} from 'effect'
import {parseSync} from 'oxc-parser'
import {z} from 'zod'
import {designErrors, type DesignError} from '../../../src/errors/errors.js'
import {readMcpStyles, type McpStyles} from '../../../src/figma/mcp-context.js'
import {variableKey} from '../../../src/figma/mcp-facts.js'
import {pickShape, readMcpDesign} from '../../../src/figma/mcp-fom.js'
import {readMcpShapes} from '../../../src/figma/mcp-metadata.js'
import type {FomNode} from '../../../src/model/nodes.js'
import type {Tree} from '../../../src/model/tree.js'
import {MeasurementSchema, type Measurement} from '../../../src/page/measurement.js'
import type {DesignRef, PageRef} from '../../../src/tools/schemas.js'
import {fixturesAt} from '../corpus/corpus.js'

export type PlaygroundPair = {
  readonly route: string
  readonly design: DesignRef
  readonly width: number
  readonly variant: string
  readonly tab: string
  readonly measure: string
}

const PLAYGROUND_FILE = 'OeGlUQ32uOTCQS1uxqMzTL'

export const PLAYGROUND_PAIRS: readonly PlaygroundPair[] = [
  {
    route: '/pricing-02',
    design: {file: PLAYGROUND_FILE, node: '2547:18355'},
    width: 1440,
    variant: 'Pricing 02 / Desktop, Light',
    tab: 'tab_9a1dc002-0000-4000-8000-000000001440',
    measure: 'pricing-02-1440.measure.json.gz',
  },
  {
    route: '/pricing-02',
    design: {file: PLAYGROUND_FILE, node: '2547:18354'},
    width: 375,
    variant: 'Pricing 02 / Mobile, Light',
    tab: 'tab_9a1dc002-0000-4000-8000-000000000375',
    measure: 'pricing-02-375.measure.json.gz',
  },
  {
    route: '/pricing-01',
    design: {file: PLAYGROUND_FILE, node: '2547:18348'},
    width: 1440,
    variant: 'Pricing 01 / Desktop, Light',
    tab: 'tab_9a1dc001-0000-4000-8000-000000001440',
    measure: 'pricing-01-1440.measure.json.gz',
  },
  {
    route: '/pricing-01',
    design: {file: PLAYGROUND_FILE, node: '2547:18347'},
    width: 375,
    variant: 'Pricing 01 / Mobile, Light',
    tab: 'tab_9a1dc001-0000-4000-8000-000000000375',
    measure: 'pricing-01-375.measure.json.gz',
  },
]

export const PLAYGROUND_PROJECT = fixturesAt('apps/examples/design-playground')

const PLAYGROUND_UNDER = 'test/fixtures/playground/'

const playgroundDirectory = fixturesAt(PLAYGROUND_UNDER)

const PartsSchema = z.array(z.string())

const CONTEXT_FILE = 'design-context.tsx'

const NOTHING_RECORDED = 0

const FIRST = 0

const readDetail = (cause: unknown): string => (cause instanceof Error ? cause.message : String(cause))

const recordedName = (pair: PlaygroundPair, tool: string): string =>
  `${pair.design.node.replaceAll(':', '-')}.${tool}.json`

const readParts = async (pair: PlaygroundPair, tool: string): Promise<readonly string[]> =>
  PartsSchema.parse(JSON.parse(await readFile(playgroundDirectory + recordedName(pair, tool), 'utf8')))

export const playgroundPairOfDesign = (ref: DesignRef): PlaygroundPair | null =>
  PLAYGROUND_PAIRS.find((pair) => pair.design.file === ref.file && pair.design.node === ref.node) ?? null

export const playgroundPairOfPage = (page: PageRef, widths: readonly number[]): PlaygroundPair | null =>
  PLAYGROUND_PAIRS.find(
    (pair) => pair.route === page.route && (pair.tab === page.tab || widths.includes(pair.width)),
  ) ?? null

const MEASURE_SUFFIX = '.measure.json.gz'

const shotBase = (pair: PlaygroundPair): string => pair.measure.slice(0, -MEASURE_SUFFIX.length)

const RecordedShotSchema = z.strictObject({key: z.string().min(1), scale: z.number().positive()})

export type RecordedShot = z.infer<typeof RecordedShotSchema> & {readonly bytes: Uint8Array}

export const loadPlaygroundExport = async (pair: PlaygroundPair): Promise<Uint8Array> =>
  new Uint8Array(await readFile(`${playgroundDirectory + pair.design.node.replaceAll(':', '-')}.export.png`))

export const loadPlaygroundShot = async (pair: PlaygroundPair): Promise<RecordedShot> => {
  const taken = RecordedShotSchema.parse(
    JSON.parse(await readFile(`${playgroundDirectory + shotBase(pair)}.shot.json`, 'utf8')),
  )
  return {...taken, bytes: new Uint8Array(await readFile(`${playgroundDirectory + shotBase(pair)}.shot.png`))}
}

export const loadPlaygroundMeasurement = async (pair: PlaygroundPair): Promise<Measurement> =>
  MeasurementSchema.parse(JSON.parse(gunzipSync(await readFile(playgroundDirectory + pair.measure)).toString('utf8')))

const parsedJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

const spelling = (defs: readonly string[]): Readonly<Record<string, string>> => {
  const parsed = defs.flatMap((text) => {
    const read = z.record(z.string(), z.string()).safeParse(parsedJson(text))
    return read.success ? Object.keys(read.data).map((name) => [variableKey(name), name] as const) : []
  })
  return Object.fromEntries(parsed)
}

const valued = (defs: readonly string[]): Readonly<Record<string, string>> => {
  const parsed = defs.flatMap((text) => {
    const read = z.record(z.string(), z.string()).safeParse(parsedJson(text))
    return read.success ? Object.entries(read.data) : []
  })
  return Object.fromEntries(parsed)
}

export const readPlaygroundVariables = (
  pair: PlaygroundPair,
): Effect.Effect<Readonly<Record<string, string>>, DesignError> =>
  Effect.tryPromise({
    try: async () => valued(await readParts(pair, 'get_variable_defs')),
    catch: (cause) => designErrors.UNPARSED({file: recordedName(pair, 'get_variable_defs'), detail: readDetail(cause)}),
  })

const styledBy = (code: string): Readonly<Record<string, McpStyles>> | null => {
  const parsed = parseSync(CONTEXT_FILE, code, {sourceType: 'module', lang: 'tsx'})
  const [error] = parsed.errors
  return error === undefined ? readMcpStyles(parsed.program, code) : null
}

const designOfRecording = (input: {
  readonly pair: PlaygroundPair
  readonly metadata: readonly string[]
  readonly defs: readonly string[]
  readonly code: readonly string[]
}): Tree<FomNode> => {
  const node = input.pair.design.node
  const shape = pickShape(readMcpShapes(input.metadata.join('\n')), node)
  if (shape === null) throw new Error(`the recording of ${node} holds no such node`)
  const styles = styledBy(input.code[FIRST] ?? '')
  if (styles === null) throw new Error(`the recorded design context of ${node} does not parse`)
  if (Object.keys(styles).length === NOTHING_RECORDED) throw new Error(`the recorded design context of ${node} is bare`)
  return readMcpDesign(shape, styles, spelling(input.defs)).tree
}

export const readPlaygroundDesign = (pair: PlaygroundPair): Effect.Effect<Tree<FomNode>, DesignError> =>
  Effect.tryPromise({
    try: async () =>
      designOfRecording({
        pair,
        metadata: await readParts(pair, 'get_metadata'),
        defs: await readParts(pair, 'get_variable_defs'),
        code: await readParts(pair, 'get_design_context'),
      }),
    catch: (cause) => designErrors.UNPARSED({file: recordedName(pair, 'get_metadata'), detail: readDetail(cause)}),
  })
