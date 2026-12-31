import {clientErrors} from '@conciv/errors'
import {isEngineUnreachable} from '../connection/engine-connection.js'

export type SelectedEvent<A extends {readonly type: string}, Type extends string> = A extends unknown
  ? [Extract<Type, A['type']>] extends [never]
    ? never
    : A
  : never

export type SubscribeOptions<Type extends string = string> = {
  readonly types?: ReadonlyArray<Type>
  readonly signal?: AbortSignal
  readonly onActivity?: () => void
}

export function make<A extends {readonly type: string}>(
  connect: (signal: AbortSignal, onActivity: () => void) => AsyncIterable<A>,
) {
  type Completion = {readonly status: 'done'} | {readonly status: 'failed'; readonly error: unknown}
  type Subscriber = {
    push: (value: A) => void
    finish: (completion: Completion) => void
    activity?: () => void
  }
  type Connection = {
    controller: AbortController
    subscribers: Set<Subscriber>
    connected?: A
  }

  let current: Connection | undefined
  const capacity = 4_096

  const ended = (error: unknown): Completion =>
    isEngineUnreachable(error) ? {status: 'done'} : {status: 'failed', error}

  function stop(connection: Connection) {
    connection.connected = undefined
    connection.controller.abort()
    if (current === connection) current = undefined
  }

  async function run(connection: Connection) {
    let iterator: AsyncIterator<A> | undefined
    let completion: Completion = {status: 'done'}
    try {
      if (connection.controller.signal.aborted) return
      iterator = connect(connection.controller.signal, () => {
        connection.subscribers.forEach((subscriber) => subscriber.activity?.())
      })[Symbol.asyncIterator]()
      while (!connection.controller.signal.aborted) {
        const item = await iterator.next()
        if (item.done || connection.controller.signal.aborted) break
        if (item.value.type === 'server.connected') connection.connected = item.value
        connection.subscribers.forEach((subscriber) => subscriber.push(item.value))
      }
    } catch (error) {
      completion = ended(error)
    } finally {
      stop(connection)
      try {
        await iterator?.return?.()
      } catch (error) {
        if (completion.status === 'done') completion = ended(error)
      }
      connection.subscribers.forEach((subscriber) => subscriber.finish(completion))
    }
  }

  return {
    subscribe<Type extends Exclude<A['type'], 'server.connected'> = Exclude<A['type'], 'server.connected'>>(
      options?: SubscribeOptions<Type>,
    ): AsyncIterable<SelectedEvent<A, Type | 'server.connected'>> {
      return {
        [Symbol.asyncIterator]() {
          type Item = A & SelectedEvent<A, Type | 'server.connected'>
          const pending: ReturnType<typeof Promise.withResolvers<IteratorResult<Item>>>[] = []
          const queued: Item[] = []
          let started = false
          let completion: Completion | undefined
          let connection: Connection | undefined
          const types = options?.types?.length ? new Set<string>(options.types) : undefined
          const selected = (value: A): value is Item =>
            !types || value.type === 'server.connected' || types.has(value.type)

          function finish(result: Completion, discard = true) {
            completion = result
            if (discard) queued.length = 0
            options?.signal?.removeEventListener('abort', abort)
            if (connection?.subscribers.delete(subscriber) && !connection.subscribers.size) stop(connection)
            pending.splice(0).forEach((request) => {
              if (result.status === 'failed') request.reject(result.error)
              else request.resolve({done: true, value: undefined})
            })
          }

          function abort() {
            finish({status: 'done'})
          }

          const subscriber: Subscriber = {
            activity: options?.onActivity,
            finish(result) {
              finish(result, false)
            },
            push(value) {
              if (completion) return
              if (!selected(value)) return
              const request = pending.shift()
              if (request) {
                request.resolve({done: false, value})
                return
              }
              if (queued.length === capacity) {
                finish({status: 'failed', error: clientErrors.SUBSCRIBER_OVERFLOW({capacity})})
                return
              }
              queued.push(value)
            },
          }

          function start() {
            if (completion) return
            const fresh = !current
            connection = current ?? {
              controller: new AbortController(),
              subscribers: new Set<Subscriber>(),
            }
            current = connection
            connection.subscribers.add(subscriber)
            if (connection.connected) void subscriber.push(connection.connected)
            if (fresh) void run(connection)
          }

          return {
            next(): Promise<IteratorResult<Item>> {
              const value = queued.shift()
              if (value) return Promise.resolve({done: false, value})
              if (completion) {
                if (completion.status === 'failed') return Promise.reject(completion.error)
                return Promise.resolve({done: true, value: undefined})
              }
              if (options?.signal?.aborted) {
                abort()
                return Promise.resolve({done: true, value: undefined})
              }
              const request = Promise.withResolvers<IteratorResult<Item>>()
              pending.push(request)
              if (!started) {
                started = true
                options?.signal?.addEventListener('abort', abort, {once: true})
                start()
              }
              return request.promise
            },
            return(): Promise<IteratorResult<Item>> {
              finish({status: 'done'})
              return Promise.resolve({done: true, value: undefined})
            },
          }
        },
      }
    },
  }
}
