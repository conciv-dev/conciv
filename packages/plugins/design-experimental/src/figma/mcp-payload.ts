import {Log} from '@conciv/backend-plugin-api/effect'
import {Effect} from 'effect'
import {z} from 'zod'
import {designErrors, type DesignError} from '../errors/errors.js'
import {countRungs} from '../model/naming.js'
import type {FomNode} from '../model/nodes.js'
import {freshlyRead, keepServed, keepUnread, type Instead, type Tree, type Unread} from '../model/tree.js'
import type {DesignSource} from '../services/design-source.js'
import {unreachedShot} from '../shots/design-shots.js'
import type {DesignRef, Pasted} from '../tools/schemas.js'
import {FIGMA_AGENT_MCP_NAME} from './agent-mcp.js'
import {CONTEXT_CALL, DEFS_CALL, METADATA_CALL, readCodedStyles, spelling, type Coded} from './mcp-code.js'
import type {McpStyles} from './mcp-context.js'
import {pickShape, readMcpDesign} from './mcp-fom.js'
import {readMcpShapes} from './mcp-metadata.js'

const FIGMA_AGENT_DESIGN_SOURCE = 'the Figma MCP the agent holds'

export const PASTED_FIELD = 'document'

const PayloadAnswerSchema = z.union([z.string(), z.array(z.string().min(1)).min(1)])

const FigmaMcpPayloadSchema = z.object({
  figma: z.literal('mcp'),
  file: z.string().trim().min(1),
  node: z.string().trim().min(1),
  metadata: PayloadAnswerSchema,
  context: PayloadAnswerSchema.nullish(),
  variables: z.union([PayloadAnswerSchema, z.record(z.string(), z.string())]).nullish(),
})

type FigmaMcpPayload = z.infer<typeof FigmaMcpPayloadSchema>

export const readFigmaMcpPayload = (pasted: Pasted): FigmaMcpPayload | null =>
  FigmaMcpPayloadSchema.safeParse(pasted).data ?? null

const NO_STYLES: Readonly<Record<string, McpStyles>> = {}

const UNPICTURED =
  'it reads a payload the caller handed in and get_screenshot was not part of it, so there is no picture to export and nothing can be compared against one'

const TOKEN_FACTS = ['tokens'] as const

const CODE_FACTS = ['text', 'fills', 'autoLayout'] as const

const UNHANDED_CONTEXT = `the payload the caller handed in carries no get_design_context answer, so this design source read the structure and the variable names alone and no node of this design states what it says, what it paints or how it lays its children out; the call the caller can make is named in instead, and its answer goes back in ${PASTED_FIELD} beside the two already here`

const UNHANDED_DEFS = `the payload the caller handed in carries no get_variable_defs answer, so a class this design states as var(--name,fallback) is read for the fallback it writes and never for the name, and no rung of the naming ladder can match it against a token the project names; the call the caller can make is named in instead, and its answer goes back in ${PASTED_FIELD} beside the two already here`

const theAgentCanCall = (input: {
  readonly calls: readonly string[]
  readonly file: string
  readonly node: string
}): Instead => ({
  mcp: FIGMA_AGENT_MCP_NAME,
  calls: [...input.calls],
  file: input.file,
  node: input.node,
  pass: PASTED_FIELD,
})

const spokenParts = (answer: FigmaMcpPayload['metadata'] | FigmaMcpPayload['variables']): readonly string[] => {
  if (answer === null || answer === undefined) return []
  if (typeof answer === 'string') return [answer]
  if (Array.isArray(answer)) return answer
  return [JSON.stringify(answer)]
}

const unhanded = (input: {
  readonly facts: readonly ['tokens'] | readonly ['text', 'fills', 'autoLayout']
  readonly call: string
  readonly reason: string
  readonly ref: DesignRef
}): Unread => ({
  facts: [...input.facts],
  how: 'unasked',
  designSource: FIGMA_AGENT_DESIGN_SOURCE,
  call: input.call,
  reason: input.reason,
  instead: theAgentCanCall({calls: [input.call], file: input.ref.file, node: input.ref.node}),
})

const NOTHING_HANDED_IN = 0

type Handed = {
  readonly ref: DesignRef
  readonly code: readonly string[]
  readonly defs: readonly string[]
  readonly coded: Coded | null
}

const handedRef = (payload: FigmaMcpPayload): DesignRef => ({
  file: payload.file,
  node: payload.node.replaceAll('-', ':'),
})

const whatWasHandedIn = (payload: FigmaMcpPayload): Handed => {
  const code = spokenParts(payload.context)
  return {
    ref: handedRef(payload),
    code,
    defs: spokenParts(payload.variables),
    coded: code.length === NOTHING_HANDED_IN ? null : readCodedStyles(code.join('\n'), FIGMA_AGENT_DESIGN_SOURCE),
  }
}

const whatItDoesNotCarry = (handed: Handed): readonly Unread[] => {
  const {code, coded, defs, ref} = handed
  const refused = coded?.unread ?? null
  return [
    ...(refused === null ? [] : [refused]),
    ...(code.length === NOTHING_HANDED_IN
      ? [unhanded({facts: CODE_FACTS, call: CONTEXT_CALL, reason: UNHANDED_CONTEXT, ref})]
      : []),
    ...(defs.length === NOTHING_HANDED_IN
      ? [unhanded({facts: TOKEN_FACTS, call: DEFS_CALL, reason: UNHANDED_DEFS, ref})]
      : []),
  ]
}

const whatItCarries = (handed: Handed): readonly string[] => [
  METADATA_CALL,
  ...(handed.code.length === NOTHING_HANDED_IN ? [] : [CONTEXT_CALL]),
  ...(handed.defs.length === NOTHING_HANDED_IN ? [] : [DEFS_CALL]),
]

const readPayloadDesign = (payload: FigmaMcpPayload): Effect.Effect<Tree<FomNode>, DesignError> =>
  Effect.gen(function* readHandedIn() {
    const handed = whatWasHandedIn(payload)
    const {ref} = handed
    const shape = pickShape(readMcpShapes(spokenParts(payload.metadata).join('\n')), ref.node)
    if (shape === null)
      return yield* Effect.fail(
        designErrors.SOURCE_UNREACHABLE({
          ref: `${ref.file}/${ref.node}: the ${METADATA_CALL} answer the caller handed in holds no such node`,
        }),
      )
    const design = readMcpDesign(
      shape,
      handed.coded?.styles ?? NO_STYLES,
      spelling(handed.defs),
      FIGMA_AGENT_DESIGN_SOURCE,
    )
    const rungs = countRungs(design.tree.root)
    yield* Log.info('a design was read from the Figma MCP payload the caller handed in', {
      file: ref.file,
      node: ref.node,
      carried: whatItCarries(handed),
      binding: rungs.binding,
      styled: rungs.styled,
      bare: rungs.bare,
      nodes: design.absence.nodes,
      withoutStyles: design.absence.withoutStyles,
    })
    return keepServed(keepUnread(design.tree, whatItDoesNotCarry(handed)), freshlyRead(FIGMA_AGENT_DESIGN_SOURCE))
  })

export const figmaMcpPayloadSource = (payload: FigmaMcpPayload): DesignSource => ({
  read: () => readPayloadDesign(payload),
  shoot: (input) =>
    unreachedShot({
      designSource: FIGMA_AGENT_DESIGN_SOURCE,
      ref: input.ref,
      scale: input.scale,
      reason: UNPICTURED,
    }),
})
