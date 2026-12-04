import {EventType, StreamProcessor, type StreamChunk} from '@tanstack/ai'
import {codeModeActivity, CodeModeProgramSchema, type CodeModeCall, type CodeModeProgram} from './chat-event-types.js'
import type {ChatMessage, ChatPart, ToolCallPart} from './chat-message-types.js'

const EXECUTE_TOOL_SUFFIX = 'execute_typescript'

type Row = {index: number; program: CodeModeProgram}

function readRow(message: ChatMessage, index: number): Row[] {
  if (message.role !== 'activity') return []
  const part = message.parts[0]
  if (part?.type !== 'activity' || part.activityType !== codeModeActivity.activityType) return []
  const program = CodeModeProgramSchema.safeParse(part.content)
  return program.success ? [{index, program: program.data}] : []
}

function isExecuteCall(part: ChatPart): part is ToolCallPart {
  return part.type === 'tool-call' && part.name.endsWith(EXECUTE_TOOL_SUFFIX)
}

type Call = {id: string; index: number; output: unknown}

function executeCalls(messages: readonly ChatMessage[]): Call[] {
  return messages.flatMap((message, index) =>
    message.parts.filter(isExecuteCall).map((part) => ({id: part.id, index, output: part.output})),
  )
}

function namesJob(output: unknown, job: string): boolean {
  if (typeof output === 'string') return output.includes(`"job":"${job}"`)
  return typeof output === 'object' && output !== null && 'job' in output && output.job === job
}

function exactParent(row: Row, calls: readonly Call[]): string | null {
  const named = row.program.toolCallId
  if (named !== null && calls.some((call) => call.id === named)) return named
  return calls.find((call) => namesJob(call.output, row.program.job))?.id ?? null
}

function streamParent(row: Row, calls: readonly Call[], taken: readonly string[]): string | null {
  const free = calls.filter((call) => !taken.includes(call.id))
  const before = free.filter((call) => call.index < row.index).at(-1)
  return (before ?? free.find((call) => call.index > row.index))?.id ?? null
}

function linkRows(rows: readonly Row[], calls: readonly Call[]): Array<{row: Row; parent: string}> {
  const exact = rows.map((row) => ({row, parent: exactParent(row, calls)}))
  const linked = exact.flatMap(({parent}) => (parent === null ? [] : [parent]))
  const named = calls.filter((call) => rows.some((row) => namesJob(call.output, row.program.job))).map(({id}) => id)
  return exact.reduce<Array<{row: Row; parent: string}>>((links, {row, parent}) => {
    const taken = [...linked, ...named, ...links.map((link) => link.parent)]
    const found = parent ?? streamParent(row, calls, taken)
    return found === null ? links : [...links, {row, parent: found}]
  }, [])
}

function serialized(value: unknown): string {
  return JSON.stringify(value) ?? 'null'
}

function callChunks(call: CodeModeCall, parent: string): StreamChunk[] {
  const opened: StreamChunk[] = [
    {
      type: EventType.TOOL_CALL_START,
      toolCallId: call.id,
      toolCallName: call.name,
      metadata: {parentToolCallId: parent, time: {start: call.time.start}},
    },
    {type: EventType.TOOL_CALL_ARGS, toolCallId: call.id, delta: serialized(call.args ?? {})},
    {type: EventType.TOOL_CALL_END, toolCallId: call.id},
  ]
  if (call.status === 'running') return opened
  const time = {start: call.time.start, ...(call.time.end === undefined ? {} : {end: call.time.end})}
  const outcome = call.outcome === undefined ? {} : {toolResultOutcome: call.outcome}
  const result: StreamChunk =
    call.status === 'succeeded'
      ? {
          type: EventType.TOOL_CALL_RESULT,
          messageId: `${call.id}-result`,
          toolCallId: call.id,
          content: serialized(call.result ?? null),
          metadata: {time},
        }
      : {
          type: EventType.TOOL_CALL_RESULT,
          messageId: `${call.id}-result`,
          toolCallId: call.id,
          content: serialized({error: call.error}),
          metadata: {tanstack: {state: 'output-error', ...outcome}, time},
        }
  return [...opened, result]
}

function childParts(program: CodeModeProgram, parent: string): ChatPart[] {
  const processor = new StreamProcessor()
  for (const call of program.calls) for (const chunk of callChunks(call, parent)) processor.processChunk(chunk)
  return processor.getMessages().flatMap((message) => message.parts)
}

function withChildren(message: ChatMessage, children: Readonly<Record<string, ChatPart[]>>): ChatMessage {
  if (!message.parts.some((part) => part.type === 'tool-call' && children[part.id] !== undefined)) return message
  return {
    ...message,
    parts: message.parts.flatMap((part) => (part.type === 'tool-call' ? [part, ...(children[part.id] ?? [])] : [part])),
  }
}

export function foldCodeModeRows(messages: readonly ChatMessage[]): ChatMessage[] {
  const rows = messages.flatMap(readRow)
  const kept = messages.filter((message) => message.role !== 'activity')
  if (rows.length === 0) return kept
  const links = linkRows(rows, executeCalls(messages))
  const children = Object.fromEntries(links.map(({row, parent}) => [parent, childParts(row.program, parent)]))
  return kept.map((message) => withChildren(message, children))
}
