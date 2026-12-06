import {createORPCClient, type ClientLink} from '@orpc/client'
import {z} from 'zod'
import {Effect} from 'effect'
import {Plugin} from '@conciv/backend-plugin-api/effect'
import type {Services} from '@conciv/backend-plugin-api/effect/plugin'
import {WidgetDrive} from '@conciv/protocol/simulation'
import type {EngineClient, EngineConnection, RpcClientContext} from '@conciv/client'
import {
  createFakeEngine,
  FakeLLM,
  type FakeBundle,
  type FakeHarness,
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
  type PluginEvent,
  startProgress,
  type Reply,
  type ToolReply,
  type Turn,
  type UiPlace,
  type UiStep,
} from '../src/playground/script'
import {COMPOSER, createDrive, type Drive} from './widget-drive'
import {aborted, createHold, createPace, type Pace} from './pace'
import {log} from '@internal/log'

export type PlaygroundRpc = {
  readonly plugin: Plugin.Plugin<Services>
  readonly observe?: (type: string, data: Readonly<Record<string, unknown>>) => void
}

type PlaygroundEngineOptions = {
  readonly script: PlaygroundScript
  readonly reducedMotion: boolean
  readonly editPage: (edit: PageEdit) => void
  readonly onProgress: (progress: PlaygroundProgress) => void
  readonly bundles: readonly FakeBundle[]
  readonly rpc: readonly PlaygroundRpc[]
  readonly version: string
  readonly widgetRoot: Node
  readonly driveStarted: Promise<void>
  readonly withFocus: <Value>(signal: AbortSignal, run: () => Promise<Value>) => Promise<Value>
}

type PlaygroundEngine = {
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

const GRABBED = 'Open grabbed element'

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

type WithFocus = PlaygroundEngineOptions['withFocus']

async function performStep(
  drive: Drive,
  pace: Pace,
  withFocus: WithFocus,
  step: UiStep,
  signal: AbortSignal,
): Promise<void> {
  if (step.kind === 'click') {
    await drive.shown(step.role, step.label, signal)
    return withFocus(signal, () => drive.click(step.role, step.label, signal))
  }
  drive.hover(step.role, step.label)
  await pace.beat(signal)
  if (signal.aborted) return
  await withFocus(signal, async () => drive.press(step.role, step.label))
  await drive.shown('button', GRABBED, signal)
}

export async function createPlaygroundEngine(options: PlaygroundEngineOptions): Promise<PlaygroundEngine> {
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
  const ready = Promise.all([options.driveStarted, sharedStream.promise]).then(() => undefined)
  const drive = createDrive((type, data) => engine.emit(type, data), options.widgetRoot, ready, signal)
  const state: {steps: Step[]; current: Step | undefined; gated: boolean; run: AbortSignal} = {
    steps: [],
    current: undefined,
    gated: false,
    run: signal,
  }
  const widgetDrive = Plugin.define({
    id: WidgetDrive.id,
    effect: (ctx) =>
      ctx.rpc
        .register(WidgetDrive, {result: (input) => Effect.sync(() => drive.answer(input))})
        .pipe(Effect.asVoid, Effect.orDie),
  })
  const engine = await createFakeEngine({
    sessions: [{id: `ses_${crypto.randomUUID().replaceAll('-', '')}`, title: labels.session}],
    harnesses: [harness(labels)],
    bundles: options.bundles,
    plugins: [...options.rpc.map((provider) => provider.plugin), widgetDrive],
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
  const answer = (label: Ask['answer'], run: AbortSignal): void => {
    pace
      .beat(run)
      .then(() => drive.shown('button', label, run))
      .then(() => options.withFocus(run, () => drive.click('button', label, run)))
      .catch((error: unknown) => {
        if (!run.aborted) log.error('[playground] the scripted answer could not be clicked', {cause: error})
      })
  }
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
      if (next.answer !== undefined) answer(next.answer, state.run)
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
    if (turn?.queued === true && reported.queued > 0) reported.queued -= 1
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
        if (!signal.aborted) log.error('[playground] the scripted run could not be followed', {cause: error})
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
  const resumeAt = async (uiSteps: readonly UiStep[], index: number): Promise<number> => {
    const uiStep = uiSteps[index]
    if (index === 0 || uiStep?.kind !== 'click') return index
    const shown = await drive.present(uiStep.role, uiStep.label, signal)
    return shown ? index : resumeAt(uiSteps, index - 1)
  }
  const performSteps = async (turn: number, place: UiPlace, from = 0): Promise<void> => {
    const uiSteps = turns[turn]?.[place]
    if (uiSteps === undefined || from >= uiSteps.length) return
    const unit = new AbortController()
    const interrupted = new AbortController()
    window.addEventListener('blur', () => interrupted.abort(), {signal: unit.signal})
    const run = AbortSignal.any([signal, interrupted.signal])
    const at = {index: from}
    try {
      for (; at.index < uiSteps.length; at.index++) {
        const uiStep = uiSteps[at.index]
        report(turn, uiStepAt(turn, place, at.index))
        await pace.beat(run)
        if (run.aborted || uiStep === undefined) break
        await performStep(drive, pace, options.withFocus, uiStep, run)
      }
    } catch (error) {
      if (signal.aborted || !interrupted.signal.aborted) throw error
    } finally {
      unit.abort()
    }
    if (!interrupted.signal.aborted || signal.aborted || at.index >= uiSteps.length) return
    await pace.beat(signal)
    return performSteps(turn, place, await resumeAt(uiSteps, at.index))
  }
  const waitFor = (turnFinished: Promise<void> | undefined): Promise<void> =>
    turnFinished === undefined ? Promise.resolve() : Promise.race([turnFinished, aborted(signal)])
  const sendWhenFree = async (prompt: string): Promise<void> => {
    await hold.wait(signal)
    await drive.shown('textbox', COMPOSER, signal)
    await options.withFocus(signal, () => drive.send(prompt, signal))
  }
  const playTurn = async (turn: Turn, index: number): Promise<void> => {
    await performSteps(index, 'before')
    if (turn.queued !== true) await waitFor(finished[index - 1]?.promise)
    if (signal.aborted) return
    if (turn.queued !== true) report(index, stepAt(index))
    await pace.beat(signal)
    if (signal.aborted) return
    await sendWhenFree(turn.prompt)
    if (turn.queued === true && unplayed.includes(index)) {
      reported.queued += 1
      report(reported.turn, reported.step, reported.ended)
    }
    if (turn.after !== undefined) await waitFor(finished[index]?.promise)
    await performSteps(index, 'after')
  }
  const playTurns = async (): Promise<void> => {
    report(0, start.step)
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
      void engine.dispose()
    },
  }
}
