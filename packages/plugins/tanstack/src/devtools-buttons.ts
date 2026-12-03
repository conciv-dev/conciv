import {Effect, Queue, Semaphore} from 'effect'
import type {Context} from '@conciv/backend-plugin-api/effect/plugin'
import {unseen} from './devtools-flight-machine.js'
import {ButtonsRecord, type ButtonsChange, type ButtonsInput} from './rpc.js'

const UNSEEN: ButtonsRecord = {buttons: unseen, revision: 0}

export function makeDevtoolsButtons(storage: Context['storage'], directory: string) {
  return Effect.gen(function* () {
    const key = `devtools-buttons:${directory}`
    const writes = yield* Semaphore.make(1)
    const changes = yield* Queue.unbounded<ButtonsChange>()
    const read = storage.get(key).pipe(
      Effect.map((value) => {
        const parsed = ButtonsRecord.safeParse(value)
        return parsed.success ? parsed.data : UNSEEN
      }),
    )
    const write = (input: ButtonsInput) =>
      writes.withPermits(1)(
        Effect.gen(function* () {
          const current = yield* read
          const next: ButtonsRecord = {buttons: input.buttons, revision: current.revision + 1}
          yield* storage.set(key, next)
          yield* Queue.offer(changes, {...next, writer: input.writer, write: input.write})
          return next
        }),
      )
    return {read, write, changes}
  })
}
