import {z} from 'zod'
import {EventType, type StreamChunk, StreamProcessor} from '@tanstack/ai'
import {codeModeActivity, type CodeModeCall, type CodeModeProgram, CodeModeProgramSchema} from './chat-event-types.js'
import {
  type ChatMessage,
  type ChatPart,
  isMetadataRecord,
  isOutsideCallMetadata,
  type ToolCallPart,
} from './chat-message-types.js'

const EXECUTE_TOOL_SUFFIX = 'execute_typescript'

type Row = {id: string; program: CodeModeProgram}

function readRow(message: ChatMessage): Row[] {
  if (message.role !== 'activity') return []
  const part = message.parts[0]
  if (part?.type !== 'activity' || part.activityType !== codeModeActivity.activityType) return []
  const program = CodeModeProgramSchema.safeParse(part.content)
  return program.success ? [{id: message.id, program: program.data}] : []
}

function isExecuteCall(part: ChatPart): part is ToolCallPart {
  return part.type === 'tool-call' && part.name.endsWith(EXECUTE_TOOL_SUFFIX)
}

function namedJob(value: unknown): string | null {
  if (!isMetadataRecord(value) || !('job' in value)) return null
  return typeof value.job === 'string' && value.job.length > 0 ? value.job : null
}

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function resultJob(output: unknown): string | null {
  return namedJob(typeof output === 'string' ? parsedJson(output) : output)
}

type Marker = Readonly<Record<string, unknown>>

type Call = {id: string; job: string | null; marker: Marker}

function outsideMarker(part: ToolCallPart): Marker {
  if (!isOutsideCallMetadata(part.metadata)) return {}
  const {origin, client, run} = part.metadata.conciv
  return {conciv: {origin, client, ...(run === undefined ? {} : {run})}}
}

function executeCalls(messages: readonly ChatMessage[]): Call[] {
  return messages.flatMap((message) =>
    message.parts
      .filter(isExecuteCall)
      .map((part) => ({id: part.id, job: resultJob(part.output), marker: outsideMarker(part)})),
  )
}

function linkedCall(row: Row, calls: readonly Call[]): Call | null {
  const named = row.program.toolCallId
  return (
    calls.find((call) => named !== null && call.id === named) ??
    calls.find((call) => call.job === row.program.job) ??
    null
  )
}

function serialized(value: unknown): string {
  return JSON.stringify(value) ?? 'null'
}

function callChunks(call: CodeModeCall, parent: Call): StreamChunk[] {
  const opened: StreamChunk[] = [
    {
      type: EventType.TOOL_CALL_START,
      toolCallId: call.id,
      toolCallName: call.name,
      metadata: {...parent.marker, parentToolCallId: parent.id, time: {start: call.time.start}},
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

function childParts(program: CodeModeProgram, parent: Call): ChatPart[] {
  const processor = new StreamProcessor()
  for (const call of program.calls) for (const chunk of callChunks(call, parent)) processor.processChunk(chunk)
  return processor.getMessages().flatMap((message) => message.parts)
}

export const RunTranscriptSchema = z.object({
  status: CodeModeProgramSchema.shape.status,
  calls: CodeModeProgramSchema.shape.calls,
  console: CodeModeProgramSchema.shape.console,
})

export type RunTranscript = z.infer<typeof RunTranscriptSchema>

const RUN_STATUSES: readonly string[] = RunTranscriptSchema.shape.status.options

function isRunTranscript(value: unknown): value is RunTranscript {
  if (typeof value !== 'object' || value === null) return false
  if (!('status' in value) || !('calls' in value) || !('console' in value)) return false
  if (typeof value.status !== 'string' || !RUN_STATUSES.includes(value.status)) return false
  return Array.isArray(value.calls) && Array.isArray(value.console)
}

export function readRunTranscript(part: ToolCallPart): RunTranscript | null {
  const metadata = part.metadata
  if (typeof metadata !== 'object' || metadata === null || !('transcript' in metadata)) return null
  const transcript = metadata.transcript
  return isRunTranscript(transcript) ? transcript : null
}

function withTranscript(part: ToolCallPart, program: CodeModeProgram): ToolCallPart {
  const metadata = isMetadataRecord(part.metadata) ? part.metadata : {}
  const transcript: RunTranscript = {status: program.status, calls: program.calls, console: program.console}
  return {...part, metadata: {...metadata, transcript}}
}

type Fold = {program: CodeModeProgram; children: ChatPart[]}

function withFold(message: ChatMessage, folds: Readonly<Record<string, Fold>>): ChatMessage {
  if (!message.parts.some((part) => part.type === 'tool-call' && folds[part.id] !== undefined)) return message
  return {
    ...message,
    parts: message.parts.flatMap((part) => {
      if (part.type !== 'tool-call') return [part]
      const fold = folds[part.id]
      return fold === undefined ? [part] : [withTranscript(part, fold.program), ...fold.children]
    }),
  }
}

export function foldCodeModeRows(messages: readonly ChatMessage[]): ChatMessage[] {
  const calls = executeCalls(messages)
  const links = messages.flatMap(readRow).flatMap((row) => {
    const parent = linkedCall(row, calls)
    return parent === null ? [] : [{row, parent}]
  })
  if (links.length === 0) return [...messages]
  const linked = links.map(({row}) => row.id)
  const folds = Object.fromEntries(
    links.map(({row, parent}) => [parent.id, {program: row.program, children: childParts(row.program, parent)}]),
  )
  return messages.flatMap((message) => (linked.includes(message.id) ? [] : [withFold(message, folds)]))
}
