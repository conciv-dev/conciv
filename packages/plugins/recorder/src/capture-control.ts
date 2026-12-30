export * as CaptureControlModel from './capture-control.js'
import type {EvlogError} from 'evlog'
import {ClientRings} from './rings.js'
import type {RecorderControl} from './rpc.js'
import {recorderErrors} from './errors/errors.js'
import {makeMachineDriver} from './machine-driver.js'
import {RecorderCaptureControlMachine} from './capture-control-machine.js'
import {Clock, Context, Effect, Layer, Option, PubSub, Schedule, Stream, SubscriptionRef} from 'effect'

const CAPTURE_TICK = '5 seconds'

type StartedCapture = {readonly captureId: string; readonly startTs: number; readonly streamed: number}

type StoppedCapture = RecorderCaptureControlMachine.CaptureRange & {readonly streamed: number}

type CaptureControlInterface = {
  readonly controls: Stream.Stream<RecorderControl>
  readonly emit: (commands: readonly RecorderControl[]) => Effect.Effect<number>
  readonly isLive: Effect.Effect<boolean>
  readonly startCapture: (tabId: string) => Effect.Effect<StartedCapture>
  readonly stopCapture: (captureId: string) => Effect.Effect<StoppedCapture, EvlogError>
  readonly renewViewer: (viewerId: string) => Effect.Effect<void>
  readonly dropViewer: (viewerId: string) => Effect.Effect<void>
  readonly awaitStreamAfter: (
    page: {readonly tabId: string; readonly streamed: number},
    timeoutMs: number,
  ) => Effect.Effect<boolean>
  readonly awaitSnapshotAfter: (
    page: {readonly tabId: string; readonly streamed: number},
    timeoutMs: number,
  ) => Effect.Effect<boolean>
  readonly awaitAnyStreamAfter: (cursor: number, timeoutMs: number) => Effect.Effect<boolean>
}

export const CaptureControl = Context.Service<CaptureControlInterface>('@conciv/plugin-recorder/CaptureControl')

function readStop(
  effects: readonly RecorderCaptureControlMachine.CaptureControlEffect[],
): RecorderCaptureControlMachine.CaptureRange | undefined {
  return effects.flatMap((effect) => (effect.type === 'answer-stop' && effect.range ? [effect.range] : []))[0]
}

export const captureControlLayer = Layer.effect(
  CaptureControl,
  Effect.gen(function* () {
    const rings = yield* ClientRings
    const controls = yield* PubSub.unbounded<RecorderControl>()
    const driver = yield* makeMachineDriver({
      initial: RecorderCaptureControlMachine.initialCaptureControl,
      transition: RecorderCaptureControlMachine.transitionCaptureControl,
      run: (command: RecorderCaptureControlMachine.CaptureControlEffect) =>
        command.type === 'emit' ? Effect.asVoid(PubSub.publish(controls, command.control)) : Effect.void,
    })
    const appendCursor = SubscriptionRef.get(rings.appendCursor)

    const emit = (commands: readonly RecorderControl[]) =>
      Effect.flatMap(appendCursor, (cursor) => Effect.as(PubSub.publishAll(controls, commands), cursor))

    const dispatch = Effect.fn('recorder.capture.dispatch')(function* (
      event: (now: number) => RecorderCaptureControlMachine.CaptureControlEvent,
    ) {
      const now = yield* Clock.currentTimeMillis
      const effects = yield* driver.dispatch(event(now))
      return {effects, now}
    })

    const tick = dispatch((now) => ({type: 'clock.ticked', now}))

    yield* tick.pipe(Effect.repeat(Schedule.spaced(CAPTURE_TICK)), Effect.forkScoped)
    yield* Effect.addFinalizer(() => dispatch(() => ({type: 'disposed'})))

    const awaitStreamAfter = (page: {readonly tabId: string; readonly streamed: number}, timeoutMs: number) =>
      rings.appendCursor.pipe(
        SubscriptionRef.changes,
        Stream.mapEffect(() => rings.head(page.tabId)),
        Stream.filter((head) => head > page.streamed),
        Stream.runHead,
        Effect.timeoutOption(timeoutMs),
        Effect.map(Option.isSome),
      )

    const awaitSnapshotAfter = (page: {readonly tabId: string; readonly streamed: number}, timeoutMs: number) =>
      rings.appendCursor.pipe(
        SubscriptionRef.changes,
        Stream.mapEffect(() => rings.since(page.streamed, page.tabId)),
        Stream.filter((fresh) => fresh.some((event) => event.type === 2)),
        Stream.runHead,
        Effect.timeoutOption(timeoutMs),
        Effect.map(Option.isSome),
      )

    const awaitAnyStreamAfter = (cursor: number, timeoutMs: number) =>
      rings.appendCursor.pipe(
        SubscriptionRef.changes,
        Stream.filter((appended) => appended > cursor),
        Stream.runHead,
        Effect.timeoutOption(timeoutMs),
        Effect.map(Option.isSome),
      )

    return CaptureControl.of({
      controls: Stream.fromPubSub(controls),
      emit,
      isLive: Effect.map(
        Effect.andThen(tick, SubscriptionRef.get(driver.state)),
        RecorderCaptureControlMachine.isCaptureLive,
      ),
      startCapture: Effect.fn('recorder.capture.start')(function* (tabId: string) {
        const captureId = yield* Effect.sync(() => crypto.randomUUID())
        const streamed = yield* rings.head(tabId)
        const {now} = yield* dispatch((at) => ({type: 'capture.started', captureId, tabId, now: at}))
        return {captureId, startTs: now, streamed}
      }),
      stopCapture: Effect.fn('recorder.capture.stop')(function* (captureId: string) {
        const {effects} = yield* dispatch((now) => ({type: 'capture.stopped', captureId, now}))
        const range = readStop(effects)
        if (!range) return yield* Effect.fail(recorderErrors.CAPTURE_NOT_FOUND({captureId}))
        return {...range, streamed: yield* rings.head(range.tabId)}
      }),
      renewViewer: (viewerId) => Effect.asVoid(dispatch((now) => ({type: 'viewer.renewed', viewerId, now}))),
      dropViewer: (viewerId) => Effect.asVoid(dispatch((now) => ({type: 'viewer.dropped', viewerId, now}))),
      awaitStreamAfter,
      awaitSnapshotAfter,
      awaitAnyStreamAfter,
    })
  }),
)
