import {createORPCClient} from '@orpc/client'
import {z} from 'zod'
import type {EngineClient} from '@conciv/client'
import type {FakeEngine} from '@internal/test-utils'
import type {SessionMeta} from '@conciv/protocol'
import {SessionId} from '@conciv/types/chat-types'
import {foldCodeModeRows} from '@conciv/types/code-mode-rows'
import {pendingAsks} from '@conciv/types/permission-rows'
import {PANE_SESSION} from './sample-data.js'

const AnsweredSchema = z.object({answered: z.literal(true), value: z.json()})

function engineClient(engine: FakeEngine): EngineClient {
  return createORPCClient<EngineClient>(engine.connect().link)
}

export async function sendFromElsewhere(engine: FakeEngine, text: string): Promise<void> {
  const messages = [{id: `msg_${crypto.randomUUID()}`, role: 'user', content: text}]
  const runId = `run_${crypto.randomUUID()}`
  const stream = await engineClient(engine).chat.send({sessionId: PANE_SESSION, runId, messages})
  const events: unknown[] = []
  for await (const event of stream) events.push(event)
}

export async function approveFromElsewhere(engine: FakeEngine): Promise<void> {
  const client = engineClient(engine)
  const {messages} = await client.chat.hydrate({sessionId: PANE_SESSION})
  const approvalId = pendingAsks(messages)[0]?.approvalId
  if (approvalId === undefined) throw new Error('no ask is waiting to be approved')
  await client.chat.permissionDecision({approvalId, reply: 'once'})
}

export async function uiAnswers(engine: FakeEngine): Promise<unknown[]> {
  const {messages} = await engineClient(engine).chat.hydrate({sessionId: PANE_SESSION})
  const parts = foldCodeModeRows(messages).flatMap((message) => message.parts)
  const asked = parts.flatMap((part) => (part.type === 'tool-call' && part.name === 'conciv_ui' ? [part.id] : []))
  return parts.flatMap((part) =>
    part.type === 'tool-result' && asked.includes(part.toolCallId) && typeof part.content === 'string'
      ? [AnsweredSchema.parse(JSON.parse(part.content)).value]
      : [],
  )
}

export async function startSessionElsewhere(engine: FakeEngine): Promise<void> {
  await engineClient(engine).sessions.create()
}

export async function addSession(engine: FakeEngine, title: string): Promise<SessionId> {
  const client = engineClient(engine)
  const {sessionId} = await client.sessions.create()
  await client.sessions.rename({sessionId, title})
  return sessionId
}

export async function renameFromElsewhere(engine: FakeEngine, from: string, to: string): Promise<void> {
  const client = engineClient(engine)
  const {sessions} = await client.sessions.list()
  const open = sessions.find((session) => session.title === from)
  if (open === undefined) throw new Error(`no session is titled ${from}`)
  await client.sessions.rename({sessionId: SessionId.parse(open.id), title: to})
}

async function onceTabsRead<T>(engine: FakeEngine, read: (client: EngineClient) => Promise<T | undefined>): Promise<T> {
  const client = engineClient(engine)
  const watching = new AbortController()
  try {
    const changes = await client.tabs.changes(undefined, {signal: watching.signal})
    for (let step = await changes.next(); step.done !== true; step = await changes.next()) {
      const found = await read(client)
      if (found !== undefined) return found
    }
  } finally {
    watching.abort()
  }
  throw new Error('the engine stopped reporting browser tab changes')
}

export async function browserPagesVersion(engine: FakeEngine): Promise<number> {
  const watching = new AbortController()
  try {
    const changes = await engineClient(engine).tabs.changes(undefined, {signal: watching.signal})
    const first = await changes.next()
    if (first.done === true) throw new Error('the engine ended the browser tab changes')
    return first.value.version
  } finally {
    watching.abort()
  }
}

export function browserTabsOnceCounted(engine: FakeEngine, count: number) {
  return onceTabsRead(engine, async (client) => {
    const listed = await client.tabs.list({})
    return listed.tabs.length === count ? listed : undefined
  })
}

export async function titleSentSession(engine: FakeEngine, title: string): Promise<void> {
  const sent = engine.sent().at(-1)
  if (sent === undefined) throw new Error('nothing was sent to title')
  await engineClient(engine).sessions.rename({sessionId: SessionId.parse(sent.sessionId), title})
}

export function readSession(engine: FakeEngine, sessionId: string): Promise<SessionMeta> {
  return engineClient(engine).sessions.get({sessionId})
}

export function sentTexts(engine: FakeEngine): string[] {
  return engine
    .sent()
    .map((send) =>
      (send.messages.at(-1)?.parts ?? []).flatMap((part) => (part.type === 'text' ? [part.content] : [])).join(''),
    )
}

export function sentJson(engine: FakeEngine): string[] {
  return engine.sent().map((send) => JSON.stringify(send.messages.at(-1)))
}
