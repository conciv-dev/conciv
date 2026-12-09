import {
  ChatEventType,
  codeModeActivity,
  codeModeRowId,
  type ChatEvent,
  type CodeModeCall,
  type CodeModeProgram,
} from '@conciv/types/chat-event-types'
import type {ChatMessage, ChatPart} from '@conciv/types/chat-message-types'
import type {PermissionReply} from '@conciv/types/chat-types'
import type {UiAnswerValue} from '@conciv/types/ui-types'
import {aborted} from './fake-channel.js'
import type {FakeAsk, FakeTool} from './fake-types.js'

export const NOT_APPROVED = 'the call was not approved'

const UI_TOOL = 'conciv_ui'

export type AskedCall = {
  readonly toolCallId: string
  readonly toolName: string
  readonly input: unknown
  readonly runId: string | null
}

type HostCall = {readonly toolCallId: string; readonly name: string; readonly input: unknown}

export type ExecuteDeps = {
  readonly tools: Readonly<Record<string, FakeTool>> | undefined
  readonly host: (call: HostCall, signal: AbortSignal) => Promise<ExecuteOutcome>
  readonly ask: (call: AskedCall, request: FakeAsk, signal: AbortSignal) => Promise<PermissionReply>
  readonly answer: (toolCallId: string, signal: AbortSignal) => Promise<UiAnswerValue>
}

export type ExecuteSink = {
  readonly emit: (event: ChatEvent) => void
  readonly part: (part: ChatPart) => void
  readonly row: (message: ChatMessage) => void
  readonly origin: CodeModeProgram['origin']
  readonly marker: Readonly<Record<string, unknown>>
  readonly messageId: string
  readonly runId: string | null
  readonly signal: AbortSignal
}

export type ExecuteOutcome =
  | {readonly kind: 'done'; readonly value: unknown}
  | {readonly kind: 'denied'}
  | {readonly kind: 'failed'; readonly message: string}
  | {readonly kind: 'stopped'}

type Settled = {readonly content: string; readonly outcome: 'complete' | 'error' | 'denied' | 'cancelled'}

function readResources(input: unknown): string {
  if (typeof input !== 'object' || input === null) return ''
  return Object.values(input)
    .flatMap((value) => (typeof value === 'string' || typeof value === 'number' ? [String(value)] : []))
    .join(', ')
}

function askTitle(name: string, input: unknown, request: FakeAsk): string {
  if (request.title !== undefined) return request.title
  const resources = readResources(input)
  return resources === '' ? name : `${name} ${resources}`
}

function resultMetadata(settled: Settled, base: Record<string, unknown>): Record<string, unknown> {
  if (settled.outcome === 'complete') return base
  if (settled.outcome === 'denied') return {...base, tanstack: {state: 'output-error', toolResultOutcome: 'denied'}}
  if (settled.outcome === 'cancelled')
    return {...base, tanstack: {state: 'output-error', toolResultOutcome: 'cancelled'}}
  return {...base, tanstack: {state: 'output-error'}}
}

function resultPart(toolCallId: string, settled: Settled): ChatPart {
  if (settled.outcome === 'complete')
    return {type: 'tool-result', toolCallId, content: settled.content, state: 'complete'}
  if (settled.outcome === 'denied')
    return {type: 'tool-result', toolCallId, content: settled.content, state: 'error', outcome: 'denied'}
  if (settled.outcome === 'cancelled')
    return {type: 'tool-result', toolCallId, content: settled.content, state: 'error', outcome: 'cancelled'}
  return {type: 'tool-result', toolCallId, content: settled.content, state: 'error'}
}

function beginCall(sink: ExecuteSink, toolCallId: string, name: string, input: unknown): number {
  const start = Date.now()
  const metadata = {...sink.marker, time: {start}}
  const args = JSON.stringify(input ?? {})
  sink.emit({
    type: ChatEventType.TOOL_CALL_START,
    toolCallId,
    toolCallName: name,
    parentMessageId: sink.messageId,
    metadata,
  })
  sink.emit({type: ChatEventType.TOOL_CALL_ARGS, toolCallId, delta: args})
  sink.emit({type: ChatEventType.TOOL_CALL_END, toolCallId, metadata: sink.marker})
  sink.part({type: 'tool-call', id: toolCallId, name, arguments: args, input, state: 'input-complete', metadata})
  return start
}

function showProgram(sink: ExecuteSink, program: CodeModeProgram): void {
  const id = codeModeRowId(program.job)
  sink.emit(codeModeActivity.snapshot(id, program))
  sink.row({
    id,
    role: 'activity',
    parts: [{type: 'activity', activityType: codeModeActivity.activityType, content: program}],
  })
}

function settledCall(call: CodeModeCall, outcome: ExecuteOutcome): CodeModeCall {
  const end = Date.now()
  const time = {...call.time, end}
  if (outcome.kind === 'done') return {...call, status: 'succeeded', result: outcome.value, time}
  if (outcome.kind === 'denied') return {...call, status: 'failed', error: NOT_APPROVED, outcome: 'denied', time}
  if (outcome.kind === 'failed') return {...call, status: 'failed', error: outcome.message, time}
  return {
    ...call,
    status: 'failed',
    error: 'The program was stopped before this call finished',
    outcome: 'cancelled',
    time,
  }
}

function endedStatus(outcome: ExecuteOutcome): CodeModeProgram['status'] {
  if (outcome.kind === 'done') return 'succeeded'
  return outcome.kind === 'stopped' ? 'cancelled' : 'failed'
}

function endCall(sink: ExecuteSink, toolCallId: string, start: number, settled: Settled): void {
  const metadata = resultMetadata(settled, {...sink.marker, time: {start, end: Date.now()}})
  sink.emit({
    type: ChatEventType.TOOL_CALL_RESULT,
    messageId: sink.messageId,
    toolCallId,
    content: settled.content,
    metadata,
  })
  sink.part(resultPart(toolCallId, settled))
}

const STOPPED_CALL = 'the call was stopped'

function stopped(signal: AbortSignal): Promise<'stopped'> {
  return aborted(signal).then(() => 'stopped' as const)
}

async function invoke(tool: FakeTool, input: unknown): Promise<ExecuteOutcome> {
  try {
    const value: unknown = (await tool.run?.(input)) ?? {}
    return {kind: 'done', value}
  } catch (error) {
    return {kind: 'failed', message: error instanceof Error ? error.message : String(error)}
  }
}

async function allowed(deps: ExecuteDeps, sink: ExecuteSink, call: AskedCall, request: FakeAsk) {
  const decision = await deps.ask(call, request, sink.signal)
  if (sink.signal.aborted) return {kind: 'stopped' as const}
  return decision === 'reject' ? {kind: 'denied' as const} : undefined
}

async function runTool(
  deps: ExecuteDeps,
  sink: ExecuteSink,
  childId: string,
  name: string,
  input: unknown,
): Promise<ExecuteOutcome> {
  const tool = deps.tools?.[name]
  if (tool === undefined && name === UI_TOOL) {
    const value = await deps.answer(childId, sink.signal)
    return {kind: 'done', value: {answered: true, value}}
  }
  if (tool === undefined) return deps.host({toolCallId: childId, name, input}, sink.signal)
  if (tool.ask === undefined) return invoke(tool, input)
  const call = {toolCallId: childId, toolName: askTitle(name, input, tool.ask), input, runId: sink.runId}
  return (await allowed(deps, sink, call, tool.ask)) ?? invoke(tool, input)
}

export async function executeTool(
  deps: ExecuteDeps,
  sink: ExecuteSink,
  call: {readonly id: string; readonly name: string; readonly input: unknown},
): Promise<ExecuteOutcome> {
  const childId = `call_${call.id}`
  const job = `cm_${call.id}`
  const program = `return await external_${call.name}(${JSON.stringify(call.input)})`
  const outerStart = beginCall(sink, call.id, 'execute_typescript', {typescriptCode: program})
  const child: CodeModeCall = {
    id: childId,
    name: call.name,
    args: call.input,
    status: 'running',
    time: {start: Date.now()},
  }
  const running: CodeModeProgram = {
    job,
    toolCallId: call.id,
    origin: sink.origin,
    status: 'running',
    calls: [child],
    console: [],
  }
  showProgram(sink, running)
  const raced = await Promise.race([runTool(deps, sink, childId, call.name, call.input), stopped(sink.signal)])
  const outcome: ExecuteOutcome = raced === 'stopped' || sink.signal.aborted ? {kind: 'stopped'} : raced
  showProgram(sink, {...running, status: endedStatus(outcome), calls: [settledCall(child, outcome)]})
  if (outcome.kind === 'stopped') {
    if (sink.runId === null)
      endCall(sink, call.id, outerStart, {content: JSON.stringify({error: STOPPED_CALL}), outcome: 'cancelled'})
    return outcome
  }
  if (outcome.kind === 'denied') {
    endCall(sink, call.id, outerStart, {
      content: JSON.stringify({success: false, error: {message: NOT_APPROVED}, job}),
      outcome: 'denied',
    })
    return outcome
  }
  if (outcome.kind === 'failed') {
    endCall(sink, call.id, outerStart, {
      content: JSON.stringify({success: false, error: {message: outcome.message}, job}),
      outcome: 'error',
    })
    return outcome
  }
  endCall(sink, call.id, outerStart, {
    content: JSON.stringify({success: true, result: outcome.value, job}),
    outcome: 'complete',
  })
  return outcome
}
