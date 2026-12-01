import {AsyncIteratorClass, ORPCError, type Router} from '@orpc/server'
import type {EffectWrapOptions, WithEffectContext} from '@orpc/effect'
import {RPCHandler as PortHandler} from '@orpc/server/message-port'
import {Effect, Queue} from 'effect'
import {answerCatalogErrors, contractError} from '@conciv/protocol'
import {SIMULATION_ERROR_STATUS} from '@conciv/protocol/simulation'
import {simulationErrors} from '@conciv/errors'

const MAX_OUTBOUND_BYTES = 64 * 1024 * 1024

const MAX_WAITING_MESSAGES = 256

export type Connection = {
  readonly status: () => 'open' | 'closed'
  readonly bufferedAmount: () => number
  readonly terminate: () => void
}

export function isClosed(connection: Connection): boolean {
  return connection.status() === 'closed'
}

export type Context = {readonly connection: Connection} & Pick<WithEffectContext<never>, 'effect/wrap'>

function withinOutboundLimit(connection: Connection, value: unknown): boolean {
  const bytes = new TextEncoder().encode(JSON.stringify(value)).byteLength
  return bytes <= MAX_OUTBOUND_BYTES && connection.bufferedAmount() + bytes <= MAX_OUTBOUND_BYTES
}

function nextValue<A>(queue: Queue.Dequeue<A>, connection: Connection): Promise<IteratorResult<A, undefined>> {
  const ended: IteratorResult<A, undefined> = {done: true, value: undefined}
  return Effect.runPromise(
    Queue.take(queue).pipe(
      Effect.map((value): IteratorResult<A, undefined> => {
        if (withinOutboundLimit(connection, value)) return {done: false, value}
        connection.terminate()
        return ended
      }),
      Effect.catchCause(() => Effect.succeed(ended)),
    ),
  )
}

export function notifications<A>(
  queue: Queue.Dequeue<A>,
  connection: Connection,
  release: Effect.Effect<void>,
): AsyncIteratorClass<A, undefined> {
  return new AsyncIteratorClass(
    () => nextValue(queue, connection),
    () => Effect.runPromise(release),
  )
}

function oneAtATime(): OneAtATime {
  const state = {waiting: 0, tail: Promise.resolve()}
  return <A>({next}: {next: () => Promise<A>}): Promise<A> => {
    if (state.waiting >= MAX_WAITING_MESSAGES) return Promise.reject(contractError(simulationErrors.QUEUE_FULL(), {}))
    state.waiting += 1
    const run = state.tail.then(() => {
      state.waiting -= 1
      return next()
    })
    state.tail = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }
}

function recordSimulationError(options: EffectWrapOptions) {
  return (failure: unknown, answer: ORPCError<string, unknown>): Effect.Effect<void> =>
    answer.code === 'INTERNAL_SERVER_ERROR'
      ? Effect.logError('a simulation error the procedure does not declare', {path: options.path, error: failure})
      : Effect.void
}

function wrapSimulationEffect<A>(
  effect: Effect.Effect<A, unknown>,
  options: EffectWrapOptions,
): Effect.Effect<A, unknown> {
  return effect.pipe(
    answerCatalogErrors(simulationErrors._prefix, options.procedure['~orpc'].errorMap, recordSimulationError(options)),
  )
}

type OneAtATime = <A>(options: {next: () => Promise<A>}) => Promise<A>

export type HandlerOptions = {
  readonly interceptors: OneAtATime[]
  readonly errorStatusMap: typeof SIMULATION_ERROR_STATUS
}

export function handlerOptions(): HandlerOptions {
  return {interceptors: [oneAtATime()], errorStatusMap: SIMULATION_ERROR_STATUS}
}

export function handlerContext(connection: Connection): Context {
  return {connection, 'effect/wrap': wrapSimulationEffect}
}

export type PortServer = {readonly connect: () => MessagePort; readonly close: () => Promise<void>}

export function servePorts(
  router: Router<Context>,
  close: (connection: Connection) => Effect.Effect<void>,
): PortServer {
  const handler = new PortHandler(router, handlerOptions())
  const open = new Set<() => Promise<void>>()
  return {
    connect: () => {
      const {port1, port2} = new MessageChannel()
      const state: {status: 'open' | 'closed'} = {status: 'open'}
      const end = async (): Promise<void> => {
        if (state.status === 'closed') return
        state.status = 'closed'
        open.delete(end)
        port1.close()
        await handler.close(port1)
        await Effect.runPromise(close(connection))
      }
      const connection: Connection = {status: () => state.status, bufferedAmount: () => 0, terminate: () => void end()}
      open.add(end)
      port1.addEventListener('close', () => void end(), {once: true})
      handler.upgrade(port1, {context: handlerContext(connection)})
      port1.start()
      return port2
    },
    close: async () => {
      await Promise.all(Array.from(open, (end) => end()))
    },
  }
}
