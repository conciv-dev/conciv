import {Effect, Queue, Ref, Stream} from 'effect'
import type {Context} from '@conciv/frontend-plugin-api'
import type {Buttons, Saved} from './devtools-flight-machine.js'
import {ButtonsChange, Definition, type ButtonsRecord} from './rpc.js'

const CHANGE = 'rpc.experimental.tanstack.devtoolsButtons'

export type Seen = {readonly revision: number; readonly sent: number}

export type Arrival = {readonly record: ButtonsRecord; readonly own: boolean; readonly write: number}

export function admitRecord(seen: Seen, arrival: Arrival): [readonly Buttons<Saved>[], Seen] {
  const {record, own, write} = arrival
  const stale = record.revision <= seen.revision || (own && write < seen.sent)
  return [stale ? [] : [record.buttons], {...seen, revision: Math.max(seen.revision, record.revision)}]
}

export function makeSavedButtons(client: Context['client']) {
  return Effect.gen(function* () {
    const rpc = client.rpc(Definition)
    const writer = crypto.randomUUID()
    const seen = yield* Ref.make<Seen>({revision: -1, sent: 0})
    const writes = yield* Queue.unbounded<{readonly buttons: Buttons<Saved>; readonly write: number}>()

    const accept = (arrival: Arrival) => Ref.modify(seen, (current) => admitRecord(current, arrival))

    const read = Effect.tryPromise(() => rpc.devtoolsButtons()).pipe(
      Effect.flatMap((record) => accept({record, own: false, write: 0})),
      Effect.catchCause((cause) =>
        Effect.logError('tanstack: the devtools button choices could not be read', cause).pipe(Effect.as([])),
      ),
    )

    const receive = (data: unknown) => {
      const change = ButtonsChange.safeParse(data)
      return change.success
        ? accept({record: change.data, own: change.data.writer === writer, write: change.data.write})
        : Effect.succeed([])
    }

    yield* Stream.fromQueue(writes).pipe(
      Stream.runForEach(({buttons, write}) =>
        Effect.tryPromise(() => rpc.setDevtoolsButtons({buttons, writer, write})).pipe(
          Effect.catchCause((cause) => Effect.logError('tanstack: a devtools button choice was not saved', cause)),
        ),
      ),
      Effect.forkScoped({startImmediately: true}),
    )

    const saved: Stream.Stream<Buttons<Saved>> = Stream.fromAsyncIterable(
      client.event.subscribe({types: [CHANGE]}),
      (cause) => cause,
    ).pipe(
      Stream.mapEffect((event) => (event.type === 'server.connected' ? read : receive(event.data))),
      Stream.flattenIterable,
      Stream.ignoreCause({log: 'Error'}),
    )

    const save = (buttons: Buttons<Saved>) =>
      Ref.modify(seen, (current) => [current.sent + 1, {...current, sent: current.sent + 1}]).pipe(
        Effect.flatMap((write) => Queue.offer(writes, {buttons, write})),
        Effect.asVoid,
      )

    return {saved, save}
  })
}
