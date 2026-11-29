import {createORPCClient, type ClientLink} from '@orpc/client'
import {z} from 'zod'
import type {EngineClient, EngineConnection, RpcClientContext} from '@conciv/client'
import {approvalRequestedEvent} from '@conciv/types/chat-event-types'
import type {NoteComment} from '@conciv/types/chat-message-types'
import type {PermissionReply} from '@conciv/types/chat-types'
import {
  createFakeEngine,
  FakeLLM,
  type FakeBundle,
  type FakeHarness,
  type FakePluginHandler,
  type FakeReply,
  type FakeTool,
} from '@internal/test-utils'
import {
  PLAYGROUND_LABELS,
  playgroundSteps,
  type Ask,
  type PageEdit,
  type PlaygroundLabels,
  type PlaygroundProgress,
  type PlaygroundScript,
  type PlaygroundStep,
  type PermissionAnswer,
  type PluginEvent,
  type Reply,
  startProgress,
  type ToolReply,
  type Turn,
  type UiPlace,
  type UiStep,
} from '../script'
import {aborted, createHold, createPace} from './pace'

export type PlaygroundRpc = {
  readonly id: string
  readonly methods: Readonly<Record<string, FakePluginHandler>>
  readonly observe?: (type: string, data: Readonly<Record<string, unknown>>) => void
}

export type PlaygroundEngineOptions = {
  readonly script: PlaygroundScript
  readonly reducedMotion: boolean
  readonly editPage: (edit: PageEdit) => void
  readonly onProgress: (progress: PlaygroundProgress) => void
  readonly bundles: readonly FakeBundle[]
  readonly rpc: readonly PlaygroundRpc[]
  readonly version: string
  readonly openTab: (sessionId: string, label: string) => void
  readonly grab: (role: string, label: string) => Promise<NoteComment>
}

export type PlaygroundEngine = {
  readonly apiBase: string
  readonly connection: EngineConnection
  readonly ready: Promise<void>
  readonly play: () => Promise<void>
  readonly hold: () => void
  readonly resume: () => void
  readonly setSpeed: (speed: number) => void
  readonly dispose: () => void
}

type Step = {
  readonly reply: FakeReply
  readonly answer?: Ask['answer']
  readonly settle?: () => Promise<unknown>
  readonly turn?: number
  readonly at?: number
}

const HARNESS_ID = 'playground'

const TOKENS_PER_SECOND = 25

const PERMISSION_REPLIES: Readonly<Record<PermissionAnswer, PermissionReply>> = {
  'Allow once': 'once',
  'Allow always': 'always',
  Deny: 'reject',
}

const UNSCRIPTED: Turn = {
  prompt: '',
  replies: [
    {
      kind: 'text',
      text: 'This demo plays a fixed script, so it cannot answer that or run tools. To ask an agent anything about your own app, add conciv to it: [Getting started](/docs/getting-started).',
    },
  ],
}

const SentMessage = z.looseObject({
  role: z.string(),
  content: z.unknown(),
  metadata: z.looseObject({displayText: z.string().optional()}).optional(),
})

const SendInput = z.looseObject({runId: z.string(), messages: z.array(z.unknown())})

const SubscribeInput = z.looseObject({types: z.array(z.string()).optional()}).optional()

const TextPart = z.looseObject({type: z.literal('text'), text: z.string().optional(), content: z.string().optional()})

const Stream = z.custom<AsyncIterable<unknown>>(
  (value) => typeof value === 'object' && value !== null && Symbol.asyncIterator in value,
)

function contentText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content
    .flatMap((part: unknown) => {
      const text = TextPart.safeParse(part)
      return text.success ? [text.data.text ?? text.data.content ?? ''] : []
    })
    .join('')
}

function typedPrompt(messages: readonly unknown[]): string {
  const user = messages
    .flatMap((message) => {
      const parsed = SentMessage.safeParse(message)
      return parsed.success && parsed.data.role === 'user' ? [parsed.data] : []
    })
    .at(-1)
  if (user === undefined) return ''
  return user.metadata?.displayText?.trim() ?? contentText(user.content).trim()
}

function callId(): string {
  return `call_${crypto.randomUUID().replaceAll('-', '')}`
}

function harness(labels: PlaygroundLabels): FakeHarness {
  return {
    models: [{id: 'playground', name: labels.model}],
    defaultModel: 'playground',
    modelsFailed: false,
    harness: {id: HARNESS_ID, name: labels.session, imageInput: false, persistentPty: false},
    login: {loggedIn: true},
  }
}

function scriptTools(script: PlaygroundScript, run: () => unknown): Record<string, FakeTool> {
  const replies = script.turns
    .flatMap((turn) => turn.replies)
    .flatMap((reply) => (reply.kind === 'tool' ? [reply] : []))
  return Object.fromEntries(
    [...new Set(replies.map((reply) => reply.name))].map((name) => {
      const ask = replies.find((reply) => reply.name === name && reply.ask !== undefined)?.ask
      const code = replies.some((reply) => reply.name === name && reply.mode === 'code')
      const tool: FakeTool = {
        ...(ask === undefined ? {} : {ask: {title: ask.title, always: ask.always ?? false}}),
        ...(code ? {run} : {}),
      }
      return [name, tool]
    }),
  )
}

async function* announce(stream: AsyncIterable<unknown>, ready: () => void): AsyncGenerator<unknown> {
  for await (const event of stream) {
    ready()
    yield event
  }
}

async function drain(stream: AsyncIterator<unknown>): Promise<void> {
  const next = await stream.next()
  if (next.done !== true) return drain(stream)
}

function sharedEvents(input: unknown, output: unknown, ready: () => void): unknown {
  const subscribe = SubscribeInput.safeParse(input)
  const stream = Stream.safeParse(output)
  if (!subscribe.success || subscribe.data?.types !== undefined || !stream.success) return output
  return announce(stream.data, ready)
}

export function createPlaygroundEngine(options: PlaygroundEngineOptions): PlaygroundEngine {
  const director = new AbortController()
  const {signal} = director
  const {turns} = options.script
  const scriptSteps: readonly PlaygroundStep[] = playgroundSteps(options.script)
  const stepAt = (turn: number, reply?: number): number =>
    scriptSteps.findIndex(
      (candidate) => candidate.kind !== 'ui' && candidate.turn === turn && candidate.reply === reply,
    )
  const uiStepAt = (turn: number, place: UiPlace, index: number): number =>
    scriptSteps.findIndex(
      (candidate) => candidate.turn === turn && candidate.ui?.place === place && candidate.ui.index === index,
    )
  const start = startProgress(options.script)
  const reported = {turn: 0, step: start.step, ended: start.ended, pageChanges: 0, count: start.count, queued: 0}
  const report = (turn: number, step: number, ended = false): void => {
    Object.assign(reported, {turn, step, ended})
    options.onProgress({
      ...start,
      turn: turn + 1,
      step,
      pageChanges: reported.pageChanges,
      count: reported.count,
      queued: reported.queued,
      ended,
    })
  }
  const labels = options.script.labels ?? PLAYGROUND_LABELS
  const hold = createHold()
  const pace = createPace(options.reducedMotion, hold)
  const sharedStream = Promise.withResolvers<void>()
  const ready = sharedStream.promise
  const sessionId = `ses_${crypto.randomUUID().replaceAll('-', '')}`
  const state: {
    steps: Step[]
    current: Step | undefined
    gated: boolean
    run: AbortSignal
    answer: PermissionAnswer | undefined
    grab: UiStep | undefined
  } = {
    steps: [],
    current: undefined,
    gated: false,
    run: signal,
    answer: undefined,
    grab: undefined,
  }
  const engine = createFakeEngine({
    sessions: [{id: sessionId, title: labels.session}],
    harnesses: [harness(labels)],
    bundles: options.bundles,
    plugins: Object.fromEntries(options.rpc.map((provider) => [provider.id, provider.methods] as const)),
    tools: scriptTools(options.script, () => state.current?.settle?.() ?? {}),
    ...(options.reducedMotion
      ? {}
      : {
          tokensPerSecond: async () => {
            await hold.wait(signal)
            return TOKENS_PER_SECOND * pace.speed()
          },
        }),
    handlers: {
      meta: {project: () => ({name: 'vite-project', root: engine.directory, branch: null, instructions: null})},
    },
  })
  engine.version(options.version)
  const client = createORPCClient<EngineClient>(engine.connection.link)
  const publish = (event: PluginEvent): void => {
    options.rpc.forEach((provider) => provider.observe?.(event.type, event.data))
    engine.emit(event.type, {...event.data})
  }
  const settle = (reply: ToolReply) => async (): Promise<unknown> => {
    for (const event of reply.events ?? []) {
      await pace.beat(signal)
      publish(event)
    }
    await pace.beat(signal)
    if (reply.page !== undefined) {
      options.editPage(reply.page)
      reported.pageChanges += 1
      reported.count = reply.page.count ?? reported.count
      report(reported.turn, reported.step, reported.ended)
    }
    return reply.result
  }
  const toolStep = (reply: ToolReply): Step => {
    const answer = reply.ask === undefined ? {} : {answer: reply.ask.answer}
    if (reply.mode === 'code')
      return {reply: FakeLLM.execute(callId(), reply.name, reply.input), settle: settle(reply), ...answer}
    const called: FakeReply = {
      kind: 'toolCall',
      id: callId(),
      name: reply.name,
      input: reply.input,
      result: settle(reply),
      failed: reply.failed === true,
    }
    return {reply: called, ...answer}
  }
  const step = (reply: Reply, last: boolean): Step => {
    if (reply.kind === 'tool') return toolStep(reply)
    if (reply.kind === 'thinking') return {reply: FakeLLM.thinking(reply.text)}
    return {reply: last ? FakeLLM.text(reply.text) : FakeLLM.partialText(reply.text)}
  }
  const steps = (turn: Turn, index?: number): Step[] =>
    turn.replies.map((reply, position) => {
      const at = index === undefined ? -1 : stepAt(index, position)
      const made = step(reply, position === turn.replies.length - 1)
      return at < 0 || index === undefined ? made : {...made, turn: index, at}
    })
  const arm = (): void => {
    if (state.gated) return
    state.gated = true
    const gate = engine.gate()
    void gate.started.then(async () => {
      state.gated = false
      await pace.beat(signal)
      if (signal.aborted) return
      const next = state.steps.shift() ?? steps(UNSCRIPTED)[0]
      if (next === undefined) return
      state.current = next
      if (next.turn !== undefined && next.at !== undefined) report(next.turn, next.at)
      engine.reply(next.reply)
      if (state.steps.length > 0) arm()
      gate.release()
      if (next.answer !== undefined) state.answer = next.answer
    })
  }
  const finished = turns.map(() => Promise.withResolvers<void>())
  const unplayed = turns.map((_, index) => index)
  const begin = (input: unknown): {readonly runId: string; readonly done: () => void} | undefined => {
    const sent = SendInput.safeParse(input)
    if (!sent.success) return undefined
    const prompt = typedPrompt(sent.data.messages)
    const position = unplayed.findIndex((index) => turns[index]?.prompt === prompt)
    const index = position < 0 ? undefined : unplayed.splice(position, 1)[0]
    const turn = index === undefined ? undefined : turns[index]
    const run = new AbortController()
    state.run = AbortSignal.any([signal, run.signal])
    state.steps = turn === undefined ? steps(UNSCRIPTED) : steps(turn, index)
    if (index !== undefined) report(index, stepAt(index))
    arm()
    return {
      runId: sent.data.runId,
      done: () => {
        run.abort()
        if (index !== undefined) finished[index]?.resolve()
      },
    }
  }
  const follow = (run: {readonly runId: string; readonly done: () => void}): void => {
    client.chat
      .join({runId: run.runId}, {signal})
      .then((events) => drain(events[Symbol.asyncIterator]()))
      .catch((error: unknown) => {
        if (!signal.aborted) console.error('[playground] the scripted run could not be followed', error)
      })
      .finally(run.done)
  }
  const link: ClientLink<RpcClientContext> = {
    call: async (path, input, callOptions) => {
      const route = path.join('.')
      const run = route === 'chat.send' ? begin(input) : undefined
      const output = await engine.connection.link.call(path, input, callOptions)
      if (run !== undefined) follow(run)
      return route === 'event.subscribe' ? sharedEvents(input, output, sharedStream.resolve) : output
    },
  }
  const waitFor = (turnFinished: Promise<void> | undefined): Promise<void> =>
    turnFinished === undefined ? Promise.resolve() : Promise.race([turnFinished, aborted(signal)])
  const answerAsks = async (): Promise<void> => {
    const events = await client.chat.events({sessionId}, {signal})
    for await (const event of events) {
      const asked = approvalRequestedEvent.parse(event)
      const answer = state.answer
      if (asked === null || answer === undefined) continue
      state.answer = undefined
      await pace.beat(signal)
      if (signal.aborted) return
      await client.chat.permissionDecision({approvalId: asked.approvalId, reply: PERMISSION_REPLIES[answer]})
    }
  }
  const prompt = async (turn: Turn, index: number): Promise<void> => {
    const position = unplayed.indexOf(index)
    if (position >= 0) unplayed.splice(position, 1)
    const grabbed = state.grab
    state.grab = undefined
    const comments = grabbed === undefined ? [] : [await options.grab(grabbed.role, grabbed.label)]
    const run = new AbortController()
    if (turn.queued === true) {
      state.steps = [...state.steps, ...steps(turn, index)]
      reported.queued += 1
      report(reported.turn, reported.step, reported.ended)
      void waitFor(finished[index - 1]?.promise).then(() => {
        reported.queued = Math.max(reported.queued - 1, 0)
        state.run = AbortSignal.any([signal, run.signal])
      })
    } else {
      state.run = AbortSignal.any([signal, run.signal])
      state.steps = steps(turn, index)
      report(index, stepAt(index))
    }
    arm()
    const message = {
      id: `msg_${crypto.randomUUID()}`,
      role: 'user',
      parts: [{type: 'text', content: turn.prompt}],
      metadata: {displayText: turn.prompt, comments, attachments: []},
    }
    client.chat
      .send({sessionId, runId: `run_${crypto.randomUUID()}`, messages: [message]}, {signal})
      .then((events) => drain(events[Symbol.asyncIterator]()))
      .catch((error: unknown) => {
        if (!signal.aborted) console.error('[playground] the scripted prompt did not run', error)
      })
      .finally(() => {
        run.abort()
        finished[index]?.resolve()
      })
  }
  const performStep = (uiStep: UiStep): void => {
    if (uiStep.kind === 'point') {
      state.grab = uiStep
      return
    }
    if (uiStep.role === 'tab') options.openTab(sessionId, uiStep.label)
  }
  const performSteps = async (turn: number, place: UiPlace): Promise<void> => {
    for (const [index, uiStep] of (turns[turn]?.[place] ?? []).entries()) {
      report(turn, uiStepAt(turn, place, index))
      await pace.beat(signal)
      if (signal.aborted) return
      performStep(uiStep)
    }
  }
  const playTurn = async (turn: Turn, index: number): Promise<void> => {
    await performSteps(index, 'before')
    if (turn.queued !== true) await waitFor(finished[index - 1]?.promise)
    if (signal.aborted) return
    await pace.beat(signal)
    await hold.wait(signal)
    if (signal.aborted) return
    await prompt(turn, index)
    if (turn.after === undefined) return
    await waitFor(finished[index]?.promise)
    await performSteps(index, 'after')
  }
  const playTurns = async (): Promise<void> => {
    report(0, start.step)
    answerAsks().catch((error: unknown) => {
      if (!signal.aborted) console.error('[playground] the scripted answers stopped', error)
    })
    for (const [index, turn] of turns.entries()) await playTurn(turn, index)
    await waitFor(finished.at(-1)?.promise)
    if (!signal.aborted) report(turns.length - 1, scriptSteps.length - 1, true)
  }
  const play = (): Promise<void> =>
    playTurns().catch((error: unknown) => {
      if (!signal.aborted) throw error
    })
  return {
    apiBase: engine.apiBase,
    connection: {...engine.connection, link},
    ready,
    play,
    hold: hold.hold,
    resume: hold.resume,
    setSpeed: pace.setSpeed,
    dispose: () => {
      director.abort()
      engine.dispose()
    },
  }
}
