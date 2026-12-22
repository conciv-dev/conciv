import {readFile} from 'node:fs/promises'
import {dirname, join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {BrowserTab} from '@conciv/protocol/schema/browser-tab'
import {SessionId} from '@conciv/protocol/schema/session-id'
import {Effect} from 'effect'
import {browserMeasurer, type MeasureDoor} from '../../src/measure/browser-measurer.js'
import {pickFrame, readFomTree} from '../../src/figma/fom-reader.js'
import {FigmaNodesDocumentSchema} from '../../src/figma/figma-schema.js'
import {readSrcTree, stampEdges} from '../../src/identity/trees.js'
import type {Edge} from '../../src/model/edge.js'
import {reviveMapping, type Mapping} from '../../src/model/mapping.js'
import type {CssomNode, DomNode, FomNode, SrcNode} from '../../src/model/nodes.js'
import type {Tree} from '../../src/model/tree.js'
import {MeasurementSchema, type Measurement} from '../../src/page/measurement.js'
import type {PageStamp} from '../../src/page/stamps.js'

const LIVE = join(dirname(fileURLToPath(import.meta.url)), '..', 'fixtures', 'live')

export const LIVE_ROUTE = '/pricing'

export const LIVE_DESIGN_NODE = '1:8'

const LIVE_SESSION = SessionId.make('ses_live')

const LIVE_TAB = BrowserTab.shape.id.parse('tab_11111111-2222-3333-4444-555555555555')

const LIVE_DEADLINE = {ms: 120_000}

const NO_BOUNDARIES: readonly number[] = []

const FIRST = 0

const readJson = async (name: string): Promise<unknown> =>
  JSON.parse(await readFile(join(LIVE, name), 'utf8')) as unknown

export const liveDesign = async (): Promise<Tree<FomNode>> => {
  const document = FigmaNodesDocumentSchema.parse(await readJson('pricing-live-figma-document.json'))
  const frame = pickFrame(document, LIVE_DESIGN_NODE)
  if (frame === null) throw new Error(`the recorded design holds no node ${LIVE_DESIGN_NODE}`)
  return readFomTree(frame)
}

const replyingDoor = (reply: Measurement): MeasureDoor => ({
  byId: (tabId) =>
    Effect.succeed({id: tabId, url: 'https://live.test/pricing', title: 'pricing', focused: true, visible: true}),
  operate: () => Effect.succeed(reply),
})

export type LivePage = {
  readonly dom: Tree<DomNode>
  readonly cssom: Tree<CssomNode>
  readonly stamps: readonly PageStamp[]
  readonly width: number
}

export const livePage = async (): Promise<LivePage> => {
  const reply = MeasurementSchema.parse(await readJson('pricing-live-measure-get.json'))
  const widths = reply.measured.map((one) => one.width)
  const reading = await Effect.runPromise(
    browserMeasurer(replyingDoor(reply))
      .read({
        session: LIVE_SESSION,
        page: {route: LIVE_ROUTE, tab: LIVE_TAB},
        widths,
        boundaries: NO_BOUNDARIES,
        region: null,
        deadline: LIVE_DEADLINE,
      })
      .pipe(Effect.orDie),
  )
  const [first] = reading.value
  if (first === undefined) throw new Error('the recorded measure reply carried no interval')
  return {dom: first.dom, cssom: first.cssom, stamps: first.stamps, width: first.width}
}

export const liveSource = (stamps: readonly PageStamp[]): Tree<SrcNode> =>
  readSrcTree({stamps, openings: [], route: LIVE_ROUTE})

export const carriedSpine = (input: {
  readonly solved: readonly Edge[]
  readonly stamps: readonly PageStamp[]
}): Mapping =>
  reviveMapping({
    edges: [...input.solved, ...stampEdges(input.stamps)],
    standings: [],
    revision: 'live',
    fingerprints: null,
  })

export const carriedEdges = (edges: readonly Edge[]): Mapping =>
  reviveMapping({edges, standings: [], revision: 'live', fingerprints: null})

export const groupedByRight = (edges: readonly Edge[]): ReadonlyMap<string, number> => {
  const held = new Map<string, number>()
  for (const edge of edges) held.set(edge.right.key, (held.get(edge.right.key) ?? FIRST) + 1)
  return held
}
