import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {Effect} from 'effect'
import {z} from 'zod'
import {designErrors} from '../../src/errors/errors.js'
import {readCallBound, type FigmaMcp, type McpTool} from '../../src/figma/mcp-server.js'
import {ONE_PIXEL_PNG} from './shots.js'

const RecordedSchema = z.record(
  z.string(),
  z.object({content: z.array(z.object({type: z.string(), text: z.string().optional()}).loose())}),
)

const PARTS: Readonly<Record<McpTool, string>> = {
  get_metadata: 'metadata',
  get_design_context: 'context',
  get_variable_defs: 'variables',
  get_screenshot: 'screenshot',
}

export const buttonRef = {file: 'the open document', node: '2423:2754'}

export const recordedMcp = (): FigmaMcp => {
  const file = fileURLToPath(new URL('../fixtures/figma-mcp/button.json', import.meta.url))
  const recorded = RecordedSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
  return {
    call: (tool) =>
      Effect.succeed(
        (recorded[PARTS[tool]]?.content ?? []).flatMap((part) => (part.text === undefined ? [] : [part.text])),
      ),
  }
}

export const picturingMcp = (): FigmaMcp => {
  const answering = recordedMcp()
  return {
    call: (tool, node) => (tool === 'get_screenshot' ? Effect.succeed([ONE_PIXEL_PNG]) : answering.call(tool, node)),
  }
}

export const boundedContextMcp = (): FigmaMcp => {
  const answering = recordedMcp()
  return {
    call: (tool, node) =>
      tool === 'get_design_context'
        ? Effect.fail(designErrors.FIGMA_BOUNDED({call: tool, ms: readCallBound(tool)}))
        : answering.call(tool, node),
  }
}

export const silentContextMcp = (): FigmaMcp => {
  const answering = recordedMcp()
  return {
    call: (tool, node) =>
      tool === 'get_design_context'
        ? Effect.fail(designErrors.SOURCE_UNREACHABLE({ref: 'get_design_context did not answer'}))
        : answering.call(tool, node),
  }
}
