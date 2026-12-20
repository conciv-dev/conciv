import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect} from 'effect'
import {parseSync} from 'oxc-parser'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import type {FomNode} from '../model/nodes.js'
import type {Tree} from '../model/tree.js'
import type {DesignSource} from '../services/design-source.js'
import type {DesignRef} from '../tools/schemas.js'
import {readMcpStyles, type McpStyles} from './mcp-context.js'
import {variableKey} from './mcp-facts.js'
import {pickShape, readMcpDesign} from './mcp-fom.js'
import {readMcpShapes} from './mcp-metadata.js'
import type {FigmaMcp} from './mcp-server.js'

const CONTEXT_FILE = 'the design context the Figma desktop server sent'

const NO_STYLES: Readonly<Record<string, McpStyles>> = {}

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

const readDesign = (mcp: FigmaMcp, ref: DesignRef): Effect.Effect<Tree<FomNode>, DesignError> =>
  Effect.gen(function* () {
    const node = readNodeId(ref)
    const [metadata, context, defs] = yield* Effect.all(
      [mcp.call('get_metadata', node), mcp.call('get_design_context', node), mcp.call('get_variable_defs', node)],
      {concurrency: 'unbounded'},
    )
    const shape = pickShape(readMcpShapes(metadata.join('\n')), node)
    if (shape === null) return yield* Effect.fail(unreachable(ref, 'the open document holds no such node'))
    const styles = styledBy(context[0] ?? '')
    if (styles === null)
      yield* Log.warn('the Figma desktop server sent no design context, the design carries structure only', {
        node,
        file: CONTEXT_FILE,
      })
    const design = readMcpDesign(shape, styles ?? NO_STYLES, spelling(defs))
    yield* Log.info('a design was read from the Figma desktop server', {
      node,
      nodes: design.absence.nodes,
      withoutStyles: design.absence.withoutStyles,
      textWithoutContent: design.absence.textWithoutContent,
    })
    return design.tree
  })

export const mcpDesignSource = (mcp: FigmaMcp): DesignSource => ({
  read: (input) =>
    'pasted' in input
      ? Effect.fail(designErrors.UNPARSED({file: CONTEXT_FILE, detail: 'a pasted design is read over the REST API'}))
      : readDesign(mcp, input.ref),
})
