import {Buffer} from 'node:buffer'
import {Effect, Result} from 'effect'
import {countRungs} from '../model/naming.js'
import type {FomNode} from '../model/nodes.js'
import type {McpStyles} from './mcp-context.js'
import type {DesignRef} from '../tools/schemas.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import {pickShape, readMcpDesign} from './mcp-fom.js'
import {unreachedShot} from '../shots/design-shots.js'
import {readPngSize, type Shot} from '../model/shot.js'
import {type FigmaMcp, readCallBound} from './mcp-server.js'
import {type DesignError, designErrors} from '../errors/errors.js'
import type {DesignSource, Exported} from '../services/design-source.js'
import {type McpShape, readMcpShapes, unexpandedUnder} from './mcp-metadata.js'
import {freshlyRead, keepServed, keepUnread, type Tree, type Unread} from '../model/tree.js'
import {
  type Coded,
  CONTEXT_CALL,
  METADATA_CALL,
  readCodedStyles,
  spelling,
  STRUCTURE_ALONE,
  THE_PARTS_ARE_A_CALL_AWAY,
  unexpandedNodes,
  unreadBy,
} from './mcp-code.js'

const CONTEXT_FILE = 'the design context the Figma desktop server sent'

const ONE_TO_ONE = 1

const SCALED = 'it exports a node at the scale the open document renders it, and at no other scale'

const ONE_PIXEL = 1

const NO_WIDTH = 0

const UNSCALED =
  'get_screenshot exported the node as an image and the frame it was asked for states no width, so the scale of that picture cannot be established and nothing can be compared against it'

const NOT_A_PNG = 'get_screenshot answered with something that is not a PNG'

const LATE = 'get_screenshot did not answer inside the budget this call gave it'

const NO_STYLES: Readonly<Record<string, McpStyles>> = {}

const BOUNDED = `get_design_context was still reading the open document when the bound this design source puts on it ran out, ${STRUCTURE_ALONE}; the design is thin because the call was cut short, not because the node states nothing`

const REFUSED = `get_design_context refused the node, ${STRUCTURE_ALONE}`

const UNASKED = `get_design_context states one node as code and this design names the document root, which is what a Figma link that names no node resolves to, so this design source did not ask it, ${STRUCTURE_ALONE}`

const DOCUMENT_ROOT = '0:0'

const THE_ANSWER_IT_MADE_NO_CALL_FOR = ''

const readNodeId = (ref: DesignRef): string => ref.node.replaceAll('-', ':')

const unreachable = (ref: DesignRef, detail: string) =>
  designErrors.SOURCE_UNREACHABLE({ref: `${ref.file}/${ref.node}: ${detail}`})

const BOUNDED_CODE = designErrors.FIGMA_BOUNDED.code

const boundedOut = (designSource: string): Unread => ({
  ...unreadBy(designSource, CONTEXT_CALL),
  how: 'bounded',
  deadline: readCallBound(CONTEXT_CALL),
  reason: BOUNDED,
})

const refusedIt = (designSource: string, detail: string): Unread => ({
  ...unreadBy(designSource, CONTEXT_CALL),
  how: 'refused',
  reason: `${REFUSED}; it said: ${detail}`,
})

const unasked = (designSource: string): Unread => ({
  ...unreadBy(designSource, CONTEXT_CALL),
  how: 'unasked',
  reason: UNASKED,
})

const readCode = (mcp: FigmaMcp, node: string): Effect.Effect<Coded> =>
  Effect.gen(function* readContext() {
    const designSource = mcp.designSource
    if (node === DOCUMENT_ROOT) return {styles: null, unread: [unasked(designSource)]}
    const asked = yield* Effect.result(mcp.call(CONTEXT_CALL, node))
    if (Result.isFailure(asked))
      return {
        styles: null,
        unread: [
          asked.failure.code === BOUNDED_CODE
            ? boundedOut(designSource)
            : refusedIt(designSource, asked.failure.message),
        ],
      }
    return readCodedStyles([asked.success[0] ?? THE_ANSWER_IT_MADE_NO_CALL_FOR], designSource)
  })

const EXPANSION_CALL_CEILING = 64

const EXPANSION_AT_ONCE = 8

const NO_CALLS_LEFT = 0

const NOTHING_LEFT_OPEN = 0

const FROM_THE_FIRST_STILL_OPEN = 0

const NOTHING_CAME_BACK: readonly string[] = []

type Parts = {readonly answers: readonly string[]; readonly refused: readonly string[]}

type Expanded = {readonly shape: McpShape; readonly unexpanded: readonly string[]}

const askedParts = (mcp: FigmaMcp, ids: readonly string[]): Effect.Effect<Parts> =>
  Effect.map(
    Effect.forEach(
      ids,
      (id) =>
        mcp.call(METADATA_CALL, id).pipe(
          Effect.map((answers) => ({answers, refused: NOTHING_CAME_BACK})),
          Effect.catch((cause) =>
            Effect.as(
              Log.warn('a Figma MCP server would not state the parts of a design node, it stays unexpanded', {
                designSource: mcp.designSource,
                node: id,
                reason: cause.message,
              }),
              {answers: NOTHING_CAME_BACK, refused: [id]},
            ),
          ),
        ),
      {concurrency: EXPANSION_AT_ONCE},
    ),
    (parts) => ({
      answers: parts.flatMap((one) => one.answers),
      refused: parts.flatMap((one) => one.refused),
    }),
  )

const expanded = (input: {
  readonly mcp: FigmaMcp
  readonly node: string
  readonly answers: readonly string[]
  readonly asked: ReadonlySet<string>
  readonly refused: readonly string[]
  readonly left: number
}): Effect.Effect<Expanded | null> =>
  Effect.gen(function* () {
    const shape = pickShape(readMcpShapes(input.answers.join('\n')), input.node)
    if (shape === null) return null
    const open = unexpandedUnder(shape).filter((id) => !input.asked.has(id))
    if (open.length === NOTHING_LEFT_OPEN || input.left <= NO_CALLS_LEFT)
      return {shape, unexpanded: [...open, ...input.refused]}
    const ids = open.slice(FROM_THE_FIRST_STILL_OPEN, input.left)
    const parts = yield* askedParts(input.mcp, ids)
    return yield* expanded({
      mcp: input.mcp,
      node: input.node,
      answers: [...input.answers, ...parts.answers],
      asked: new Set([...input.asked, ...ids]),
      refused: [...input.refused, ...parts.refused],
      left: input.left - ids.length,
    })
  })

const sayUnexpanded = (input: {readonly left: number; readonly ceiling: number}): string =>
  `${THE_PARTS_ARE_A_CALL_AWAY}; this design source asks ${METADATA_CALL} once for every node it is left self-closing by, and ${String(input.left)} of the nodes named here were refused that call or were still unasked when the ceiling of ${String(input.ceiling)} such calls this read puts on that expansion ran out`

const readDesign = (mcp: FigmaMcp, ref: DesignRef): Effect.Effect<Tree<FomNode>, DesignError> =>
  Effect.gen(function* () {
    const node = readNodeId(ref)
    const metadata = yield* mcp.call('get_metadata', node)
    const defs = yield* mcp.call('get_variable_defs', node)
    const grown = yield* expanded({
      mcp,
      node,
      answers: metadata,
      asked: new Set(),
      refused: NOTHING_CAME_BACK,
      left: EXPANSION_CALL_CEILING,
    })
    if (grown === null) return yield* Effect.fail(unreachable(ref, 'the open document holds no such node'))
    const shape = grown.shape
    const coded = yield* readCode(mcp, node)
    for (const said of coded.unread)
      yield* Log.warn('a Figma MCP server sent no design context, the design carries structure only', {
        designSource: mcp.designSource,
        node,
        file: CONTEXT_FILE,
        how: said.how,
        reason: said.reason,
      })
    const design = readMcpDesign(shape, coded.styles ?? NO_STYLES, spelling(defs), mcp.designSource)
    const rungs = countRungs(design.tree.root)
    yield* Log.info('a design was read from a Figma MCP server', {
      designSource: mcp.designSource,
      node,
      binding: rungs.binding,
      styled: rungs.styled,
      bare: rungs.bare,
      nodes: design.absence.nodes,
      withoutStyles: design.absence.withoutStyles,
      textNodes: design.absence.textNodes,
      textWithoutContent: design.absence.textWithoutContent,
      withoutSizing: design.absence.withoutSizing,
      unexpanded: grown.unexpanded.length,
    })
    const unread = [
      ...coded.unread,
      ...(grown.unexpanded.length === NOTHING_LEFT_OPEN
        ? []
        : [
            unexpandedNodes({
              designSource: mcp.designSource,
              nodes: grown.unexpanded,
              reason: sayUnexpanded({left: grown.unexpanded.length, ceiling: EXPANSION_CALL_CEILING}),
            }),
          ]),
    ]
    return keepServed(keepUnread(design.tree, unread), freshlyRead(mcp.designSource))
  })

const readPicture = (parts: readonly string[]): Omit<Shot, 'scale' | 'producer'> | null =>
  parts.flatMap((part) => {
    const bytes = new Uint8Array(Buffer.from(part, 'base64'))
    const size = readPngSize(bytes)
    return size === null ? [] : [{bytes, width: size.width, height: size.height}]
  })[0] ?? null

const sayCapped = (input: {readonly shot: Shot; readonly statedWidth: number; readonly scale: number}): string =>
  `it exported the node ${String(input.shot.width)} by ${String(input.shot.height)} pixels where the frame it states is ${String(input.statedWidth)} wide at ${String(input.scale)}x, which is ${String(input.shot.scale)}x, and get_screenshot takes nothing that lifts that ceiling: this design source fits a node to a ceiling of its own, and a picture at that ceiling is of another layout than the page it would be compared against`

const capped = (input: {readonly shot: Shot; readonly statedWidth: number; readonly scale: number}): string | null => {
  const {scale, shot, statedWidth} = input
  return Math.abs(shot.width - statedWidth * scale) <= ONE_PIXEL ? null : sayCapped({shot, statedWidth, scale})
}

const shootDesign = (mcp: FigmaMcp, input: Parameters<DesignSource['shoot']>[0]): Effect.Effect<Exported> => {
  const unreached = (reason: string) =>
    unreachedShot({designSource: mcp.designSource, ref: input.ref, scale: input.scale, reason})
  if (input.scale !== ONE_TO_ONE) return unreached(SCALED)
  const statedWidth = input.statedWidth
  if (statedWidth === null || statedWidth <= NO_WIDTH) return unreached(UNSCALED)
  return mcp.call('get_screenshot', readNodeId(input.ref)).pipe(
    Effect.flatMap((answered) => {
      const picture = readPicture(answered)
      if (picture === null) return unreached(NOT_A_PNG)
      const shot: Shot = {
        ...picture,
        producer: {kind: 'rendered', designSource: mcp.designSource},
        scale: picture.width / statedWidth,
      }
      const ceiling = capped({shot, statedWidth, scale: input.scale})
      return ceiling === null ? Effect.succeed<Exported>({shot}) : unreached(ceiling)
    }),
    Effect.catch((cause) => unreached(cause.message)),
    Effect.timeoutOrElse({duration: input.deadline.ms, orElse: () => unreached(LATE)}),
  )
}

export const mcpDesignSource = (mcp: FigmaMcp): DesignSource => ({
  read: (input) =>
    'pasted' in input
      ? Effect.fail(designErrors.UNPARSED({file: CONTEXT_FILE, detail: 'a pasted design is read over the REST API'}))
      : readDesign(mcp, input.ref),
  shoot: (input) => shootDesign(mcp, input),
})
