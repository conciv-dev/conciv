import type {JSX} from 'solid-js'
import {isEqual, keyBy, range} from 'es-toolkit'
import {foldCodeModeRows} from '@conciv/types/code-mode-rows'
import {foldPermissionRows} from '@conciv/types/permission-rows'
import type {ToolCardEntry} from '../tools/primitives/define-toolkit.js'
import {partIsModelOnly} from '../primitives/message-part/part-visibility.js'
import {
  type ChatMessage,
  type ChatPart,
  isOutsideCallMetadata,
  type ToolCallPart,
  type ToolResultPart,
} from '@conciv/types/chat-message-types'

export type ToolCallPartWithParent = ToolCallPart & {metadata?: {parentToolCallId?: unknown}}

export function readParentToolCallId(part: ChatPart): string | null {
  if (part.type !== 'tool-call') return null
  const {metadata} = part
  if (typeof metadata !== 'object' || metadata === null || !('parentToolCallId' in metadata)) return null
  return typeof metadata.parentToolCallId === 'string' ? metadata.parentToolCallId : null
}

export function childCallsFor(parts: ReadonlyArray<ChatPart>, parentId: string): ToolCallPart[] {
  return parts.filter(
    (part): part is ToolCallPart => part.type === 'tool-call' && readParentToolCallId(part) === parentId,
  )
}

export type Turn = {
  key: string
  role: ChatMessage['role']
  parts: ChatPart[]
  messages: readonly ChatMessage[]
  before: ChatMessage | undefined
  start: number
  end: number
}

export function coalesceTurns(messages: ReadonlyArray<ChatMessage>): Turn[] {
  return diffTurns([], [], messages)
}

function turnMessages(messages: ReadonlyArray<ChatMessage>): ChatMessage[] {
  return foldPermissionRows(foldCodeModeRows(messages)).filter((message) => message.role !== 'activity')
}

type TurnBounds = {first: ChatMessage; start: number; end: number}

function turnBounds(messages: ReadonlyArray<ChatMessage>): TurnBounds[] {
  const bounds: TurnBounds[] = []
  messages.forEach((message, index) => {
    const last = bounds.at(-1)
    if (
      last &&
      message.role === 'assistant' &&
      last.first.role === 'assistant' &&
      !opensTurn(message, messages[index - 1])
    ) {
      last.end = index
      return
    }
    bounds.push({first: message, start: index, end: index})
  })
  return bounds
}

function opensTurn(message: ChatMessage, previous: ChatMessage | undefined): boolean {
  const conciv = message.metadata?.conciv
  return (conciv !== undefined && 'compaction' in conciv) || outsideRun(message) !== outsideRun(previous)
}

export function isOutsideTurn(turn: Turn | undefined): boolean {
  return readOutsideRun(turn) !== undefined
}

export function readOutsideRun(turn: Turn | undefined): string | undefined {
  return outsideRun(turn?.messages[0])
}

function outsideRun(message: ChatMessage | undefined): string | undefined {
  const call = message?.parts.find((part) => part.type === 'tool-call')
  return isOutsideCallMetadata(call?.metadata) ? call.metadata.conciv.run : undefined
}

function sameMessage(previous: ChatMessage | undefined, message: ChatMessage | undefined): boolean {
  if (previous === message) return true
  if (!previous || !message || previous.id !== message.id || previous.role !== message.role) return false
  return (
    isEqual(previous.parts, message.parts) &&
    isEqual(previous.metadata, message.metadata) &&
    isEqual(previous.createdAt, message.createdAt)
  )
}

function sourceUnchanged(
  bound: TurnBounds,
  prevMessages: ReadonlyArray<ChatMessage>,
  messages: ReadonlyArray<ChatMessage>,
): boolean {
  return range(Math.max(bound.start - 1, 0), bound.end + 1).every((index) =>
    sameMessage(prevMessages[index], messages[index]),
  )
}

function carriedKeys(prevTurns: ReadonlyArray<Turn>, live: ReadonlySet<string>): ReadonlyMap<string, string> {
  const carried = new Map<string, string>()
  for (const turn of prevTurns) {
    const opener = turn.messages[0]
    if (!opener) continue
    carried.set(opener.id, turn.key)
    if (live.has(opener.id) || turn.role !== 'assistant') continue
    const heir = turn.messages.find((message) => message.id !== opener.id && live.has(message.id))
    if (heir) carried.set(heir.id, turn.key)
  }
  return carried
}

function renamedKey(prev: Turn | undefined, bound: TurnBounds, live: ReadonlySet<string>): string | undefined {
  const opener = prev?.messages[0]
  if (!prev || !opener || prev.start !== bound.start) return undefined
  if (opener.role !== 'assistant' || bound.first.role !== 'assistant') return undefined
  return live.has(opener.id) ? undefined : prev.key
}

function buildTurn(messages: ReadonlyArray<ChatMessage>, bound: TurnBounds, key: string): Turn {
  const source = messages.slice(bound.start, bound.end + 1)
  return {
    key,
    role: bound.first.role,
    parts: source.flatMap((message) => message.parts),
    messages: source,
    before: messages[bound.start - 1],
    start: bound.start,
    end: bound.end,
  }
}

export function diffTurns(
  prevTurns: ReadonlyArray<Turn>,
  prevAll: ReadonlyArray<ChatMessage>,
  all: ReadonlyArray<ChatMessage>,
): Turn[] {
  const prevMessages = turnMessages(prevAll)
  const messages = turnMessages(all)
  const live = new Set(messages.map((message) => message.id))
  const carried = carriedKeys(prevTurns, live)
  return turnBounds(messages).map((bound, index) => {
    const prev = prevTurns[index]
    if (prev && prev.start === bound.start && prev.end === bound.end && sourceUnchanged(bound, prevMessages, messages))
      return prev
    return buildTurn(messages, bound, carried.get(bound.first.id) ?? renamedKey(prev, bound, live) ?? bound.first.id)
  })
}

export type GroupKey = `group-${string}`
export type GroupPath = readonly GroupKey[]

export type GroupByContext = {toolEntries?: ReadonlyArray<ToolCardEntry>; live?: boolean}

export type Grouper = (parts: ReadonlyArray<ChatPart>, context: GroupByContext) => ReadonlyArray<GroupPath | null>

export type Grouping = {grouper: Grouper; context: GroupByContext}

export type GroupNodeGroup = {
  type: 'group'
  key: GroupKey
  nodeKey: string
  idKey: string | undefined
  indices: readonly number[]
  children: readonly GroupNode[]
}

export type GroupNodePart = {
  type: 'part'
  index: number
  nodeKey: string
  idKey: string | undefined
}

export type GroupNode = GroupNodeGroup | GroupNodePart

export type GroupRenderProps = {
  node: GroupNodeGroup
  parts: () => readonly ChatPart[]
  resultFor: (toolCallId: string) => ToolResultPart | undefined
  sessionID?: string
  streaming: boolean
  folded?: boolean
  children?: JSX.Element
}

export type GroupEntry = {key: GroupKey; render: (props: GroupRenderProps) => JSX.Element}

export const CHAIN_GROUP_KEY: GroupKey = 'group-chain'

export const ROOT_PATH: GroupPath = []
export const CHAIN_PATH: GroupPath = [CHAIN_GROUP_KEY]

type GroupPartType = ChatPart['type'] | 'standalone-tool-call'

export type PartTypePaths = Partial<Readonly<Record<GroupPartType, GroupPath>>>

export function standaloneToolNames(context: GroupByContext): ReadonlySet<string> {
  const entries = context.toolEntries ?? []
  const names = [...new Set(entries.flatMap((entry) => [...entry.names]))]
  return new Set(names.filter((name) => entries.find((entry) => entry.names.includes(name))?.display === 'standalone'))
}

function isBlankTextual(part: ChatPart): boolean {
  if (part.type === 'text' || part.type === 'thinking') return part.content.trim().length === 0
  return false
}

function partTypeKey(part: ChatPart, standalone: ReadonlySet<string>): GroupPartType {
  if (part.type === 'tool-call' && standalone.has(part.name)) return 'standalone-tool-call'
  return part.type
}

function typePath(map: PartTypePaths, part: ChatPart, standalone: ReadonlySet<string>): GroupPath | null {
  const key = partTypeKey(part, standalone)
  if (key === 'standalone-tool-call') return map[key] ?? map['tool-call'] ?? null
  return map[key] ?? null
}

export function groupPartByType(map: PartTypePaths): Grouper {
  return (parts, context) => {
    const standalone = standaloneToolNames(context)
    return parts.map((part) => {
      if (isBlankTextual(part) || partIsModelOnly(part)) return null
      return typePath(map, part, standalone)
    })
  }
}

export const defaultGrouper: Grouper = groupPartByType({
  text: ROOT_PATH,
  image: ROOT_PATH,
  thinking: CHAIN_PATH,
  'tool-call': CHAIN_PATH,
  'standalone-tool-call': ROOT_PATH,
})

export function defaultGrouping(toolEntries: ReadonlyArray<ToolCardEntry>): Grouping {
  return {grouper: defaultGrouper, context: {toolEntries}}
}

type BuildFrame = {
  key: GroupKey
  nodeKey: string
  indices: number[]
  children: GroupNode[]
  nextChildIndex: number
  claimed: Set<string>
}

function makeFrame(key: GroupKey, nodeKey: string): BuildFrame {
  return {key, nodeKey, indices: [], children: [], nextChildIndex: 0, claimed: new Set()}
}

function makeChildNodeKey(parent: BuildFrame): string {
  const index = parent.nextChildIndex
  parent.nextChildIndex = index + 1
  return parent.nodeKey === '' ? String(index) : `${parent.nodeKey}.${index}`
}

function claimIdKey(frame: BuildFrame, id: string | undefined): string | undefined {
  if (id === undefined || frame.claimed.has(id)) return undefined
  frame.claimed.add(id)
  return `id:${id}`
}

function closeTop(stack: BuildFrame[], partIds: ReadonlyArray<string | undefined> | undefined): void {
  const closing = stack.pop()
  const parent = stack.at(-1)
  if (!closing || !parent) return
  const first = closing.indices[0]
  parent.children.push({
    type: 'group',
    key: closing.key,
    nodeKey: closing.nodeKey,
    idKey: claimIdKey(parent, first === undefined ? undefined : partIds?.[first]),
    indices: closing.indices,
    children: closing.children,
  })
}

function commonDepth(stack: ReadonlyArray<BuildFrame>, path: GroupPath): number {
  let common = 0
  while (common < stack.length - 1 && common < path.length) {
    const frame = stack[common + 1]
    if (!frame || frame.key !== path[common]) return common
    common += 1
  }
  return common
}

function openPath(stack: BuildFrame[], path: GroupPath): void {
  while (stack.length - 1 < path.length) {
    const parent = stack.at(-1)
    const key = path[stack.length - 1]
    if (!parent || key === undefined) return
    stack.push(makeFrame(key, makeChildNodeKey(parent)))
  }
}

export function buildGroupTree(
  paths: ReadonlyArray<GroupPath | null>,
  partIds?: ReadonlyArray<string | undefined>,
): readonly GroupNode[] {
  const root = makeFrame(CHAIN_GROUP_KEY, '')
  const stack: BuildFrame[] = [root]
  paths.forEach((path, index) => {
    if (path === null || path === undefined) return
    const common = commonDepth(stack, path)
    while (stack.length - 1 > common) closeTop(stack, partIds)
    openPath(stack, path)
    const top = stack.at(-1)
    if (!top) return
    top.children.push({type: 'part', index, nodeKey: makeChildNodeKey(top), idKey: claimIdKey(top, partIds?.[index])})
    for (const frame of stack.slice(1)) frame.indices.push(index)
  })
  while (stack.length > 1) closeTop(stack, partIds)
  return root.children
}

function readPartId(part: ChatPart): string | undefined {
  return part.type === 'tool-call' && part.id.length > 0 ? part.id : undefined
}

export function groupParts(
  parts: ReadonlyArray<ChatPart>,
  grouper: Grouper,
  context: GroupByContext,
): readonly GroupNode[] {
  return buildGroupTree(grouper(parts, context), parts.map(readPartId))
}

type StickyMemo = {
  parts: ReadonlyArray<ChatPart>
  context: GroupByContext
  paths: ReadonlyArray<GroupPath | null>
}

function sameGroupContext(left: GroupByContext, right: GroupByContext): boolean {
  return left.toolEntries === right.toolEntries && left.live === right.live
}

function sharedPrefixLength(previous: ReadonlyArray<ChatPart>, next: ReadonlyArray<ChatPart>): number {
  const limit = Math.min(previous.length, next.length)
  let shared = 0
  while (shared < limit && previous[shared] === next[shared]) shared += 1
  return shared
}

function reusableLength(memo: StickyMemo | undefined, parts: ReadonlyArray<ChatPart>, context: GroupByContext): number {
  if (!memo || !sameGroupContext(memo.context, context)) return 0
  return sharedPrefixLength(memo.parts, parts)
}

export function stickyGrouper(grouper: Grouper): Grouper {
  let memo: StickyMemo | undefined
  return (parts, context) => {
    const reused = reusableLength(memo, parts, context)
    const arrivals = Array.from({length: parts.length - reused}, (_, offset) => {
      const index = reused + offset
      const arrival = index === parts.length - 1 ? parts : parts.slice(0, index + 1)
      return grouper(arrival, context)[index] ?? null
    })
    const paths = [...(memo?.paths.slice(0, reused) ?? []), ...arrivals]
    memo = {parts, context, paths}
    return paths
  }
}

export function shareGroupNodes(previous: readonly GroupNode[], next: readonly GroupNode[]): readonly GroupNode[] {
  const byIdentity = keyBy(previous, groupNodeIdentity)
  const shared = next.map((node) => sharedNode(byIdentity[groupNodeIdentity(node)], node))
  return shared.length === previous.length && shared.every((node, index) => node === previous[index])
    ? previous
    : shared
}

function sharedNode(previous: GroupNode | undefined, next: GroupNode): GroupNode {
  if (previous === undefined || previous.idKey !== next.idKey) return next
  if (previous.type === 'group' && next.type === 'group' && previous.key === next.key)
    return sharedGroup(previous, next)
  return isEqual(previous, next) ? previous : next
}

function sharedGroup(previous: GroupNodeGroup, next: GroupNodeGroup): GroupNodeGroup {
  const children = shareGroupNodes(previous.children, next.children)
  return children === previous.children && isEqual(previous.indices, next.indices) ? previous : {...next, children}
}

export function groupNodeIdentity(node: GroupNode): string {
  return `${node.type}:${node.nodeKey}`
}

export function lastGroupedIndex(nodes: readonly GroupNode[]): number {
  const last = nodes.at(-1)
  if (!last) return -1
  return last.type === 'part' ? last.index : (last.indices.at(-1) ?? -1)
}

export function groupEntryFor(entries: ReadonlyArray<GroupEntry>, key: GroupKey): GroupEntry | undefined {
  return entries.find((entry) => entry.key === key)
}

export function isReplyText(part: ChatPart): boolean {
  return part.type === 'text' && part.content.trim().length > 0
}

type ResultPairing = {byCallId: Map<string, ToolResultPart>; hiddenResultIds: Set<string>}

export function pairResults(parts: ReadonlyArray<ChatPart>): ResultPairing {
  const callIds = new Set(parts.flatMap((part) => (part.type === 'tool-call' && part.id.length > 0 ? [part.id] : [])))
  const results = parts.filter(
    (part): part is ToolResultPart => part.type === 'tool-result' && part.toolCallId.length > 0,
  )
  const byCallId = new Map(results.map((part) => [part.toolCallId, part]))
  const hiddenResultIds = new Set(results.map((part) => part.toolCallId).filter((id) => callIds.has(id)))
  return {byCallId, hiddenResultIds}
}
