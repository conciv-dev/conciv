import {Match} from 'effect'
import {z} from 'zod'
import {cappedValue} from '@conciv/protocol'
import type {ChatMessage, ChatPart} from '@conciv/types/chat-message-types'
import {
  codeModeActivity,
  CodeModeProgramSchema,
  codeModeCallEvent,
  codeModeErrorEvent,
  codeModeResultEvent,
  type CodeModeCall,
  type CodeModeProgram,
} from '@conciv/types/chat-event-types'

export type ProgramEnd = 'succeeded' | 'failed' | 'cancelled'

export type ProgramEvent =
  | {readonly type: 'started'; readonly at: number}
  | {readonly type: 'finished'; readonly success: boolean; readonly at: number}
  | {readonly type: 'call'; readonly id: string; readonly name: string; readonly args: unknown; readonly at: number}
  | {readonly type: 'result'; readonly id: string; readonly result: unknown; readonly at: number}
  | {
      readonly type: 'error'
      readonly id: string
      readonly error: string
      readonly outcome?: CodeModeCall['outcome']
      readonly at: number
    }
  | {readonly type: 'console'; readonly level: string; readonly message: string; readonly at: number}
  | {readonly type: 'ended'; readonly status: ProgramEnd; readonly at: number}

export function startProgram(
  job: string,
  toolCallId: string | null,
  origin: CodeModeProgram['origin'],
): CodeModeProgram {
  return {job, toolCallId, origin, status: 'running', calls: [], console: []}
}

function runningCall(id: string, name: string, args: unknown, at: number): CodeModeCall {
  return {id, name, args, status: 'running', time: {start: at}}
}

function withCall(program: CodeModeProgram, id: string, change: (call: CodeModeCall) => CodeModeCall): CodeModeProgram {
  return {...program, calls: program.calls.map((call) => (call.id === id ? change(call) : call))}
}

function endedCall(call: CodeModeCall, status: ProgramEnd, at: number): CodeModeCall {
  if (call.status !== 'running') return call
  return {
    ...call,
    status: 'failed',
    error: status === 'cancelled' ? 'The program was stopped before this call finished' : 'The program ended first',
    ...(status === 'cancelled' ? {outcome: 'cancelled' as const} : {}),
    time: {...call.time, end: at},
  }
}

function ended(program: CodeModeProgram, status: ProgramEnd, at: number): CodeModeProgram {
  return {
    ...program,
    status:
      program.status === 'running' || (status === 'cancelled' && program.status === 'failed') ? status : program.status,
    calls: program.calls.map((call) => endedCall(call, status, at)),
  }
}

export function transitionCalls(program: CodeModeProgram, event: ProgramEvent): CodeModeProgram {
  return Match.value(event).pipe(
    Match.discriminatorsExhaustive('type')({
      started: () => program,
      finished: (done) =>
        program.status === 'running'
          ? {...program, status: done.success ? ('succeeded' as const) : ('failed' as const)}
          : program,
      call: (called) =>
        program.calls.some((call) => call.id === called.id)
          ? program
          : {...program, calls: [...program.calls, runningCall(called.id, called.name, called.args, called.at)]},
      result: (settled) =>
        withCall(program, settled.id, (call) => ({
          ...call,
          status: 'succeeded',
          result: settled.result,
          time: {...call.time, end: settled.at},
        })),
      error: (failed) =>
        withCall(program, failed.id, (call) => ({
          ...call,
          status: 'failed',
          error: failed.error,
          ...(failed.outcome === undefined ? {} : {outcome: failed.outcome}),
          time: {...call.time, end: failed.at},
        })),
      console: (line) => ({
        ...program,
        console: [...program.console, {level: line.level, message: line.message, at: line.at}],
      }),
      ended: (end) => ended(program, end.status, end.at),
    }),
  )
}

const FinishedSchema = z.looseObject({success: z.boolean()})

const ConsoleSchema = z.looseObject({level: z.string(), message: z.string()})

export function readProgramEvent(name: string, value: unknown, at: number): ProgramEvent | null {
  if (name === 'code_mode:execution_started') return {type: 'started', at}
  if (name === 'code_mode:execution_finished') {
    const finished = FinishedSchema.safeParse(value)
    return finished.success ? {type: 'finished', success: finished.data.success, at} : null
  }
  if (name === 'code_mode:console') {
    const line = ConsoleSchema.safeParse(value)
    return line.success ? {type: 'console', level: line.data.level, message: line.data.message, at} : null
  }
  const call = codeModeCallEvent.read(name, value)
  if (call !== null) return {type: 'call', id: call.callId, name: call.function, args: call.args, at}
  const result = codeModeResultEvent.read(name, value)
  if (result !== null) return {type: 'result', id: result.callId, result: cappedValue(result.result ?? null), at}
  const failed = codeModeErrorEvent.read(name, value)
  if (failed === null) return null
  return {
    type: 'error',
    id: failed.callId,
    error: failed.error,
    ...(failed.outcome === undefined ? {} : {outcome: failed.outcome}),
    at,
  }
}

export function isProgramEventName(name: string): boolean {
  return name.startsWith('code_mode:') || name.startsWith('conciv.code-mode-')
}

function lostProgram(part: ChatPart, live: ReadonlySet<string>, at: number): ChatPart {
  if (part.type !== 'activity' || part.activityType !== codeModeActivity.activityType) return part
  const program = CodeModeProgramSchema.safeParse(part.content)
  if (!program.success || program.data.status !== 'running' || live.has(program.data.job)) return part
  return {...part, content: transitionCalls(program.data, {type: 'ended', status: 'cancelled', at})}
}

export function withLostPrograms(
  messages: readonly ChatMessage[],
  live: ReadonlySet<string>,
  at: number,
): ChatMessage[] {
  return messages.map((message) =>
    message.role === 'activity'
      ? {...message, parts: message.parts.map((part) => lostProgram(part, live, at))}
      : message,
  )
}
