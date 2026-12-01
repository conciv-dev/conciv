import {Effect, Stream} from 'effect'
import {simulateInPage, type ProviderResponseEvent} from '@conciv/simulation/in-page'
import {
  WidgetDrive,
  type FinishReason,
  type Item,
  type ModelRequest,
  type WidgetOutcome,
  type WidgetRequest,
} from '@conciv/protocol/simulation'
import type {FakeDrive, FakeReply} from './fake-types.js'

const CALL: `rpc.${typeof WidgetDrive.id}.call` = `rpc.${WidgetDrive.id}.call`

type Publish = (type: string, data: Record<string, unknown>) => void

function textReplies(items: readonly Item[], reason: FinishReason): FakeReply[] {
  const ends = reason !== 'tool-calls'
  const replies = items.reduce<FakeReply[]>((built, item) => {
    const last = built.at(-1)
    if (item.type === 'textDelta' && last?.kind === 'text')
      return [...built.slice(0, -1), {...last, text: `${last.text}${item.text}`}]
    if (item.type === 'textDelta') return [...built, {kind: 'text', text: item.text, ends: false}]
    if (item.type === 'reasoningDelta') return [...built, {kind: 'thinking', text: item.text}]
    if (item.type === 'toolCall') return [...built, {kind: 'execute', id: item.id, name: item.name, input: item.input}]
    return built
  }, [])
  const last = replies.at(-1)
  if (!ends) return replies
  if (last?.kind === 'text') return [...replies.slice(0, -1), {...last, ends: true}]
  return [...replies, {kind: 'text', text: '', ends: true}]
}

function answered(events: readonly ProviderResponseEvent[]): FakeReply[] {
  const items = events.flatMap((event) => (event.type === 'finish' ? [] : [event]))
  const finish = events.find((event) => event.type === 'finish')
  return textReplies(items, finish?.type === 'finish' ? finish.reason : 'stop')
}

export function createDrive(version: string, publish: Publish) {
  const waiting = new Map<string, (outcome: WidgetOutcome) => void>()
  const ask = (request: WidgetRequest, signal: AbortSignal): Promise<WidgetOutcome> => {
    const requestId = crypto.randomUUID()
    const outcome = Promise.withResolvers<WidgetOutcome>()
    waiting.set(requestId, outcome.resolve)
    signal.addEventListener('abort', () => outcome.reject(signal.reason), {once: true})
    publish(CALL, {requestId, request})
    return outcome.promise.finally(() => waiting.delete(requestId))
  }
  const page = simulateInPage({version, ask})
  return {
    ask: (request: ModelRequest, signal: AbortSignal): Promise<readonly FakeReply[]> =>
      Effect.runPromise(
        Stream.runCollect(page.provider.stream(request)).pipe(
          Effect.map((events) => answered(Array.from(events))),
          Effect.catch((failure) =>
            Effect.succeed<readonly FakeReply[]>([{kind: 'failAfter', message: failure.message}]),
          ),
        ),
        {signal},
      ),
    drive: (): FakeDrive => page.connect(),
    result: (input: unknown): void => {
      const parsed = WidgetDrive.methods.result.input.parse(input)
      waiting.get(parsed.requestId)?.(parsed.outcome)
    },
    end: () => page.close(),
  }
}
