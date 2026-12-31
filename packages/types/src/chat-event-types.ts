import {z} from 'zod'
import {sessionErrors} from '@conciv/errors'
import type {ToolCallPart} from './chat-message-types.js'
import {
  type CustomEvent,
  defineActivityType,
  EventType,
  isToolResultOutcome,
  type StreamChunk,
  type ToolResultOutcome,
} from '@tanstack/ai'

export type ChatEvent = StreamChunk

export type ChatCustomEvent = CustomEvent

export const ChatEventType = EventType

export {CONTEXT_OVERFLOW_CODE} from '@tanstack/ai'

export const SESSION_DELETED_CODE = sessionErrors.DELETED.code

export type ChatEventDefinition<Name extends string, Schema extends z.ZodType> = {
  name: Name
  create: (value: z.input<Schema>) => ChatCustomEvent
  parse: (event: ChatEvent) => z.output<Schema> | null
  read: (eventName: string, value: unknown) => z.output<Schema> | null
}

/* @__NO_SIDE_EFFECTS__ */
export function defineChatEvent<Name extends string, Schema extends z.ZodType>(
  name: Name,
  schema: Schema,
): ChatEventDefinition<Name, Schema> {
  const read = (eventName: string, value: unknown): z.output<Schema> | null => {
    if (eventName !== name) return null
    const parsed = schema.safeParse(value)
    return parsed.success ? parsed.data : null
  }
  return {
    name,
    create: (value) => ({type: EventType.CUSTOM, name, value: schema.parse(value)}),
    parse: (event) => (event.type === EventType.CUSTOM ? read(event.name, event.value) : null),
    read,
  }
}

const ToolCallTimeSchema = z.object({start: z.number().optional(), end: z.number().optional()})

export type ToolCallTime = z.infer<typeof ToolCallTimeSchema>

const ToolCallTimeMetadataSchema = z.looseObject({time: ToolCallTimeSchema})

function readTime(metadata: unknown): ToolCallTime | undefined {
  return ToolCallTimeMetadataSchema.safeParse(metadata).data?.time
}

export function readToolCallTime(part: ToolCallPart): ToolCallTime | undefined {
  const called = readTime(part.metadata)
  const resulted = readTime(part.resultMetadata)
  if (called === undefined && resulted === undefined) return undefined
  return {...called, ...resulted}
}

export function toolCallDuration(part: ToolCallPart): number | undefined {
  const time = readToolCallTime(part)
  if (time?.start === undefined || time.end === undefined) return undefined
  return time.end - time.start
}

export type RunStatus = 'running' | 'interrupted' | 'completed' | 'failed' | 'aborted'

const RunPhaseSchema = z.enum(['running', 'stopping', 'completed', 'failed', 'aborted'])

export type RunPhase = z.infer<typeof RunPhaseSchema>

export const RunLifecycleSchema = z.object({
  runId: z.string().min(1),
  phase: RunPhaseSchema,
  startedAt: z.number(),
  finishedAt: z.number().nullable(),
  serverNow: z.number(),
  error: z.string().nullable(),
})

export type RunLifecycle = z.infer<typeof RunLifecycleSchema>

export type RunClockSource = {lifecycle: RunLifecycle; receivedAt: number}

export const runLifecycleEvent = defineChatEvent('conciv.run-lifecycle', RunLifecycleSchema)

export const messageReceivedEvent = defineChatEvent(
  'conciv.message-received',
  z.object({runId: z.string().min(1), messageId: z.string().min(1)}),
)

const OutsideCallPhaseSchema = z.enum(['running', 'completed', 'failed', 'aborted'])

export type OutsideCallPhase = z.infer<typeof OutsideCallPhaseSchema>

export const OutsideCallSchema = z.object({
  callId: z.string().min(1),
  runId: z.string().min(1),
  client: z.string().nullable(),
  phase: OutsideCallPhaseSchema,
  startedAt: z.number(),
  finishedAt: z.number().nullable(),
})

export type OutsideCall = z.infer<typeof OutsideCallSchema>

export const outsideCallEvent = defineChatEvent('conciv.outside-call', OutsideCallSchema)

export const sessionRunEvent = defineChatEvent('conciv.session-run', z.object({runId: z.string().min(1)}))

export const idleFailedEvent = defineChatEvent('conciv.idle-failed', z.object({runId: z.string().min(1)}))

export const codeModeCallEvent = defineChatEvent(
  'conciv.code-mode-call',
  z.looseObject({callId: z.string().min(1), function: z.string(), args: z.unknown()}),
)

export const codeModeResultEvent = defineChatEvent(
  'conciv.code-mode-result',
  z.looseObject({callId: z.string().min(1), result: z.unknown()}),
)

export const codeModeErrorEvent = defineChatEvent(
  'conciv.code-mode-error',
  z.looseObject({
    callId: z.string().min(1),
    error: z.string(),
    outcome: z.custom<ToolResultOutcome>(isToolResultOutcome).optional(),
  }),
)

const CodeModeCallSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  args: z.unknown(),
  status: z.enum(['running', 'succeeded', 'failed']),
  result: z.unknown().optional(),
  error: z.string().optional(),
  outcome: z.custom<ToolResultOutcome>(isToolResultOutcome).optional(),
  time: z.object({start: z.number(), end: z.number().optional()}),
})

export type CodeModeCall = z.infer<typeof CodeModeCallSchema>

const CodeModeLineSchema = z.object({level: z.string(), message: z.string(), at: z.number()})

export const CodeModeProgramSchema = z.object({
  job: z.string().min(1),
  toolCallId: z.string().nullable(),
  origin: z.enum(['chat', 'mcp', 'hub']),
  status: z.enum(['running', 'succeeded', 'failed', 'cancelled']),
  calls: z.array(CodeModeCallSchema),
  console: z.array(CodeModeLineSchema),
})

export type CodeModeProgram = z.infer<typeof CodeModeProgramSchema>

export const codeModeActivity = defineActivityType({
  activityType: 'code-mode.calls',
  contentSchema: CodeModeProgramSchema,
})

export function codeModeRowId(job: string): string {
  return `codemode-${job}`
}

export function isRunPhaseTerminal(phase: RunPhase): boolean {
  return phase === 'completed' || phase === 'failed' || phase === 'aborted'
}
