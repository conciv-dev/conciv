import {z} from 'zod'
import {runBoot} from './boot.js'
import {makeFlusher} from './flusher.js'
import {useQueryClient} from '@conciv/frontend-plugin-api'
import {Page} from '@conciv/frontend-plugin-api/page'
import type {Context} from '@conciv/frontend-plugin-api'
import type {RecorderBootMachine} from './boot-machine.js'
import {causeFrom, recorderErrors} from './errors/errors.js'
import {type Accessor, createMemo, onCleanup} from 'solid-js'
import {Recorder, type RecorderConfig, type RecorderControl} from './rpc.js'
import {type CaptureSession, openCaptureSession} from './capture-session.js'
import {followRecording, type ReplaySource, sinceQuery} from './player-follow.js'
import {type CaptureLibrary, loadCaptureLibrary, startCapture, takeFreshSnapshot} from './capture.js'

type PageCapture = {
  readonly boot: Accessor<RecorderBootMachine.BootState>
  readonly flushNow: () => Promise<void>
}

type PreparedCapture = {
  readonly library: CaptureLibrary
  readonly config: RecorderConfig
  readonly exclude: string
}

async function prepareCapture(
  exclude: string,
  readConfig: (signal: AbortSignal) => Promise<RecorderConfig>,
  signal: AbortSignal,
): Promise<PreparedCapture> {
  const [library, config] = await Promise.allSettled([loadCaptureLibrary(), readConfig(signal)])
  if (library.status === 'rejected' || config.status === 'rejected') {
    const failed: {readonly name: string; readonly reason: unknown}[] = [
      ...(library.status === 'rejected' ? [{name: 'the capture library', reason: library.reason}] : []),
      ...(config.status === 'rejected' ? [{name: 'the recorder settings', reason: config.reason}] : []),
    ]
    throw new AggregateError(
      failed.map((one) => one.reason),
      `the page capture could not read ${failed.map((one) => one.name).join(' and ')}`,
    )
  }
  return {library: library.value, config: config.value, exclude}
}

export function bootCapture(ctx: Context): PageCapture {
  const recorder = ctx.client.rpc(Recorder)
  const tabId = ctx.browserTab.id
  const page = ctx.use(Page)
  const connected = createMemo(() => ctx.servers.get('engine')?.connected === true)
  const selector = createMemo(() => {
    const current = page()
    return current.status === 'active' ? current.value.capture.exclude : undefined
  })
  const readConfig = (signal: AbortSignal): Promise<RecorderConfig> =>
    recorder.config(undefined, {signal}).catch((cause: unknown) => {
      throw recorderErrors.CONFIG_READ_FAILED(causeFrom(cause))
    })

  const flusher = makeFlusher({
    send: (events) =>
      recorder.flush({tabId, events: [...events]}).then(
        () => undefined,
        (cause: unknown) => {
          throw recorderErrors.FLUSH_FAILED(causeFrom(cause))
        },
      ),
    log: ctx.log,
  })

  let session: CaptureSession | undefined

  const boot = runBoot({
    connected,
    readLive: (signal) =>
      recorder.state(undefined, {signal}).then(
        (current) => current.live,
        (cause: unknown) => {
          throw recorderErrors.STATE_READ_FAILED(causeFrom(cause))
        },
      ),
    selector,
    prepare: (exclude, signal) => prepareCapture(exclude, readConfig, signal),
    open: (prepared, onFailed) => {
      session = openCaptureSession({
        config: prepared.config,
        record: (config) => startCapture(prepared.library, config, prepared.exclude, (event) => flusher.push(event)),
        snapshot: takeFreshSnapshot(prepared.library),
        reloadConfig: readConfig,
        flusher,
        onFailed,
        log: ctx.log,
      })
      onCleanup(() => {
        session = undefined
      })
    },
    log: ctx.log,
  })

  const route = (command: RecorderControl): void => {
    if (command.type === 'live') return boot.setLive(command.live)
    if (command.type === 'flush') return flusher.requestFlush()
    if (session) return session.requestSnapshot()
    ctx.log.warn({
      message: 'the recorder was asked for a page snapshot while no capture was open, so none was taken',
      action: 'recorder',
    })
  }

  onCleanup(recorder.events.on('control', (event) => route(event.data)))

  return {boot: boot.state, flushNow: flusher.flushNow}
}

const APPENDED_EVENT = 'rpc.recorder.appended'

const AppendedHere = z.object({tabId: z.string()})

export function followPage(ctx: Context): (cursor: () => number, onFresh: (fresh: ReplaySource) => void) => void {
  const recorder = ctx.client.rpc(Recorder)
  const tabId = ctx.browserTab.id
  const queryClient = useQueryClient()
  const read = (cursor: number, signal: AbortSignal): Promise<ReplaySource> =>
    recorder.since({tabId, cursor}, {signal}).catch((cause: unknown) => {
      if (signal.aborted) throw cause
      throw recorderErrors.FOLLOW_FAILED(causeFrom(cause))
    })
  return (cursor, onFresh) => {
    const following = new AbortController()
    onCleanup(() => {
      following.abort()
      void queryClient.cancelQueries({queryKey: ctx.query.key('follow', {tabId})})
    })
    void followRecording({
      cursor,
      cues: ctx.client.event.subscribe({types: [APPENDED_EVENT], signal: following.signal}),
      isCue: (event) => event.type === 'server.connected' || AppendedHere.safeParse(event.data).data?.tabId === tabId,
      readSince: (from) => queryClient.fetchQuery(sinceQuery(ctx.query, {tabId, cursor: from, read})),
      onFresh,
      log: ctx.log,
    })
  }
}
