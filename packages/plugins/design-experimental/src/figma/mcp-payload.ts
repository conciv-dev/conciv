import {z} from 'zod'
import {Effect} from 'effect'
import {countRungs} from '../model/naming.js'
import type {FomNode} from '../model/nodes.js'
import type {McpStyles} from './mcp-context.js'
import {FIGMA_AGENT_MCP_NAME} from './agent-mcp.js'
import {Log} from '@conciv/backend-plugin-api/effect'
import {unreachedShot} from '../shots/design-shots.js'
import type {DesignRef, Pasted} from '../tools/schemas.js'
import type {DesignSource} from '../services/design-source.js'
import {type DesignError, designErrors} from '../errors/errors.js'
import {namesTheOpenDocument, pickShape, readMcpDesign} from './mcp-fom.js'
import {type McpShape, readMcpShapes, unexpandedUnder} from './mcp-metadata.js'
import {type AnswerSchema, AnswersSchema, TaggedSchema} from './figma-schema.js'
import {
  DOCUMENT_SOURCES,
  freshlyRead,
  type Instead,
  keepServed,
  keepUnreached,
  keepUnread,
  type Tree,
  type Unreached,
  type Unread,
} from '../model/tree.js'
import {
  type Coded,
  CONTEXT_CALL,
  DEFS_CALL,
  METADATA_CALL,
  namesInTheProse,
  readCodedStyles,
  spelling,
  statesANodesDocument,
  statesATable,
  THE_PARTS_ARE_A_CALL_AWAY,
  unexpandedNodes,
} from './mcp-code.js'

const FIGMA_AGENT_DESIGN_SOURCE = DOCUMENT_SOURCES.agent

export const PASTED_FIELD = 'document'

export const THE_THREE_CALLS: readonly string[] = [METADATA_CALL, CONTEXT_CALL, DEFS_CALL]

export const THE_TOOLS_THAT_TAKE_IT: readonly string[] = [
  'design_get',
  'design_check',
  "design_query from: 'stated'",
  "design_query from: 'drawn'",
]

const NOTHING_HANDED_IN = 0

const NOTHING_REFUSED: readonly Unread[] = []

const spoken = (answer: z.infer<typeof AnswerSchema>): string =>
  typeof answer === 'string' ? answer : JSON.stringify(answer)

const spokenParts = (answers: unknown): readonly string[] => {
  const handed = AnswersSchema.safeParse(answers).data
  if (handed === undefined) return []
  return Array.isArray(handed) ? handed.map(spoken) : [spoken(handed)]
}

export type HandedIn = {readonly parts: readonly string[]; readonly ref: DesignRef | null}

const taggedAnswers = (tagged: z.infer<typeof TaggedSchema>): HandedIn => ({
  parts: [...spokenParts(tagged.metadata), ...spokenParts(tagged.context), ...spokenParts(tagged.variables)],
  ref: tagged.file === undefined || tagged.node === undefined ? null : {file: tagged.file, node: tagged.node},
})

export const readHandedInAnswers = (pasted: Pasted): HandedIn | null => {
  const tagged = TaggedSchema.safeParse(pasted).data
  if (tagged !== undefined) return taggedAnswers(tagged)
  const parts = spokenParts(pasted)
  if (parts.length === NOTHING_HANDED_IN || parts.some(statesANodesDocument)) return null
  return {parts, ref: null}
}

const NO_STYLES: Readonly<Record<string, McpStyles>> = {}

const UNPICTURED =
  'it reads answers the caller handed in and get_screenshot was not among them, so there is no picture to export and nothing can be compared against one'

const TOKEN_FACTS = ['tokens'] as const

const CODE_FACTS = ['text', 'fills', 'autoLayout'] as const

const sayUnhanded = (call: string, what: string): string =>
  `the answers the caller handed in carry none from ${call}, so ${what}; the call to make is named in instead, and its answer goes back in ${PASTED_FIELD} beside the ones already here`

const UNHANDED_CONTEXT = sayUnhanded(
  CONTEXT_CALL,
  'this design source read the structure alone and no node of this design states what it says, what it paints or how it lays its children out',
)

const UNHANDED_DEFS = sayUnhanded(
  DEFS_CALL,
  'a class this design states as var(--name,fallback) is named by the class and never by the file that defines it, and a text style the design gives a node arrives only where the code answer wrote it out after the code',
)

const theAgentCanCall = (input: {readonly calls: readonly string[]; readonly ref: DesignRef}): Instead => ({
  mcp: FIGMA_AGENT_MCP_NAME,
  calls: [...input.calls],
  file: input.ref.file,
  node: input.ref.node,
  pass: PASTED_FIELD,
  tools: [...THE_TOOLS_THAT_TAKE_IT],
})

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
  instead: theAgentCanCall({calls: [input.call], ref: input.ref}),
})

const UNEXPANDED_PARTS = `${THE_PARTS_ARE_A_CALL_AWAY}; the answers the caller handed in state no parts for the nodes named here, so ${METADATA_CALL} is the call to make with each of their own ids, and those answers go back in ${PASTED_FIELD} beside the ones already here, where this design source grafts each one under the node it states`

const STATES_A_TREE = '<'

type Sorted = {
  readonly metadata: readonly string[]
  readonly code: readonly string[]
  readonly defs: readonly string[]
}

const sortedByShape = (parts: readonly string[]): Sorted => {
  const metadata: string[] = []
  const code: string[] = []
  const defs: string[] = []
  for (const part of parts) {
    if (part.trimStart().startsWith(STATES_A_TREE)) metadata.push(part)
    else if (statesATable(part)) defs.push(part)
    else code.push(part)
  }
  return {metadata, code, defs}
}

type Handed = {
  readonly ref: DesignRef
  readonly tagged: DesignRef | null
  readonly sorted: Sorted
  readonly coded: Coded | null
  readonly named: Readonly<Record<string, string>>
}

const whatItCarries = (sorted: Sorted): readonly string[] => [
  ...(sorted.metadata.length === NOTHING_HANDED_IN ? [] : [METADATA_CALL]),
  ...(sorted.code.length === NOTHING_HANDED_IN ? [] : [CONTEXT_CALL]),
  ...(sorted.defs.length === NOTHING_HANDED_IN ? [] : [DEFS_CALL]),
]

const CARRIED_NOTHING = 'nothing this design source reads'

const whatWasHandedIn = (parts: readonly string[], ref: DesignRef, tagged: DesignRef | null): Handed => {
  const sorted = sortedByShape(parts)
  const code = sorted.code.join('\n')
  return {
    ref,
    tagged,
    sorted,
    coded: sorted.code.length === NOTHING_HANDED_IN ? null : readCodedStyles(sorted.code, FIGMA_AGENT_DESIGN_SOURCE),
    named: {...spelling(sorted.defs), ...namesInTheProse(code)},
  }
}

const whatItDoesNotCarry = (handed: Handed): readonly Unread[] => {
  const {ref, sorted} = handed
  return [
    ...(handed.coded?.unread ?? NOTHING_REFUSED),
    ...(sorted.code.length === NOTHING_HANDED_IN
      ? [unhanded({facts: CODE_FACTS, call: CONTEXT_CALL, reason: UNHANDED_CONTEXT, ref})]
      : []),
    ...(sorted.defs.length === NOTHING_HANDED_IN
      ? [unhanded({facts: TOKEN_FACTS, call: DEFS_CALL, reason: UNHANDED_DEFS, ref})]
      : []),
  ]
}

const sayAnotherNode = (asked: string, read: string): Unreached => ({
  designSource: FIGMA_AGENT_DESIGN_SOURCE,
  reason: `the design names ${asked} and the ${METADATA_CALL} answer the caller handed in states ${read}, which is the node those answers are about, so ${read} was read and this design is evidence about it and not about ${asked}`,
})

const askedShape = (shapes: readonly McpShape[], handed: Handed): McpShape | null => {
  const own = pickShape(shapes, handed.ref.node)
  if (handed.tagged === null) return own
  const tagged = pickShape(shapes, handed.tagged.node)
  return namesTheOpenDocument(handed.ref.node) ? (tagged ?? own) : (own ?? tagged)
}

const readPayloadDesign = (handed: Handed): Effect.Effect<Tree<FomNode>, DesignError> =>
  Effect.gen(function* readHandedIn() {
    const {named, ref, sorted} = handed
    const shapes = readMcpShapes(sorted.metadata.join('\n'))
    const asked = askedShape(shapes, handed)
    const shape = asked ?? shapes[0]
    if (shape === undefined)
      return yield* Effect.fail(
        designErrors.PAYLOAD_UNHANDED({
          ref: `${ref.file}/${ref.node}`,
          missing: METADATA_CALL,
          carried: whatItCarries(sorted).join(', ') || CARRIED_NOTHING,
        }),
      )
    const design = readMcpDesign(shape, handed.coded?.styles ?? NO_STYLES, named, FIGMA_AGENT_DESIGN_SOURCE)
    const rungs = countRungs(design.tree.root)
    const unexpanded = unexpandedUnder(shape)
    yield* Log.info('a design was read from the Figma MCP answers the caller handed in', {
      file: ref.file,
      node: shape.id,
      asked: ref.node,
      carried: whatItCarries(sorted),
      named: Object.keys(named).length,
      binding: rungs.binding,
      styled: rungs.styled,
      bare: rungs.bare,
      nodes: design.absence.nodes,
      withoutStyles: design.absence.withoutStyles,
      metadataAnswers: sorted.metadata.length,
      unexpanded: unexpanded.length,
    })
    const sourced = keepUnreached(
      design.tree,
      namesTheOpenDocument(ref.node) || shape.id === ref.node ? [] : [sayAnotherNode(ref.node, shape.id)],
    )
    const unread = [
      ...whatItDoesNotCarry(handed),
      ...(unexpanded.length === NOTHING_HANDED_IN
        ? []
        : [unexpandedNodes({designSource: FIGMA_AGENT_DESIGN_SOURCE, nodes: unexpanded, reason: UNEXPANDED_PARTS})]),
    ]
    return keepServed(keepUnread(sourced, unread), freshlyRead(FIGMA_AGENT_DESIGN_SOURCE))
  })

export const figmaMcpPayloadSource = (handedIn: HandedIn): DesignSource => ({
  read: (input) => readPayloadDesign(whatWasHandedIn(handedIn.parts, input.ref, handedIn.ref)),
  shoot: (input) =>
    unreachedShot({
      designSource: FIGMA_AGENT_DESIGN_SOURCE,
      ref: input.ref,
      scale: input.scale,
      reason: UNPICTURED,
    }),
})
