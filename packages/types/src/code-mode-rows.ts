import {EventType, StreamProcessor, type StreamChunk} from '@tanstack/ai'
import {z} from 'zod'
import {codeModeActivity, CodeModeProgramSchema, type CodeModeCall, type CodeModeProgram} from './chat-event-types.js'
import {OutsideCallMetadataSchema, type ChatMessage, type ChatPart, type ToolCallPart} from './chat-message-types.js'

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

const NamedJobSchema = z.looseObject({job: z.string().min(1)})

function parsedJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

function resultJob(output: unknown): string | null {
  const value = typeof output === 'string' ? parsedJson(output) : output
  return NamedJobSchema.safeParse(value).data?.job ?? null
}

type Marker = Readonly<Record<string, unknown>>

type Call = {id: string; job: string | null; marker: Marker}

function outsideMarker(part: ToolCallPart): Marker {
  return OutsideCallMetadataSchema.safeParse(part.metadata).data ?? {}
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

const MetadataSchema = z.record(z.string(), z.unknown())

const TranscriptMetadataSchema = z.object({transcript: RunTranscriptSchema})

export function readRunTranscript(part: ToolCallPart): RunTranscript | null {
  return TranscriptMetadataSchema.safeParse(part.metadata).data?.transcript ?? null
}

function withTranscript(part: ToolCallPart, program: CodeModeProgram): ToolCallPart {
  const metadata = MetadataSchema.safeParse(part.metadata).data ?? {}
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
