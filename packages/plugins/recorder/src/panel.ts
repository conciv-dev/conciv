import {from, onCleanup, type Accessor} from 'solid-js'
import {EvlogError, type Log} from 'evlog'
import {z} from 'zod'
import type {Context} from '@conciv/frontend-plugin-api'
import {delay, noop} from 'es-toolkit'
import {createDriver} from './driver.js'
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

type PanelWork = () => Promise<void>

export type Panel = {
  readonly state: Accessor<RecorderPanelMachine.PanelState>
  readonly requestExport: () => void
  readonly requestSend: () => void
  readonly requestReset: () => void
}

export function openPanel(options: {
  readonly presence: (live: boolean) => Promise<void>
  readonly exportRecording: PanelWork
  readonly sendToAgent: PanelWork
  readonly reset: PanelWork
  readonly report: (title: string) => void
  readonly log: Log
}): Panel {
  const lifetime = new AbortController()
  const presence = (live: boolean): Promise<void> =>
    options
      .presence(live)
      .catch((error: unknown) =>
        options.log.warn({message: 'recorder: the viewer lease could not be renewed', action: 'recorder', error}),
      )
  const work = {export: options.exportRecording, send: options.sendToAgent, reset: options.reset}

  const settle = async (kind: keyof typeof work, attempt: number): Promise<void> => {
    try {
      await work[kind]()
    } catch (error) {
      if (lifetime.signal.aborted) return
      if (EvlogError.isEvlogError(error) && error.code === recorderErrors.SAVE_REFUSED.code)
        return driver.dispatch({type: 'failed', attempt, refused: SaveRefusal.safeParse(error.internal).data?.reason})
      options.log.error({message: 'recorder: a panel action failed', action: 'recorder', error})
      return driver.dispatch({type: 'failed', attempt})
    }
    driver.dispatch({type: 'settled', attempt})
  }

  const driver = createDriver({
    initial: RecorderPanelMachine.initialPanel,
    transition: RecorderPanelMachine.transitionPanel,
    run: (command: RecorderPanelMachine.PanelEffect) => {
      if (command.type === 'export' || command.type === 'send' || command.type === 'reset')
        void settle(command.type, command.attempt)
      else if (command.type === 'report-save-refused') options.report(SAVE_REFUSALS[command.reason])
      else if (command.type === 'report-export-failed') options.report('Could not export the recording. Try again.')
      else if (command.type === 'report-send-failed') options.report('Could not save the recording. Try again.')
      else options.report('Could not start a new recording. Is the page still connected?')
    },
  })

  const renewPresence = async (): Promise<void> => {
    while (!lifetime.signal.aborted) {
      await presence(true)
      await delay(VIEWER_RENEW_MS, {signal: lifetime.signal}).catch(noop)
    }
  }
  onCleanup(() => {
    lifetime.abort()
    driver.dispatch({type: 'disposed'})
    void presence(false)
  })
  void renewPresence()

  return {
    state: from(driver, driver.current()),
    requestExport: () => driver.dispatch({type: 'export.requested'}),
    requestSend: () => driver.dispatch({type: 'send.requested'}),
    requestReset: () => driver.dispatch({type: 'reset.requested'}),
  }
}

type VideoPiece = {readonly data: string; readonly eof: boolean; readonly name: string; readonly mime: string}

type ExportVideo = (input: {id: string; offset: number}) => Promise<VideoPiece>

type SavedRecording = {readonly recordingId: string; readonly summary: string}

type SaveOutput =
  | {readonly saved: true; readonly recordingId: string; readonly summary: string}
  | {
      readonly saved: false
      readonly error: RecorderPanelMachine.SaveFailure
    }

function base64Bytes(data: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(data), (character) => character.charCodeAt(0))
}

function saveFileToDisk(file: File): void {
  const url = URL.createObjectURL(file)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = file.name
  anchor.click()
  URL.revokeObjectURL(url)
}

export async function exportRecording(
  save: () => Promise<{readonly recordingId: string}>,
  exportVideo: ExportVideo,
): Promise<void> {
  const readVideo = async (id: string, offset: number, parts: readonly Uint8Array<ArrayBuffer>[]): Promise<File> => {
    const piece = await exportVideo({id, offset}).catch((cause: unknown) => {
      throw recorderErrors.EXPORT_FAILED(causeFrom(cause))
    })
    const bytes = base64Bytes(piece.data)
    if (piece.eof) return new File([...parts, bytes], piece.name, {type: piece.mime})
    return readVideo(id, offset + bytes.length, [...parts, bytes])
  }
  const saved = await save()
  saveFileToDisk(await readVideo(saved.recordingId, 0, []))
}

export function recorderPanelCalls(options: {
  readonly client: () => Context['client']
  readonly save: (input: {clientId: string}) => Promise<SaveOutput>
  readonly reset: () => Promise<unknown>
  readonly clientId: string
  readonly viewerId: string
  readonly refresh: () => Promise<void>
  readonly flush: () => Promise<void>
  readonly exportVideo: ExportVideo
  readonly noteSaved: (saved: SavedRecording) => void
}) {
  const recorder = () => options.client().rpc(Recorder)
  const save = async (failure: (cause: unknown) => EvlogError): Promise<SavedRecording> => {
    await options.flush()
    const stored = await options.save({clientId: options.clientId}).catch((cause: unknown) => {
      throw failure(cause)
    })
    if (!stored.saved) throw recorderErrors.SAVE_REFUSED({internal: {reason: stored.error}})
    return stored
  }
  return {
    presence: async (live: boolean) => {
      try {
        await recorder().presence({viewerId: options.viewerId, live})
      } catch (cause) {
        throw recorderErrors.PRESENCE_FAILED(causeFrom(cause))
      }
    },
    exportRecording: () =>
      exportRecording(() => save((cause) => recorderErrors.EXPORT_FAILED(causeFrom(cause))), options.exportVideo),
    sendToAgent: async () => {
      const saved = await save((cause) => recorderErrors.SEND_FAILED(causeFrom(cause)))
      try {
        options.noteSaved(saved)
      } catch (cause) {
        throw recorderErrors.SEND_FAILED(causeFrom(cause))
      }
    },
    reset: async () => {
      try {
        await options.reset()
        await options.refresh()
      } catch (cause) {
        throw recorderErrors.RESET_FAILED(causeFrom(cause))
      }
    },
  }
}
