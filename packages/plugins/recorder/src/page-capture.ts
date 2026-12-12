import {delay, noop} from 'es-toolkit'
import {onCleanup, type Accessor} from 'solid-js'
import {z} from 'zod'
import type {Context} from '@conciv/frontend-plugin-api'
import {Page} from '@conciv/frontend-plugin-api/page'
import {Recorder, type RecorderControl} from './rpc.js'
import type {RecorderBootMachine} from './boot-machine.js'
import {runBoot} from './boot.js'
import {loadCaptureLibrary, recordPage} from './capture.js'
import {openCaptureSession} from './capture-session.js'
import {makeFlusher} from './flusher.js'
import type {ReplayFollow} from './player.js'
import {causeFrom, recorderErrors} from './errors/errors.js'

type PageCapture = {
  readonly boot: Accessor<RecorderBootMachine.BootState>
  readonly flushNow: () => Promise<void>
}

export function bootCapture(ctx: Context, clientId: string): PageCapture {
  const recorder = ctx.client.rpc(Recorder)
  const page = ctx.use(Page)
  const onControl = (listener: (control: RecorderControl) => void, signal: AbortSignal): void =>
    void recorder.events.on('control', (event) => listener(event.data), {signal})
  const readConfig = (signal: AbortSignal) =>
    recorder.config(undefined, {signal}).catch((cause: unknown) => {
      throw recorderErrors.CONFIG_READ_FAILED(causeFrom(cause))
    })

  const flusher = makeFlusher({
    send: (events) =>
      recorder.flush({clientId, events: [...events]}).then(
        () => undefined,
        (cause: unknown) => {
          throw recorderErrors.FLUSH_FAILED(causeFrom(cause))
        },
      ),
    log: ctx.log,
  })
  onCleanup(flusher.dispose)
  const boot = runBoot({
    connected: () => ctx.servers.get('engine')?.connected === true,
    readLive: (signal) =>
      recorder.state(undefined, {signal}).then(
        (current) => current.live,
        (cause: unknown) => {
          throw recorderErrors.STATE_READ_FAILED(causeFrom(cause))
        },
      ),
    onControl,
    selector: () => {
      const current = page()
      return current.status === 'active' ? current.value.capture.exclude : undefined
    },
    prepare: async (exclude, signal) => {
      const library = await loadCaptureLibrary()
      const config = await readConfig(signal)
      return {library, config, exclude}
    },
    open: (prepared, onFailed, signal) =>
      openCaptureSession({
        config: prepared.config,
        record: (config) => recordPage(prepared.library, config, prepared.exclude, flusher.push),
        takeSnapshot: () => prepared.library.record.takeFullSnapshot(true),
        reloadConfig: readConfig,
        flusher,
        onControl,
        onFailed,
        log: ctx.log,
        signal,
      }),
    log: ctx.log,
  })
  return {boot, flushNow: flusher.flushNow}
}

const APPENDED_EVENT = 'rpc.recorder.appended'

const AppendedHere = z.object({clientId: z.string()})

const FOLLOW_RETRY_BASE_MS = 1000
const FOLLOW_RETRY_MAX_MS = 30_000

export function followClient(ctx: Context, clientId: string): ReplayFollow {
  const recorder = ctx.client.rpc(Recorder)
  const isCue = (event: {type: string; data?: unknown}): boolean =>
    event.type === 'server.connected' || AppendedHere.safeParse(event.data).data?.clientId === clientId
  return async (start, onFresh, signal) => {
    let cursor = start
    for (let failures = 0; !signal.aborted; failures += 1) {
      try {
        for await (const event of ctx.client.event.subscribe({types: [APPENDED_EVENT], signal})) {
          if (!isCue(event)) continue
          const fresh = await recorder.since({clientId, cursor}, {signal})
          cursor = fresh.cursor
          failures = 0
          onFresh(fresh)
        }
        return
      } catch (cause) {
        if (signal.aborted) return
        ctx.log.warn({
          message: 'recorder: the replay stopped following new events',
          action: 'recorder',
          error: recorderErrors.FOLLOW_FAILED(causeFrom(cause)),
        })
        await delay(Math.min(FOLLOW_RETRY_BASE_MS * 2 ** failures, FOLLOW_RETRY_MAX_MS), {signal}).catch(noop)
      }
    }
  }
}
