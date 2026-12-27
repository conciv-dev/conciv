import {createSignal, onCleanup, type Accessor} from 'solid-js'
import {createTimer} from '@solid-primitives/timer'
import {EvlogError} from 'evlog'
import {z} from 'zod'
import type {BaseContext, Context} from '@conciv/frontend-plugin-api'
import {makeMachineDriver} from './browser-driver.js'
import {RecorderPanelMachine} from './panel-machine.js'
import {Recorder} from './rpc.js'
import {causeFrom, recorderErrors} from './errors/errors.js'

const SaveRefusal = z.object({reason: z.enum(['empty', 'too-large', 'io-error'])})

const VIEWER_RENEW_MS = 7000

const SAVE_REFUSALS: Record<RecorderPanelMachine.SaveFailure, string> = {
  empty: 'Nothing to save yet: interact with the page first.',
  'too-large': 'The recording is too large to save. Start a new recording.',
  'io-error': 'Could not write the recording to the project folder. Try again.',
}

export type Panel = {
  readonly state: Accessor<RecorderPanelMachine.PanelState>
  readonly live: Accessor<boolean>
  readonly requestExport: () => void
  readonly requestSend: () => void
  readonly requestReset: () => void
  readonly requestGoLive: () => void
  readonly announceLive: (live: boolean) => void
  readonly setGoLive: (goLive: () => void) => void
}

function isSaveRefusal(error: unknown): error is EvlogError {
  return EvlogError.isEvlogError(error) && error.code === recorderErrors.SAVE_REFUSED.code
}

export function openPanel(options: {
  readonly presence: (live: boolean) => Promise<void>
  readonly exportRecording: () => Promise<void>
  readonly sendToAgent: () => Promise<void>
  readonly reset: () => Promise<void>
  readonly report: (title: string) => void
  readonly log: BaseContext['log']
}): Panel {
  const [live, setLive] = createSignal(true)
  const player: {goLive: (() => void) | undefined} = {goLive: undefined}
  let running: AbortController | undefined

  const settle = (work: () => Promise<void>, attempt: number): void => {
    running?.abort()
    const controller = new AbortController()
    running = controller
    void work().then(
      () => {
        if (!controller.signal.aborted) driver.dispatch({type: 'settled', attempt})
      },
      (error: unknown) => {
        if (controller.signal.aborted) return
        if (isSaveRefusal(error)) {
          driver.dispatch({type: 'failed', attempt, refused: SaveRefusal.safeParse(error.internal).data?.reason})
          return
        }
        options.log.error({message: 'a recorder panel action failed', action: 'recorder', error})
        driver.dispatch({type: 'failed', attempt})
      },
    )
  }

  const work = {export: options.exportRecording, send: options.sendToAgent, reset: options.reset}

  const driver = makeMachineDriver({
    initial: RecorderPanelMachine.initialPanel,
    transition: RecorderPanelMachine.transitionPanel,
    run: (command: RecorderPanelMachine.PanelEffect) => {
      if (command.type === 'export' || command.type === 'send' || command.type === 'reset')
        return settle(work[command.type], command.attempt)
      if (command.type === 'report-save-refused') return options.report(SAVE_REFUSALS[command.reason])
      if (command.type === 'report-export-failed') return options.report('Could not export the recording. Try again.')
      if (command.type === 'report-send-failed') return options.report('Could not save the recording. Try again.')
      options.report('Could not start a new recording. Is the page still connected?')
    },
  })

  const renew = (attending: boolean): void => {
    void options.presence(attending).catch((error: unknown) => {
      options.log.warn({message: 'the viewer lease could not be renewed', action: 'recorder', error})
    })
  }

  onCleanup(() => {
    driver.dispatch({type: 'disposed'})
    running?.abort()
    renew(false)
  })

  renew(true)
  createTimer(() => renew(true), VIEWER_RENEW_MS, setInterval)

  return {
    state: driver.state,
    live,
    requestExport: () => driver.dispatch({type: 'export.requested'}),
    requestSend: () => driver.dispatch({type: 'send.requested'}),
    requestReset: () => driver.dispatch({type: 'reset.requested'}),
    requestGoLive: () => player.goLive?.(),
    announceLive: (next) => void setLive(next),
    setGoLive: (goLive) => {
      player.goLive = goLive
      onCleanup(() => {
        if (player.goLive === goLive) player.goLive = undefined
      })
    },
  }
}

export type VideoPiece = {readonly data: string; readonly eof: boolean; readonly name: string; readonly mime: string}

type SavedRecording = {readonly recordingId: string; readonly summary: string}

type SaveOutput =
  | {readonly saved: true; readonly recordingId: string; readonly summary: string}
  | {
      readonly saved: false
      readonly error: RecorderPanelMachine.SaveFailure
    }

async function saveRecording(options: {
  readonly flush: () => Promise<void>
  readonly save: () => Promise<SaveOutput>
}): Promise<SavedRecording> {
  await options.flush()
  const stored = await options.save()
  if (!stored.saved) throw recorderErrors.SAVE_REFUSED({internal: {reason: stored.error}})
  return stored
}

function base64Bytes(data: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(data), (character) => character.charCodeAt(0))
}

export async function exportRecording(options: {
  readonly save: () => Promise<{readonly recordingId: string}>
  readonly readPiece: (id: string, offset: number) => Promise<VideoPiece>
  readonly saveFile: (file: File) => void
}): Promise<void> {
  const saved = await options.save()
  const parts: Uint8Array<ArrayBuffer>[] = []
  let offset = 0
  for (;;) {
    const piece = await options.readPiece(saved.recordingId, offset)
    const bytes = base64Bytes(piece.data)
    parts.push(bytes)
    if (piece.eof) return options.saveFile(new File(parts, piece.name, {type: piece.mime}))
    offset += bytes.length
  }
}

export function recorderPanelCalls(options: {
  readonly client: () => Context['client']
  readonly save: (input: {tabId: string}) => Promise<SaveOutput>
  readonly reset: () => Promise<unknown>
  readonly tabId: string
  readonly viewerId: string
  readonly refresh: () => Promise<void>
  readonly flush: () => Promise<void>
  readonly readPiece: (id: string, offset: number) => Promise<VideoPiece>
  readonly saveFile: (file: File) => void
  readonly noteSaved: (saved: SavedRecording) => void
}) {
  const recorder = () => options.client().rpc(Recorder)
  const save = (failure: (cause: unknown) => EvlogError) => () =>
    saveRecording({
      flush: options.flush,
      save: () =>
        options.save({tabId: options.tabId}).catch((cause: unknown) => {
          throw failure(cause)
        }),
    })
  return {
    presence: (live: boolean): Promise<void> =>
      recorder()
        .presence({viewerId: options.viewerId, live})
        .then(
          () => undefined,
          (cause: unknown) => {
            throw recorderErrors.PRESENCE_FAILED(causeFrom(cause))
          },
        ),
    exportRecording: (): Promise<void> =>
      exportRecording({
        save: save((cause) => recorderErrors.EXPORT_FAILED(causeFrom(cause))),
        readPiece: options.readPiece,
        saveFile: options.saveFile,
      }),
    sendToAgent: async (): Promise<void> => {
      const saved = await save((cause) => recorderErrors.SEND_FAILED(causeFrom(cause)))()
      try {
        options.noteSaved(saved)
      } catch (cause) {
        throw recorderErrors.SEND_FAILED(causeFrom(cause))
      }
    },
    reset: async (): Promise<void> => {
      try {
        await options.reset()
        await options.refresh()
      } catch (cause) {
        throw recorderErrors.RESET_FAILED(causeFrom(cause))
      }
    },
  }
}
