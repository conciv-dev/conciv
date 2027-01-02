import {createStore} from 'solid-js/store'
import {exportRecording} from './panel.js'
import {RecorderErrorNotice} from './notices.js'
import {mountPlayer, type PlayerKit} from './player.js'
import {useMutation, useQuery} from '@conciv/client/solid'
import {PlayerKitSwitch, usePlayerKit} from './player-kit.js'
import {saveFileToDisk, videoPieceReader} from './download.js'
import {Recorder, REPLAY_MIN_EVENTS, type RrwebEvent} from './rpc.js'
import {createMemo, type JSX, Match, Show, Suspense, Switch} from 'solid-js'
import {type NoteCardProps, useMutation, usePlugin, useQuery} from '@conciv/frontend-plugin-api'

function ExportVideoButton(props: {recordingId: string; disabled?: boolean}): JSX.Element {
  const ctx = usePlugin()
  const exportPiece = useMutation(() => ctx.client.rpc(Recorder)['recordings.exportVideo'].mutationOptions())
  const [state, setState] = createStore({exporting: false})

  const exportVideo = (): void => {
    setState('exporting', true)
    void exportRecording({
      save: () => Promise.resolve({recordingId: props.recordingId}),
      readPiece: videoPieceReader(exportPiece.mutateAsync),
      saveFile: saveFileToDisk,
    })
      .catch((error: unknown) => {
        ctx.log.error({message: 'the recording could not be exported', action: 'recorder', error})
        ctx.toast.show({title: 'Could not export the recording. Try again.', variant: 'error'})
      })
      .finally(() => setState('exporting', false))
  }

  return (
    <ctx.ui.Button
      variant="neutral"
      size="small"
      disabled={state.exporting || props.disabled}
      busy={state.exporting}
      onClick={exportVideo}
    >
      {state.exporting ? 'Exporting…' : 'Export video'}
    </ctx.ui.Button>
  )
}

type RecordingNote = {readonly recordingId: string; readonly summary?: string}

export function RecordingCard(props: NoteCardProps): JSX.Element {
  const ctx = usePlugin()
  const play = (recordingId: string): void =>
    void ctx.dialogs.open(() => <RecordingReplay recording={{recordingId, summary: props.note.subtitle}} />)

  return (
    <div class="flex gap-2 min-w-0 items-center">
      <ctx.ui.Icon name="clapperboard" class="color-faint shrink-0" />
      <span class="flex flex-1 flex-col min-w-0">
        <span class="text-sm color-base font-sans truncate">{props.note.label}</span>
        <Show when={props.note.subtitle}>
          {(subtitle) => <span class="text-xs color-faint font-sans truncate">{subtitle()}</span>}
        </Show>
      </span>
      <Show when={props.note.href}>
        {(recordingId) => (
          <ctx.ui.Button variant="neutral" size="small" onClick={() => play(recordingId())}>
            Play
          </ctx.ui.Button>
        )}
      </Show>
    </div>
  )
}

function RecordingReplay(props: {recording: RecordingNote}): JSX.Element {
  const ctx = usePlugin()
  const saved = useQuery(() => ({
    ...ctx.client.rpc(Recorder)['recordings.get'].queryOptions({input: {recordingId: props.recording.recordingId}}),
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
  }))
  const recording = createMemo(() => (saved.isSuccess ? saved.data : undefined))
  const events = createMemo((): RrwebEvent[] | undefined => {
    const read = recording()
    return read?.kind === 'found' ? read.events : undefined
  })
  const playerKit = usePlayerKit()
  const replayRef = (kit: PlayerKit, playable: RrwebEvent[]) => (container: HTMLDivElement) => {
    mountPlayer(kit, container, playable)
  }

  return (
    <ctx.ui.Dialog
      title="Screen recording replay"
      description={props.recording.summary}
      size="x-large"
      footer={<ExportVideoButton recordingId={props.recording.recordingId} disabled={saved.isFetching || !events()} />}
    >
      <div class="flex flex-col gap-2 min-h-sm w-full">
        <Suspense fallback={<ctx.ui.Loading title="Loading recording…" />}>
          <Switch
            fallback={
              <PlayerKitSwitch kit={playerKit}>
                {(kit) => (
                  <Show keyed when={events()}>
                    {(playable) => (
                      <div ref={replayRef(kit, playable)} class="flex h-70vh w-full items-start justify-center" />
                    )}
                  </Show>
                )}
              </PlayerKitSwitch>
            }
          >
            <Match when={saved.isError}>
              <RecorderErrorNotice retry={() => void saved.refetch()} />
            </Match>
            <Match when={saved.data?.kind === 'missing'}>
              <ctx.ui.Empty
                icon={<ctx.ui.Icon name="clapperboard" />}
                title="Recording not found: it is no longer saved in this project."
              />
            </Match>
            <Match when={!events()}>
              <ctx.ui.Empty icon={<ctx.ui.Icon name="clapperboard" />} title="Recording expired." />
            </Match>
            <Match when={(events()?.length ?? 0) < REPLAY_MIN_EVENTS}>
              <ctx.ui.Empty icon={<ctx.ui.Icon name="clapperboard" />} title="Nothing to replay in this recording" />
            </Match>
          </Switch>
        </Suspense>
      </div>
    </ctx.ui.Dialog>
  )
}
