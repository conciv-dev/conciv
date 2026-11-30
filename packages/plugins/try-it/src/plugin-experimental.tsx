import {Effect, Fiber, Layer, type ManagedRuntime, Scope, Stream, SubscriptionRef} from 'effect'
import {from, type Accessor} from 'solid-js'
import {
  createKeyed,
  createScopedRuntime,
  Plugin,
  Server,
  Style,
  type ServerEntry,
  type SetupContext,
} from '@conciv/frontend-plugin-api'
import {connectPorts} from '@conciv/types/connect-ports'
import {connect} from './connect.js'
import {TryItConnectMachine} from './connect-machine.js'
import {ConnectPane} from './connect-pane.js'
import {localNetworkAccess} from './local-network-access.js'
import {probeCore, TryItProbe} from './probe.js'
import {sessionStart} from './session-start.js'
import {StartPane} from './start-pane.js'
import {TrySession} from './try-session.js'
import {z} from 'zod'
import pluginCss from './.generated/css.js'

const Milliseconds = z.number().int().positive()

const TryItOptions = z.object({
  token: z.uuid().optional(),
  probeMs: Milliseconds.default(2_000),
  holdMs: Milliseconds.default(600),
  slowMs: Milliseconds.default(60_000),
})

function follow<A>(
  runtime: ManagedRuntime.ManagedRuntime<never, never>,
  ref: SubscriptionRef.SubscriptionRef<A>,
): Accessor<A> {
  return from<A>((set) => {
    const fiber = runtime.runFork(
      Stream.runForEach(SubscriptionRef.changes(ref), (value) => Effect.sync(() => set(() => value))),
    )
    return () => void runtime.runFork(Fiber.interrupt(fiber))
  }, SubscriptionRef.getUnsafe(ref))
}

function entry(state: TryItConnectMachine.ConnectState, token: string, cover: ServerEntry['cover']): ServerEntry {
  if (state.status === 'connected') {
    return {id: 'core', name: 'conciv', state: 'ready', http: {url: state.base, password: token}, cover}
  }
  return {id: 'core', name: 'conciv', state: 'starting', cover}
}

type TryItTimings = {readonly probeMs: number; readonly holdMs: number; readonly slowMs: number}

function connectWith(ctx: SetupContext<Plugin.Declarations>, options: TryItTimings, token: string): void {
  const {runtime, scope} = createScopedRuntime(
    Layer.succeed(TryItProbe, {probe: probeCore(token, connectPorts(), options.probeMs)}),
  )
  const started = runtime.runSync(
    Effect.all({
      connection: connect({timings: options}),
      access: localNetworkAccess(),
    }).pipe(Scope.provide(scope)),
  )
  const state = follow(runtime, started.connection.state)
  const access = follow(runtime, started.access)
  const copied = () => void runtime.runFork(started.connection.dispatch({type: 'copied'}))
  const cover = () => (
    <ConnectPane ui={ctx.ui} token={token} state={state} localNetworkAccess={access} onCopied={copied} />
  )

  ctx.add(Server, () => ({
    ready: !TryItConnectMachine.awaitingFirstSweep(state()),
    order: 0,
    entries: [entry(state(), token, cover)],
  }))
}

const tryIt: Plugin.Definition = Plugin.define({
  setup(ctx) {
    ctx.add(Style, pluginCss)
    const options = TryItOptions.parse(ctx.options)
    const session = ctx.use(TrySession)
    const {runtime} = createScopedRuntime(Layer.empty)
    const starting = runtime.runSync(sessionStart())
    const startState = follow(runtime, starting.state)
    const token = () => {
      if (options.token !== undefined) return options.token
      const current = startState()
      return current.status === 'started' ? current.token : undefined
    }
    const start = () => {
      const live = session()
      if (live.status !== 'active') return
      void runtime.runPromise(starting.start(live.value.start))
    }
    const cover = () => <StartPane ui={ctx.ui} session={session} state={startState} onStart={start} />
    const startEntry: ServerEntry = {id: 'core', name: 'conciv', state: 'starting', cover}

    ctx.add(Server, () => (token() === undefined ? {ready: true, order: 0, entries: [startEntry]} : undefined))
    createKeyed(token, (value) => connectWith(ctx, options, value))
  },
})

export {TrySession} from './try-session.js'

export default tryIt
