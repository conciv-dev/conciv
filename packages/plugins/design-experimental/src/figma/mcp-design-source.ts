import {Buffer} from 'node:buffer'
import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect, Result} from 'effect'
import {parseSync} from 'oxc-parser'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {FomNode} from '../model/nodes.js'
import {readPngSize, type Shot} from '../model/shot.js'
import {JUST_READ, keepServed, type Served, type Tree, type Unread, type UnreadFact} from '../model/tree.js'
import type {DesignSource, Exported} from '../services/design-source.js'
import {unreachedShot} from '../shots/design-shots.js'
import type {DesignRef} from '../tools/schemas.js'
import {readMcpStyles, type McpStyles} from './mcp-context.js'
import {variableKey} from './mcp-facts.js'
import {pickShape, readMcpDesign} from './mcp-fom.js'
import {readMcpShapes} from './mcp-metadata.js'
import {refName} from './figma-api.js'
import {readCallBound, type FigmaMcp, type McpTool} from './mcp-server.js'

const CONTEXT_FILE = 'the design context the Figma desktop server sent'

export const FIGMA_DESKTOP_DOOR = 'the Figma desktop server'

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

const BOUNDED =
  'get_design_context was still reading the open document when the bound this door puts on it ran out, so the design was read from get_metadata and get_variable_defs alone; the design is thin because the call was cut short, not because the node states nothing'

const REFUSED =
  'get_design_context refused the node, so the design was read from get_metadata and get_variable_defs alone'

const UNREADABLE =
  'get_design_context answered with no readable code, so the design was read from get_metadata and get_variable_defs alone'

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

const styledBy = (code: string): Readonly<Record<string, McpStyles>> | null => {
  if (code.trimStart().startsWith(XML_ANSWER)) return null
  const parsed = parseSync('design-context.tsx', code, {sourceType: 'module', lang: 'tsx'})
  const [error] = parsed.errors
  return error === undefined ? readMcpStyles(parsed.program, code) : null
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

const unreadable = (): Unread => ({
  ...unreadBy(FIGMA_DESKTOP_DOOR, CONTEXT_CALL),
  how: 'unreadable',
  reason: UNREADABLE,
})

const readCode = (mcp: FigmaMcp, node: string): Effect.Effect<Coded> =>
  Effect.gen(function* readContext() {
    const asked = yield* Effect.result(mcp.call(CONTEXT_CALL, node))
    if (Result.isFailure(asked))
      return {
        styles: null,
        unread: asked.failure.code === BOUNDED_CODE ? boundedOut() : refusedIt(asked.failure.message),
      }
    const styles = styledBy(asked.success[0] ?? '')
    return {styles, unread: styles === null ? unreadable() : null}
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
      textWithoutContent: design.absence.textWithoutContent,
    })
    const served = keepServed(design.tree, FRESHLY_READ)
    return coded.unread === null ? served : {...served, unread: coded.unread}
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
