import {describe, expect, test} from 'vitest'
import {cdp} from 'vitest/browser'
import {createComponent, createMemo, createRoot, createSignal, observable, startTransition, Suspense} from 'solid-js'
import {ChatEventType, type ChatEvent} from '@conciv/types/chat-event-types'
import type {ChatMessage} from '@conciv/types/chat-message-types'
import {createChatSession, type ChatSessionConnection, type ChatSessionHydration} from '../../src/chat/session.js'

describe('a refresh racing a send', () => {
  test('keeps the sent message and its streamed reply alongside the older history the refresh fetched, and keeps a message the server has not stored yet until a fetch holds it', async () => {
    const fetched = Promise.withResolvers<ChatSessionHydration>()
    const held = Promise.withResolvers<void>()
    const refreshes = [fetched.promise]
    const gates = [Promise.resolve(), held.promise]
    const replies: ChatEvent[][] = [
      [
        {type: ChatEventType.TEXT_MESSAGE_START, messageId: 'reply', role: 'assistant'},
        {type: ChatEventType.TEXT_MESSAGE_CONTENT, messageId: 'reply', delta: 'Short answer'},
        {type: ChatEventType.TEXT_MESSAGE_END, messageId: 'reply'},
      ],
    ]
    const saved: ChatMessage[] = []
    const events = new TransformStream<ChatEvent, ChatEvent>()
    const engine = events.writable.getWriter()
    const session = createRoot(() =>
      createChatSession({
        sessionId: 'refresh-race',
        connect: () => ({
          subscribe: () => events.readable,
          send: async (_messages, _data, _signal, run) => {
            await gates.shift()
            const ids = {threadId: run.threadId, runId: run.runId}
            await engine.write({type: ChatEventType.RUN_STARTED, ...ids})
            for (const chunk of replies.shift() ?? []) await engine.write(chunk)
            await engine.write({type: ChatEventType.RUN_FINISHED, ...ids, finishReason: 'stop'})
          },
          refresh: () =>
            refreshes.shift() ?? Promise.resolve({messages: [...saved], messageHarness: {}, lastRun: null}),
          close: () => undefined,
        }),
        stop: async () => undefined,
        decide: async () => undefined,
      }),
    )
    const texts = (): string[] =>
      session
        .messages()
        .flatMap((message) => message.parts.flatMap((part) => (part.type === 'text' ? [part.content] : [])))

    const refreshed = session.refresh()
    const sent = session.sendMessage('Be quick')
    fetched.resolve({messages: [], messageHarness: {}, lastRun: null})
    await refreshed
    await sent

    await expect.poll(() => session.messages().map((message) => message.role)).toEqual(['user', 'assistant'])
    expect(session.messages().flatMap((message) => message.parts)).toEqual([
      expect.objectContaining({type: 'text', content: 'Be quick'}),
      expect.objectContaining({type: 'text', content: 'Short answer'}),
    ])

    saved.splice(0, saved.length, ...session.messages())
    const holding = session.sendMessage('Hold on')
    await expect.poll(texts).toEqual(['Be quick', 'Short answer', 'Hold on'])
    const storedIds = saved.map((message) => message.id)
    const unstored = session.messages().filter((message) => !storedIds.includes(message.id))
    await session.refresh()
    saved.push(...unstored)
    held.resolve()
    await holding
    await expect.poll(session.runInProgress).toBe(false)

    expect(texts()).toEqual(['Be quick', 'Short answer', 'Hold on'])

    await session.refresh()

    expect(texts()).toEqual(['Be quick', 'Short answer', 'Hold on'])
  })
})

describe('a burst of streamed chunks', () => {
  test('reaches the thread as the sent message, then one update with the whole reply, never the words in between', async () => {
    const events = new TransformStream<ChatEvent, ChatEvent>()
    const engine = events.writable.getWriter()
    const shown: string[] = []
    const session = createRoot(() =>
      createChatSession({
        sessionId: 'burst',
        connect: () => ({
          subscribe: () => events.readable,
          send: async (_messages, _data, _signal, run) => {
            const ids = {threadId: run.threadId, runId: run.runId}
            await engine.write({type: ChatEventType.RUN_STARTED, ...ids})
            await engine.write({type: ChatEventType.TEXT_MESSAGE_START, messageId: 'reply', role: 'assistant'})
            for (const delta of ['One ', 'two ', 'three ', 'four ', 'five.']) {
              await engine.write({type: ChatEventType.TEXT_MESSAGE_CONTENT, messageId: 'reply', delta})
            }
            await engine.write({type: ChatEventType.TEXT_MESSAGE_END, messageId: 'reply'})
            await engine.write({type: ChatEventType.RUN_FINISHED, ...ids, finishReason: 'stop'})
          },
          refresh: async () => ({messages: [], messageHarness: {}, lastRun: null}),
          close: () => undefined,
        }),
        stop: async () => undefined,
        decide: async () => undefined,
      }),
    )
    observable(session.messages).subscribe((messages) =>
      shown.push(
        messages
          .flatMap((message) => message.parts.flatMap((part) => (part.type === 'text' ? [part.content] : [])))
          .join(' | '),
      ),
    )

    await session.sendMessage('Count to five')

    await expect.poll(() => shown.at(-1)).toBe('Count to five | One two three four five.')
    expect(shown).toEqual(['', 'Count to five', 'Count to five | One two three four five.'])
  })
})

describe('switching sessions while an early session is still held', () => {
  test('closes each left session once its switch commits, and the held session keeps none of the sessions after it alive', async () => {
    const closed: string[] = []
    const connections = new Map<string, WeakRef<ChatSessionConnection>>()
    const [sessionId, setSessionId] = createSignal('first')
    const session = createRoot(() => {
      const current = createMemo(() => {
        const id = sessionId()
        return createChatSession({
          sessionId: id,
          connect: () => {
            const connection: ChatSessionConnection = {
              subscribe: (abortSignal) =>
                new ReadableStream<ChatEvent>({
                  start: (controller) => abortSignal?.addEventListener('abort', () => controller.close(), {once: true}),
                }),
              send: async () => undefined,
              refresh: async () => ({messages: [], messageHarness: {}, lastRun: null}),
              close: () => closed.push(id),
            }
            connections.set(id, new WeakRef(connection))
            return connection
          },
          stop: async () => undefined,
          decide: async () => undefined,
        })
      })
      createComponent(Suspense, {
        get children() {
          return current().status()
        },
      })
      return current
    })
    const held = session()

    for (const next of ['second', 'third', 'fourth']) await startTransition(() => setSessionId(next))

    await expect.poll(() => closed).toEqual(['first', 'second', 'third'])
    await expect
      .poll(async () => {
        await cdp().send('HeapProfiler.collectGarbage')
        return ['second', 'third'].filter((id) => connections.get(id)?.deref() !== undefined)
      })
      .toEqual([])
    expect(held.messages()).toEqual([])
  })
})
