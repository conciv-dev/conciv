import {EventEmitter, once} from 'node:events'
import {z} from 'zod'
import {Plugin} from '@conciv/backend-plugin-api'
import type {LogEvent} from '@conciv/protocol'

async function collect(events: AsyncIterator<LogEvent>, seen: LogEvent[], arrived: EventEmitter): Promise<void> {
  for (let next = await events.next(); next.done !== true; next = await events.next()) {
    seen.push(next.value)
    arrived.emit('event')
  }
}

async function waitFor(seen: readonly LogEvent[], arrived: EventEmitter, message: string): Promise<LogEvent[]> {
  const found = seen.filter((event) => event.message === message)
  if (found.length > 0) return found
  await once(arrived, 'event')
  return waitFor(seen, arrived, message)
}

async function first<Value>(values: AsyncIterable<Value>): Promise<Value | undefined> {
  const reading = values[Symbol.asyncIterator]()
  const {value} = await reading.next()
  await reading.return?.()
  return value
}

export default Plugin.define({
  id: 'insights-reader',
  async setup(ctx) {
    const tail = ctx.logs.tail[Symbol.asyncIterator]()
    const seen: LogEvent[] = []
    const arrived = new EventEmitter()
    void collect(tail, seen, arrived)
    await ctx.rpc.register(
      {
        id: 'insights-reader',
        methods: {
          errors: {input: z.object({where: z.string()}), output: z.unknown()},
          failures: {input: z.object({}), output: z.unknown()},
          runs: {input: z.object({}), output: z.unknown()},
          seen: {input: z.object({message: z.string()}), output: z.unknown()},
          level: {input: z.object({}), output: z.unknown()},
        },
        events: {},
      },
      {
        errors: ({where}) =>
          ctx.logs
            .query({where, limit: 5})
            .catch((error: unknown) => ({refused: error instanceof Error ? error.message : String(error)})),
        failures: () => ctx.logs.attributes({where: 'level == "error" && source == "client"', key: 'message'}),
        runs: () => ctx.session.runs.list({}),
        seen: ({message}) => waitFor(seen, arrived, message),
        level: () => first(ctx.logs.level),
      },
    )
    return async () => {
      await tail.return?.()
    }
  },
})
