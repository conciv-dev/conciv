import {createMemo, onCleanup, type Accessor} from 'solid-js'
import {useQueryClient} from '@conciv/client'
import {z} from 'zod'
import type {Context} from '@conciv/frontend-plugin-api'
import {Page} from '@conciv/frontend-plugin-api/page'
import {Recorder, type RecorderConfig, type RecorderControl} from './rpc.js'
import type {RecorderBootMachine} from './boot-machine.js'
import {runBoot} from './boot.js'
import {loadCaptureLibrary, startCapture, takeFreshSnapshot, type CaptureLibrary} from './capture.js'
import {openCaptureSession} from './capture-session.js'
import {makeFlusher} from './flusher.js'
import {followQueryKey, followRecording, sinceQuery, type ReplaySource} from './player-follow.js'
import {causeFrom, recorderErrors} from './errors/errors.js'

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

export function bootCapture(ctx: Context, tabId: string): PageCapture {
  const recorder = ctx.client.rpc(Recorder)
  const page = ctx.use(Page)
  const connected = createMemo(() => ctx.servers.get('engine')?.connected === true)
  const selector = createMemo(() => {
    const current = page()
    return current.status === 'active' ? current.value.capture.exclude : undefined
  })
  const onControl = (handle: (control: RecorderControl) => void): (() => void) =>
    recorder.events.on('control', (event) => handle(event.data))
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

  const boot = runBoot({
    connected,
    readLive: (signal) =>
      recorder.state(undefined, {signal}).then(
        (current) => current.live,
        (cause: unknown) => {
          throw recorderErrors.STATE_READ_FAILED(causeFrom(cause))
        },
      ),
    onControl,
    selector,
    prepare: (exclude, signal) => prepareCapture(exclude, readConfig, signal),
    open: (prepared, onFailed) =>
      openCaptureSession({
        config: prepared.config,
        record: (config) => startCapture(prepared.library, config, prepared.exclude, (event) => flusher.push(event)),
        takeSnapshot: takeFreshSnapshot(prepared.library),
        reloadConfig: readConfig,
        flusher,
        onControl,
        onFailed,
        log: ctx.log,
      }),
    log: ctx.log,
  })

  return {boot, flushNow: flusher.flushNow}
}

const APPENDED_EVENT = 'rpc.recorder.appended'

const AppendedHere = z.object({tabId: z.string()})

export function followPage(
  ctx: Context,
  tabId: string,
): (cursor: () => number, onFresh: (fresh: ReplaySource) => void) => void {
  const recorder = ctx.client.rpc(Recorder)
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
      void queryClient.cancelQueries({queryKey: followQueryKey(tabId)})
    })
    void followRecording({
      cursor,
      cues: ctx.client.event.subscribe({types: [APPENDED_EVENT], signal: following.signal}),
      isCue: (event) => event.type === 'server.connected' || AppendedHere.safeParse(event.data).data?.tabId === tabId,
      readSince: (from) => queryClient.fetchQuery(sinceQuery({tabId, cursor: from, read})),
      onFresh,
      log: ctx.log,
    })
  }
}
