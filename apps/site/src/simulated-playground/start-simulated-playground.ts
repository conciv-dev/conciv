import {createConciv} from '@conciv/app'
import {makeEngineRpcClient} from '@conciv/client'
import {widgetErrors} from '@conciv/errors'
import type {SemanticNode} from '@conciv/protocol/simulation'
import {OpaqueEngine} from '@internal/frontend-app-api'
import {createWidgetDom, type WidgetDom} from '@internal/frontend-defaults/drive/widget-dom'
import page from '@internal/plugin-page'
import {createFakeEngine, type FakeGate, type FakeReply} from '@internal/test-utils'

type SimulatedStep = {readonly label: string; readonly reply: FakeReply; readonly holdMs: number}

export type SimulatedScript = {readonly prompt: string; readonly steps: readonly SimulatedStep[]}

export type SimulatedStepLabel = {readonly label: string; readonly tool: boolean}

export type SimulatedPlayback = {
  readonly steps: readonly SimulatedStepLabel[]
  readonly play: (signal: AbortSignal) => Promise<void>
  readonly reset: () => Promise<void>
  readonly hold: () => void
  readonly resume: () => void
  readonly setSpeed: (speed: number) => void
  readonly dispose: () => void
}

type StartOptions = {
  readonly host: HTMLElement
  readonly script: SimulatedScript
  readonly session: string
  readonly root: string
  readonly reducedMotion: boolean
  readonly onStep: (step: number) => void
  readonly mounting: AbortSignal
}

const MODEL = 'Playground script'

const COMPOSER = 'Message the conciv agent'

const MORE_ACTIONS = 'More composer actions'

const NEW_SESSION = 'Start a new session'

const READING_TOKENS_PER_SECOND = 25

const FIRST_STEP_MS = 200

const TYPED_MS = 900

const WATCHED: MutationObserverInit = {subtree: true, childList: true, attributes: true, characterData: true}

const LOGGED: MutationObserverInit = {subtree: true, childList: true, characterData: true}

function orAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T | undefined> {
  if (signal.aborted) return Promise.resolve(undefined)
  return new Promise((resolve, reject) => {
    const stop = (): void => resolve(undefined)
    signal.addEventListener('abort', stop, {once: true})
    void promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', stop))
  })
}

async function pause(milliseconds: number, signal: AbortSignal): Promise<void> {
  const elapsed = Promise.withResolvers<void>()
  const timer = setTimeout(elapsed.resolve, milliseconds)
  await orAborted(elapsed.promise, signal)
  clearTimeout(timer)
}

function createClock(reducedMotion: boolean) {
  const state: {speed: number; held: PromiseWithResolvers<void> | undefined} = {speed: 1, held: undefined}
  const resumed = (): Promise<void> => state.held?.promise ?? Promise.resolve()
  const wait = async (milliseconds: number, signal: AbortSignal): Promise<void> => {
    await orAborted(resumed(), signal)
    if (!reducedMotion) await pause(milliseconds / state.speed, signal)
    await orAborted(resumed(), signal)
  }
  return {
    wait,
    tokensPerSecond: async (): Promise<number> => {
      await resumed()
      return READING_TOKENS_PER_SECOND * state.speed
    },
    hold: (): void => {
      state.held ??= Promise.withResolvers<void>()
    },
    resume: (): void => {
      state.held?.resolve()
      state.held = undefined
    },
    setSpeed: (speed: number): void => {
      state.speed = speed
    },
  }
}

function widgetRoot(element: HTMLElement): ShadowRoot {
  const root = element.querySelector(':scope > [data-conciv-root]')?.shadowRoot
  if (root === null || root === undefined) throw widgetErrors.NOT_MOUNTED()
  return root
}

async function untilShown(
  root: ShadowRoot,
  find: () => SemanticNode | undefined,
  signal: AbortSignal,
): Promise<SemanticNode | undefined> {
  const found = find()
  if (found !== undefined || signal.aborted) return found
  const shown = Promise.withResolvers<SemanticNode>()
  const observer = new MutationObserver(() => {
    const node = find()
    if (node !== undefined) shown.resolve(node)
  })
  observer.observe(root, WATCHED)
  const node = await orAborted(shown.promise, signal)
  observer.disconnect()
  return node
}

function loggedText(log: Element): string {
  const copy = log.cloneNode(true)
  if (!(copy instanceof Element)) return ''
  copy.querySelectorAll('[role="status"]').forEach((status) => status.remove())
  return copy.textContent
}

async function nextLogged(root: ShadowRoot, signal: AbortSignal): Promise<void> {
  const log = root.querySelector('[role="log"]')
  if (log === null) return
  const before = loggedText(log)
  const changed = Promise.withResolvers<void>()
  const observer = new MutationObserver(() => {
    if (loggedText(log) !== before) changed.resolve()
  })
  observer.observe(log, LOGGED)
  await orAborted(changed.promise, signal)
  observer.disconnect()
}

async function drain(events: AsyncIterator<unknown>): Promise<void> {
  const next = await events.next()
  if (next.done !== true) return drain(events)
}

function named(dom: WidgetDom, role: string, label: string): SemanticNode | undefined {
  return dom.snapshot().nodes.find((node) => node.role === role && node.label === label && node.disabled !== true)
}

export async function startSimulatedPlayground({
  host,
  script,
  session,
  root: demoApp,
  reducedMotion,
  onStep,
  mounting,
}: StartOptions): Promise<SimulatedPlayback> {
  const clock = createClock(reducedMotion)
  const engine = createFakeEngine({
    harnesses: [
      {
        models: [{id: 'playground', name: MODEL}],
        defaultModel: 'playground',
        modelsFailed: false,
        harness: {id: 'playground', name: session, imageInput: false, persistentPty: false},
        login: {loggedIn: true},
      },
    ],
    plugins: [[page, {root: demoApp}]],
    ...(reducedMotion ? {} : {tokensPerSecond: clock.tokensPerSecond}),
  })
  const conciv = createConciv({
    engine: OpaqueEngine.createInstance('v1', {connection: engine.connection, apiBase: engine.apiBase}),
    settings: {surface: 'dock', launcher: false, defaultOpen: true},
  })
  const lifetime = new AbortController()
  const element = host.appendChild(document.createElement('div'))
  element.className = 'h-full'
  const dispose = (): void => {
    lifetime.abort()
    clock.resume()
    conciv.unmount()
    element.remove()
    engine.dispose().catch((error: unknown) => console.error('the playground engine did not stop', error))
  }
  const client = makeEngineRpcClient(() => engine.connection)
  try {
    const plugins = await client.plugin.list(undefined, {signal: mounting})
    const [failed] = plugins.data.flatMap((plugin) => (plugin.state.status === 'failed' ? [plugin.state.error] : []))
    if (failed !== undefined) throw new Error(failed)
    mounting.throwIfAborted()
    await conciv.mount(element)
  } catch (error) {
    dispose()
    throw error
  }
  const root = widgetRoot(element)
  const dom = createWidgetDom(root)
  const queued: {gate: FakeGate | undefined} = {gate: undefined}
  const nextGate = (): FakeGate => {
    if (queued.gate !== undefined) return queued.gate
    const gate = engine.gate()
    queued.gate = gate
    void gate.started.then(() => {
      if (queued.gate === gate) queued.gate = undefined
    })
    return gate
  }
  const runEnded = async (signal: AbortSignal): Promise<void> => {
    const {runs} = await client.runs.list({limit: 1})
    const runId = runs[0]?.runId
    if (runId === undefined) return
    const events = await client.chat.join({runId}, {signal})
    await drain(events[Symbol.asyncIterator]())
  }
  const ask = async (signal: AbortSignal): Promise<FakeGate | undefined> => {
    onStep(0)
    await clock.wait(FIRST_STEP_MS, signal)
    const composer = await untilShown(root, () => named(dom, 'textbox', COMPOSER), signal)
    if (composer === undefined) return undefined
    dom.focus(composer.element)
    dom.type(script.prompt)
    await clock.wait(TYPED_MS, signal)
    if (signal.aborted) return undefined
    const gate = nextGate()
    dom.press('enter')
    return gate
  }
  const playStep = async (
    step: SimulatedStep,
    index: number,
    gate: FakeGate,
    signal: AbortSignal,
  ): Promise<FakeGate | undefined> => {
    await orAborted(gate.started, signal)
    if (signal.aborted) return undefined
    await clock.wait(step.holdMs, signal)
    if (signal.aborted) return undefined
    engine.reply(step.reply)
    const next = index < script.steps.length - 1 ? nextGate() : undefined
    const shown = nextLogged(root, signal)
    gate.release()
    await shown
    if (signal.aborted) return undefined
    onStep(index + 1)
    return next
  }
  const play = async (signal: AbortSignal): Promise<void> => {
    await script.steps.reduce<Promise<FakeGate | undefined>>(async (previous, step, index) => {
      const gate = await previous
      return gate === undefined ? undefined : playStep(step, index, gate, signal)
    }, ask(signal))
    if (!signal.aborted) await runEnded(signal)
  }
  const clickNamed = async (role: string, label: string): Promise<void> => {
    const node = await untilShown(root, () => named(dom, role, label), lifetime.signal)
    if (node !== undefined) dom.click({target: node.element, x: 1, y: 1})
  }
  const reset = async (): Promise<void> => {
    const {runs} = await client.runs.list({status: ['running']})
    await Promise.all(runs.map((run) => client.chat.stop({sessionId: run.sessionId, runIds: [run.runId]})))
    await clickNamed('button', MORE_ACTIONS)
    await clickNamed('menuitem', NEW_SESSION)
  }
  return {
    steps: [
      {label: 'You ask', tool: false},
      ...script.steps.map((step) => ({label: step.label, tool: step.reply.kind === 'execute'})),
    ],
    play,
    reset,
    hold: clock.hold,
    resume: clock.resume,
    setSpeed: clock.setSpeed,
    dispose,
  }
}
