import {Buffer} from 'node:buffer'
import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect, Result} from 'effect'
import {parseSync} from 'oxc-parser'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {FomNode} from '../model/nodes.js'
import {readPngSize, type Shot} from '../model/shot.js'
import {
  JUST_READ,
  keepServed,
  keepUnread,
  NOTHING_UNREAD,
  type Served,
  type Tree,
  type Unread,
  type UnreadFact,
} from '../model/tree.js'
import type {DesignSource, Exported} from '../services/design-source.js'
import {unreachedShot} from '../shots/design-shots.js'
import type {DesignRef} from '../tools/schemas.js'
import {readMcpStyles, type McpStyles} from './mcp-context.js'
import {variableKey} from './mcp-facts.js'
import {pickShape, readMcpDesign} from './mcp-fom.js'
import {readMcpShapes} from './mcp-metadata.js'
import {refName} from './figma-api.js'
import {FIGMA_DESKTOP_DOOR, readCallBound, type FigmaMcp, type McpTool} from './mcp-server.js'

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

const CODE_TOOL_FACTS: readonly UnreadFact[] = ['text', 'fills', 'autoLayout']

const STRUCTURE_ALONE = 'so the design was read from get_metadata and get_variable_defs alone'

const BOUNDED = `get_design_context was still reading the open document when the bound this door puts on it ran out, ${STRUCTURE_ALONE}; the design is thin because the call was cut short, not because the node states nothing`

const REFUSED = `get_design_context refused the node, ${STRUCTURE_ALONE}`

const UNREADABLE = `get_design_context answered with no content at all, ${STRUCTURE_ALONE}`

const sayUnshaped = (shape: string): string =>
  `get_design_context answered a <${shape}> tree, which this door reads as structure and not as the code it asks that call for, ${STRUCTURE_ALONE}`

const sayUnparsed = (detail: string): string =>
  `get_design_context answered code the parser refused, ${STRUCTURE_ALONE}; the first thing it refused is: ${detail}`

const UNASKED = `get_design_context states one node as code and this design names the document root, which is what a Figma link that names no node resolves to, so this door did not ask it, ${STRUCTURE_ALONE}`

const DOCUMENT_ROOT = '0:0'

const CONTEXT_CALL: McpTool = 'get_design_context'

const DefsSchema = z.record(z.string(), z.string())

const XML_ANSWER = '<'

const readNodeId = (ref: DesignRef): string => ref.node.replaceAll('-', ':')

const unreachable = (ref: DesignRef, detail: string) =>
  designErrors.SOURCE_UNREACHABLE({ref: `${ref.file}/${ref.node}: ${detail}`})

const parsedJson = (raw: string): unknown => {
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

const spelling = (defs: readonly string[]): Readonly<Record<string, string>> =>
  Object.fromEntries(
    defs.flatMap((text) => {
      const parsed = DefsSchema.safeParse(parsedJson(text))
      return parsed.success ? Object.keys(parsed.data).map((name) => [variableKey(name), name] as const) : []
    }),
  )

type Styled =
  | {readonly read: 'styles'; readonly styles: Readonly<Record<string, McpStyles>>}
  | {readonly read: 'nothing'}
  | {readonly read: 'shape'; readonly shape: string}
  | {readonly read: 'unparsed'; readonly detail: string}

const OPENING_TAG = /^<\s*(?<tag>[^\s/>]+)/u

const UNNAMED_SHAPE = 'tree whose opening tag it could not name'

const readShapeName = (code: string): string => OPENING_TAG.exec(code.trimStart())?.groups?.tag ?? UNNAMED_SHAPE

const styledBy = (code: string): Styled => {
  if (code.trim() === '') return {read: 'nothing'}
  if (code.trimStart().startsWith(XML_ANSWER)) return {read: 'shape', shape: readShapeName(code)}
  const parsed = parseSync('design-context.tsx', code, {sourceType: 'module', lang: 'tsx'})
  const [error] = parsed.errors
  return error === undefined
    ? {read: 'styles', styles: readMcpStyles(parsed.program, code)}
    : {read: 'unparsed', detail: error.message}
}

type Coded = {readonly styles: Readonly<Record<string, McpStyles>> | null; readonly unread: Unread | null}

const BOUNDED_CODE = designErrors.FIGMA_BOUNDED.code

const unreadBy = (door: string, call: McpTool) => ({facts: [...CODE_TOOL_FACTS], door, call})

const boundedOut = (): Unread => ({
  ...unreadBy(FIGMA_DESKTOP_DOOR, CONTEXT_CALL),
  how: 'bounded',
  deadline: readCallBound(CONTEXT_CALL),
  reason: BOUNDED,
})

const refusedIt = (detail: string): Unread => ({
  ...unreadBy(FIGMA_DESKTOP_DOOR, CONTEXT_CALL),
  how: 'refused',
  reason: `${REFUSED}; it said: ${detail}`,
})

const unasked = (): Unread => ({...unreadBy(FIGMA_DESKTOP_DOOR, CONTEXT_CALL), how: 'unasked', reason: UNASKED})

const nothingItCouldRead = (styled: Exclude<Styled, {read: 'styles'}>): Unread => {
  const said = unreadBy(FIGMA_DESKTOP_DOOR, CONTEXT_CALL)
  if (styled.read === 'nothing') return {...said, how: 'unreadable', reason: UNREADABLE}
  if (styled.read === 'shape') return {...said, how: 'unshaped', shape: styled.shape, reason: sayUnshaped(styled.shape)}
  return {...said, how: 'unparsed', detail: styled.detail, reason: sayUnparsed(styled.detail)}
}

const readCode = (mcp: FigmaMcp, node: string): Effect.Effect<Coded> =>
  Effect.gen(function* readContext() {
    if (node === DOCUMENT_ROOT) return {styles: null, unread: unasked()}
    const asked = yield* Effect.result(mcp.call(CONTEXT_CALL, node))
    if (Result.isFailure(asked))
      return {
        styles: null,
        unread: asked.failure.code === BOUNDED_CODE ? boundedOut() : refusedIt(asked.failure.message),
      }
    const styled = styledBy(asked.success[0] ?? '')
    return styled.read === 'styles'
      ? {styles: styled.styles, unread: null}
      : {styles: null, unread: nothingItCouldRead(styled)}
  })

const FRESHLY_READ: Served = {door: FIGMA_DESKTOP_DOOR, read: 'fresh', age: JUST_READ}

const readDesign = (mcp: FigmaMcp, ref: DesignRef): Effect.Effect<Tree<FomNode>, DesignError> =>
  Effect.gen(function* () {
    const node = readNodeId(ref)
    const metadata = yield* mcp.call('get_metadata', node)
    const defs = yield* mcp.call('get_variable_defs', node)
    const shape = pickShape(readMcpShapes(metadata.join('\n')), node)
    if (shape === null) return yield* Effect.fail(unreachable(ref, 'the open document holds no such node'))
    const coded = yield* readCode(mcp, node)
    if (coded.unread !== null)
      yield* Log.warn('the Figma desktop server sent no design context, the design carries structure only', {
        node,
        file: CONTEXT_FILE,
        how: coded.unread.how,
        reason: coded.unread.reason,
      })
    const design = readMcpDesign(shape, coded.styles ?? NO_STYLES, spelling(defs))
    yield* Log.info('a design was read from the Figma desktop server', {
      node,
      nodes: design.absence.nodes,
      withoutStyles: design.absence.withoutStyles,
      textNodes: design.absence.textNodes,
      textWithoutContent: design.absence.textWithoutContent,
      withoutSizing: design.absence.withoutSizing,
    })
    return keepServed(keepUnread(design.tree, coded.unread === null ? NOTHING_UNREAD : [coded.unread]), FRESHLY_READ)
  })

const readShot = (raw: string, statedWidth: number): Shot | null => {
  const bytes = new Uint8Array(Buffer.from(raw, 'base64'))
  const size = readPngSize(bytes)
  return size === null ? null : {bytes, width: size.width, height: size.height, scale: size.width / statedWidth}
}

const sayCapped = (input: {readonly shot: Shot; readonly statedWidth: number; readonly scale: number}): string =>
  `it exported the node ${String(input.shot.width)} pixels wide where the frame it states is ${String(input.statedWidth)} wide at ${String(input.scale)}x, so this door fits a node to a ceiling of its own rather than the scale this call asked for`

const capped = (input: {readonly shot: Shot; readonly statedWidth: number; readonly scale: number}): string | null => {
  const {scale, shot, statedWidth} = input
  return Math.abs(shot.width - statedWidth * scale) <= ONE_PIXEL ? null : sayCapped({shot, statedWidth, scale})
}

const atItsOwnCeiling = (input: {
  readonly ref: DesignRef
  readonly shot: Shot
  readonly asked: number
  readonly reason: string
}): Effect.Effect<Exported> =>
  Effect.as(
    Log.warn(
      'design asked a Figma door for a design node at one scale and it exported at another, the picture stands at the scale it came back at',
      {
        door: FIGMA_DESKTOP_DOOR,
        ref: refName(input.ref),
        asked: input.asked,
        exported: input.shot.scale,
        width: input.shot.width,
        reason: input.reason,
      },
    ),
    {shot: input.shot},
  )

const shootDesign = (mcp: FigmaMcp, input: Parameters<DesignSource['shoot']>[0]): Effect.Effect<Exported> => {
  const unreached = (reason: string) =>
    unreachedShot({door: FIGMA_DESKTOP_DOOR, ref: input.ref, scale: input.scale, reason})
  if (input.scale !== ONE_TO_ONE) return unreached(SCALED)
  const statedWidth = input.statedWidth
  if (statedWidth === null || statedWidth <= NO_WIDTH) return unreached(UNSCALED)
  return mcp.call('get_screenshot', readNodeId(input.ref)).pipe(
    Effect.flatMap((answered) => {
      const shot = readShot(answered[0] ?? '', statedWidth)
      if (shot === null) return unreached(NOT_A_PNG)
      const ceiling = capped({shot, statedWidth, scale: input.scale})
      return ceiling === null
        ? Effect.succeed<Exported>({shot})
        : atItsOwnCeiling({ref: input.ref, shot, asked: input.scale, reason: ceiling})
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
