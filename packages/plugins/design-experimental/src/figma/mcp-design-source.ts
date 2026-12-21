import {Buffer} from 'node:buffer'
import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect, Result} from 'effect'
import {parseSync} from 'oxc-parser'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {FomNode} from '../model/nodes.js'
import {readPngSize, type Shot} from '../model/shot.js'
import type {Tree, Unread, UnreadFact} from '../model/tree.js'
import type {DesignSource, Exported} from '../services/design-source.js'
import {unreachedShot} from '../shots/design-shots.js'
import type {DesignRef} from '../tools/schemas.js'
import {readMcpStyles, type McpStyles} from './mcp-context.js'
import {variableKey} from './mcp-facts.js'
import {pickShape, readMcpDesign} from './mcp-fom.js'
import {readMcpShapes} from './mcp-metadata.js'
import type {FigmaMcp} from './mcp-server.js'

const CONTEXT_FILE = 'the design context the Figma desktop server sent'

export const FIGMA_DESKTOP_DOOR = 'the Figma desktop server'

const ONE_TO_ONE = 1

const SCALED = 'it exports a node at the scale the open document renders it, and at no other scale'

const NOT_A_PNG = 'get_screenshot answered with something that is not a PNG'

const LATE = 'get_screenshot did not answer inside the budget this call gave it'

const NO_STYLES: Readonly<Record<string, McpStyles>> = {}

const CODE_TOOL_FACTS: readonly UnreadFact[] = ['text', 'fills', 'autoLayout']

const UNANSWERED =
  'get_design_context did not answer, so the design was read from get_metadata and get_variable_defs alone'

const UNREADABLE =
  'get_design_context answered with no readable code, so the design was read from get_metadata and get_variable_defs alone'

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

type Coded = {readonly styles: Readonly<Record<string, McpStyles>> | null; readonly reason: string}

const readCode = (mcp: FigmaMcp, node: string): Effect.Effect<Coded> =>
  Effect.gen(function* () {
    const asked = yield* Effect.result(mcp.call('get_design_context', node))
    if (Result.isFailure(asked)) return {styles: null, reason: UNANSWERED}
    const styles = styledBy(asked.success[0] ?? '')
    return {styles, reason: UNREADABLE}
  })

const degraded = (reason: string): Unread => ({facts: [...CODE_TOOL_FACTS], reason})

const readDesign = (mcp: FigmaMcp, ref: DesignRef): Effect.Effect<Tree<FomNode>, DesignError> =>
  Effect.gen(function* () {
    const node = readNodeId(ref)
    const metadata = yield* mcp.call('get_metadata', node)
    const defs = yield* mcp.call('get_variable_defs', node)
    const shape = pickShape(readMcpShapes(metadata.join('\n')), node)
    if (shape === null) return yield* Effect.fail(unreachable(ref, 'the open document holds no such node'))
    const coded = yield* readCode(mcp, node)
    if (coded.styles === null)
      yield* Log.warn('the Figma desktop server sent no design context, the design carries structure only', {
        node,
        file: CONTEXT_FILE,
        reason: coded.reason,
      })
    const design = readMcpDesign(shape, coded.styles ?? NO_STYLES, spelling(defs))
    yield* Log.info('a design was read from the Figma desktop server', {
      node,
      nodes: design.absence.nodes,
      withoutStyles: design.absence.withoutStyles,
      textWithoutContent: design.absence.textWithoutContent,
    })
    return coded.styles === null ? {...design.tree, unread: degraded(coded.reason)} : design.tree
  })

const readShot = (raw: string): Shot | null => {
  const bytes = new Uint8Array(Buffer.from(raw, 'base64'))
  const size = readPngSize(bytes)
  return size === null ? null : {bytes, width: size.width, height: size.height, scale: ONE_TO_ONE}
}

const shootDesign = (mcp: FigmaMcp, input: Parameters<DesignSource['shoot']>[0]): Effect.Effect<Exported> => {
  const unreached = (reason: string) =>
    unreachedShot({door: FIGMA_DESKTOP_DOOR, ref: input.ref, scale: input.scale, reason})
  if (input.scale !== ONE_TO_ONE) return unreached(SCALED)
  return mcp.call('get_screenshot', readNodeId(input.ref)).pipe(
    Effect.flatMap((answered) => {
      const shot = readShot(answered[0] ?? '')
      return shot === null ? unreached(NOT_A_PNG) : Effect.succeed<Exported>({shot})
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
