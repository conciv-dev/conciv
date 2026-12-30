import {z} from 'zod'
import {type DesignRef, DesignRefSchema, type Ref} from './ref.js'

const UnreadFactSchema = z.enum([
  'text',
  'fills',
  'autoLayout',
  'clips',
  'stroke',
  'effects',
  'opacity',
  'reflow',
  'sizing',
  'constraints',
  'tokens',
  'ink',
  'children',
])

export type UnreadFact = z.infer<typeof UnreadFactSchema>

const InsteadSchema = z.object({
  mcp: z.string().min(1),
  calls: z.array(z.string().min(1)).min(1),
  file: z.string().min(1),
  node: z.string().min(1),
  pass: z.string().min(1),
  tools: z.array(z.string().min(1)).min(1),
})

export type Instead = z.infer<typeof InsteadSchema>

const UNREAD_BY_A_DESIGN_SOURCE = {
  frame: DesignRefSchema.optional(),
  facts: z.array(UnreadFactSchema).min(1),
  reason: z.string().min(1),
  designSource: z.string().min(1),
  call: z.string().min(1),
  nodes: z.array(z.string().min(1)).min(1).optional(),
  instead: InsteadSchema.optional(),
}

export const UnreadSchema = z.discriminatedUnion('how', [
  z.object({...UNREAD_BY_A_DESIGN_SOURCE, how: z.literal('bounded'), deadline: z.number().int().positive()}),
  z.object({...UNREAD_BY_A_DESIGN_SOURCE, how: z.literal('refused')}),
  z.object({...UNREAD_BY_A_DESIGN_SOURCE, how: z.literal('unreadable')}),
  z.object({...UNREAD_BY_A_DESIGN_SOURCE, how: z.literal('unshaped'), shape: z.string().min(1)}),
  z.object({...UNREAD_BY_A_DESIGN_SOURCE, how: z.literal('unparsed'), detail: z.string().min(1)}),
  z.object({...UNREAD_BY_A_DESIGN_SOURCE, how: z.literal('unasked')}),
  z.object({...UNREAD_BY_A_DESIGN_SOURCE, how: z.literal('unspoken'), nodes: z.array(z.string().min(1)).min(1)}),
  z.object({...UNREAD_BY_A_DESIGN_SOURCE, how: z.literal('uncarried')}),
])

export type Unread = z.infer<typeof UnreadSchema>

export const PAGE_REPLY_LIMIT =
  'the reading at this width did not fit in what one page reply may carry, so the page never sent it'

export const UnservedSchema = z.object({
  width: z.number().int().positive(),
  instead: z.number().int().positive().nullable(),
  reason: z.string().min(1),
})

export type Unserved = z.infer<typeof UnservedSchema>

export const cutByTransport = (one: Unserved): one is Unserved & {reason: typeof PAGE_REPLY_LIMIT} =>
  one.reason === PAGE_REPLY_LIMIT

export const UnreachedSchema = z.object({designSource: z.string().min(1), reason: z.string().min(1)})

export type Unreached = z.infer<typeof UnreachedSchema>

export const THE_DESIGN_SOURCE = 'the design source'

export const NOTHING_UNREACHED: readonly Unreached[] = []

export const NOTHING_UNREAD: readonly Unread[] = []

export const DOCUMENT_SOURCES = Object.freeze({
  rest: 'the Figma REST API',
  browser: 'the Figma editor in a browser',
  file: 'the design document on disk',
  pasted: 'the pasted design',
  desktop: 'the Figma desktop server',
  agent: 'the Figma MCP the agent holds',
  unknown: 'unknown',
})

const A_READ_OF_A_DOCUMENT = {
  readerFormat: z.union([z.number().int().nonnegative(), z.literal('unknown')]),
  readerStatus: z.enum(['current', 'older', 'newer', 'unknown']),
  designSource: z.string().min(1),
  age: z.number().int().nonnegative(),
}

const WHY_IT_WAS_NEVER_CHECKED = {why: z.string().min(1)}

const DocumentReadSchema = z.discriminatedUnion('read', [
  z.object({...A_READ_OF_A_DOCUMENT, read: z.literal('fresh')}),
  z.object({...A_READ_OF_A_DOCUMENT, read: z.literal('stored')}),
  z.object({...A_READ_OF_A_DOCUMENT, ...WHY_IT_WAS_NEVER_CHECKED, read: z.literal('unchecked')}),
])

const A_SUPPLEMENT = {supplement: DocumentReadSchema.optional()}

const ServedSchema = z.discriminatedUnion('read', [
  z.object({...A_READ_OF_A_DOCUMENT, ...A_SUPPLEMENT, read: z.literal('fresh')}),
  z.object({...A_READ_OF_A_DOCUMENT, ...A_SUPPLEMENT, read: z.literal('stored')}),
  z.object({
    ...A_READ_OF_A_DOCUMENT,
    ...WHY_IT_WAS_NEVER_CHECKED,
    ...A_SUPPLEMENT,
    read: z.literal('unchecked'),
  }),
])

export type Served = z.infer<typeof ServedSchema>

const A_READ_OF_A_FRAME = {...A_READ_OF_A_DOCUMENT, ...A_SUPPLEMENT, frame: DesignRefSchema}

export const ServedFrameSchema = z.discriminatedUnion('read', [
  z.object({...A_READ_OF_A_FRAME, read: z.literal('fresh')}),
  z.object({...A_READ_OF_A_FRAME, read: z.literal('stored')}),
  z.object({...A_READ_OF_A_FRAME, ...WHY_IT_WAS_NEVER_CHECKED, read: z.literal('unchecked')}),
])

export type ServedFrame = z.infer<typeof ServedFrameSchema>

const NOTHING_SERVED: readonly ServedFrame[] = []

export const servedToFrame = (input: {
  readonly frame: DesignRef
  readonly served: Served | undefined
}): readonly ServedFrame[] => (input.served === undefined ? NOTHING_SERVED : [{...input.served, frame: input.frame}])

export const JUST_READ = 0

export const READER_FORMAT = 2

export const freshlyRead = (designSource: string): Served => ({
  designSource,
  read: 'fresh',
  age: JUST_READ,
  readerFormat: READER_FORMAT,
  readerStatus: 'current',
})

const NO_DESIGN_SOURCES = 0

const NOTHING_SAID = 0

export type Tree<N> = {
  readonly root: N
  readonly byKey: Readonly<Record<string, N>>
  readonly unread?: readonly Unread[]
  readonly unreached?: readonly Unreached[]
  readonly served?: Served
}

export const keepServed = <N>(tree: Tree<N>, served: Served | undefined): Tree<N> =>
  served === undefined ? tree : {...tree, served}

export const keepUnread = <N>(tree: Tree<N>, said: readonly Unread[]): Tree<N> =>
  said.length === NOTHING_SAID ? tree : {...tree, unread: [...(tree.unread ?? []), ...said]}

export const keepUnreached = <N>(tree: Tree<N>, designSources: readonly Unreached[]): Tree<N> =>
  designSources.length === NO_DESIGN_SOURCES
    ? tree
    : {...tree, unreached: [...(tree.unreached ?? []), ...designSources]}

declare const fingerprint: unique symbol

export type Fingerprint = string & {readonly [fingerprint]: true}

export function readFingerprint(value: string): Fingerprint
export function readFingerprint(value: string): string {
  return value
}

export type Identified = {readonly key: string; readonly fingerprint: Fingerprint | null}

export type Deadline = {readonly ms: number}

export type Answer<A> = {readonly value: A; readonly complete: boolean; readonly pending: readonly Ref[]}
