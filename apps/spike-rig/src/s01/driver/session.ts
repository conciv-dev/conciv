import {randomUUID} from 'node:crypto'
import {makeRpcClient, type EngineClient} from '@conciv/client'
import {rpcStream} from '@conciv/client/chat'
import {z} from 'zod'
import type {EngineAddress} from './engine.js'

export type ObservedToolCall = {rawName: string; input: unknown; output: unknown; ok: boolean}

export type ObservedUsage = {
  inputTokens: number
  outputTokens: number
  cacheReadTokens?: number
  cacheWriteTokens?: number
}

export type TurnObservation = {toolCalls: ObservedToolCall[]; usage: ObservedUsage; error?: string}

export type RigSession = {id: string; send: (text: string) => Promise<TurnObservation>}

const EventSchema = z.looseObject({
  type: z.string(),
  message: z.string().optional(),
  finishReason: z.string().nullish(),
  metadata: z.looseObject({tanstack: z.looseObject({finishReason: z.string().nullish()}).optional()}).optional(),
})

const ToolCallPartSchema = z.looseObject({
  type: z.literal('tool-call'),
  id: z.string(),
  name: z.string(),
  arguments: z.string(),
  input: z.unknown().optional(),
  output: z.unknown().optional(),
  state: z.string().optional(),
})

const ToolResultPartSchema = z.looseObject({
  type: z.literal('tool-result'),
  toolCallId: z.string(),
  content: z.unknown(),
  state: z.string().optional(),
  error: z.string().optional(),
})

const MessageSchema = z.looseObject({role: z.string(), parts: z.array(z.unknown()).optional()})

const UsageSchema = z.looseObject({
  inputTokens: z.number().int().min(0).optional(),
  outputTokens: z.number().int().min(0).optional(),
  cacheReadTokens: z.number().int().min(0).optional(),
  cacheWriteTokens: z.number().int().min(0).optional(),
})

const TOOL_CALLS = 'tool_calls'

type RunEnd = {error?: string}

type UserMessage = {id: string; role: 'user'; parts: {type: 'text'; content: string}[]}

function parseJson(text: unknown): unknown {
  if (typeof text !== 'string') return text
  try {
    const parsed: unknown = JSON.parse(text)
    return parsed
  } catch {
    return text
  }
}

function endsRun(event: z.infer<typeof EventSchema>): boolean {
  if (event.type !== 'RUN_FINISHED') return false
  return (event.finishReason ?? event.metadata?.tanstack?.finishReason) !== TOOL_CALLS
}

async function readRun(events: AsyncIterable<unknown>): Promise<RunEnd> {
  for await (const raw of events) {
    const event = EventSchema.safeParse(raw).data
    if (event === undefined) continue
    if (event.type === 'RUN_ERROR') return {error: event.message ?? 'the run failed'}
    if (endsRun(event)) return {}
  }
  return {}
}

function messageParts(messages: readonly unknown[]): unknown[] {
  return messages.flatMap((message) => MessageSchema.safeParse(message).data?.parts ?? [])
}

function lastUserIndex(messages: readonly unknown[]): number {
  return messages.findLastIndex((message) => MessageSchema.safeParse(message).data?.role === 'user')
}

function readToolCalls(messages: readonly unknown[]): ObservedToolCall[] {
  const parts = messageParts(messages.slice(lastUserIndex(messages) + 1))
  const results = parts.flatMap((part) => {
    const parsed = ToolResultPartSchema.safeParse(part)
    return parsed.success ? [parsed.data] : []
  })
  return parts.flatMap((part) => {
    const call = ToolCallPartSchema.safeParse(part).data
    if (call === undefined) return []
    const result = results.find((entry) => entry.toolCallId === call.id)
    const failed =
      result === undefined ? call.state === 'error' : result.state === 'error' || result.error !== undefined
    return [
      {
        rawName: call.name,
        input: call.input ?? parseJson(call.arguments),
        output: parseJson(result === undefined ? call.output : result.content),
        ok: (result !== undefined || call.output !== undefined) && !failed,
      },
    ]
  })
}

function usageKey(usage: unknown): string {
  return JSON.stringify(usage ?? null)
}

export function readUsage(before: unknown, after: unknown): ObservedUsage {
  const parsed = UsageSchema.safeParse(after).data
  if (parsed === undefined || usageKey(before) === usageKey(after)) return {inputTokens: 0, outputTokens: 0}
  return {
    inputTokens: parsed.inputTokens ?? 0,
    outputTokens: parsed.outputTokens ?? 0,
    ...(parsed.cacheReadTokens === undefined ? {} : {cacheReadTokens: parsed.cacheReadTokens}),
    ...(parsed.cacheWriteTokens === undefined ? {} : {cacheWriteTokens: parsed.cacheWriteTokens}),
  }
}

async function* streamed<Event>(opened: Promise<AsyncIterable<Event>>): AsyncGenerator<Event> {
  yield* await opened
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function sendTurn(rpc: EngineClient, sessionId: string, text: string): Promise<TurnObservation> {
  const runId = randomUUID()
  const before = (await rpc.sessions.get({sessionId})).usage
  const message: UserMessage = {id: `${runId}-user`, role: 'user', parts: [{type: 'text', content: text}]}
  const connection = rpcStream((_messages, _data, signal, input) =>
    streamed(rpc.chat.send({sessionId: input.threadId, runId: input.runId, messages: input.messages}, {signal})),
  )
  const abort = new AbortController()
  const ended = await readRun(connection.connect([message], {}, abort.signal, {threadId: sessionId, runId})).catch(
    (error: unknown) => ({error: errorText(error)}),
  )
  abort.abort()
  const [{messages}, meta] = await Promise.all([rpc.chat.hydrate({sessionId}), rpc.sessions.get({sessionId})])
  return {
    toolCalls: readToolCalls(messages),
    usage: readUsage(before, meta.usage),
    ...(ended.error === undefined ? {} : {error: ended.error}),
  }
}

export async function openRigSession(
  address: EngineAddress,
  session: {pin: string; title: string},
): Promise<RigSession> {
  const rpc = makeRpcClient(address.apiBase, {token: address.token})
  const {sessionId} = await rpc.sessions.create()
  await rpc.sessions.rename({sessionId, title: session.title.slice(0, 120)})
  await rpc.sessions.model({sessionId, model: session.pin})
  return {id: sessionId, send: (text) => sendTurn(rpc, sessionId, text)}
}
