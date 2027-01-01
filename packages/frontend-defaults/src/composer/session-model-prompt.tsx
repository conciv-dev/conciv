import {type JSX, Suspense} from 'solid-js'
import {usePane} from '../app/pane-context.js'
import {useRpc} from '../app/engine-provider.js'
import type {SessionMeta} from '@conciv/protocol'
import {useSessionModels} from '../data/harness-meta.js'
import {useMutation, useQuery} from '@conciv/client/solid'
import type {HarnessMenuEntry} from '@conciv/types/chat-types'
import type {PaneDraftStorage} from '../pane/draft-storage.js'
import {useLayers} from '@internal/frontend-app-api/lib/layers'
import {useAnnounce, useNotices} from '../shell/notice-context.js'
import {HarnessModelSelector, type ModelMenu, type ModelSwitchTarget} from '@conciv/ui-kit-chat'
import {rpcErrorCode, SESSION_NOT_FOUND_MESSAGE, sessionGone} from '../shell/rpc-error-message.js'

type SessionModelPromptProps = {
  sessionId: string
  session: SessionMeta | undefined
  draft: Pick<PaneDraftStorage, 'modelChoice' | 'setModelChoice'>
  menu: ModelMenu
  running: boolean
}

type SwitchNames = {harness: string; label: string}

function readSwitchNames(
  harnesses: readonly HarnessMenuEntry[],
  input: {harnessId: string; model?: string},
): SwitchNames {
  const harness = harnesses.find((entry) => entry.id === input.harnessId)
  const model = harness?.models.find((entry) => entry.id === input.model)
  const harnessName = harness?.name ?? input.harnessId
  return {harness: harnessName, label: model ? `${model.name} (${harnessName})` : (input.model ?? harnessName)}
}

function switchFailure(error: unknown, target: SwitchNames): string {
  const code = rpcErrorCode(error)
  if (code === 'SESSION_RUNNING') return `Wait for the reply to finish, then switch to ${target.harness}.`
  if (code === 'UNKNOWN_HARNESS') return `${target.harness} is no longer available.`
  if (code === 'UNKNOWN_MODEL') return `${target.label} is no longer available.`
  if (sessionGone(error)) return SESSION_NOT_FOUND_MESSAGE
  return `Couldn’t switch to ${target.label}.`
}

function readStatus(read: {isPending: boolean; isError: boolean; data: unknown}): 'loading' | 'failed' | 'ready' {
  if (read.isPending) return 'loading'
  return read.isError && read.data === undefined ? 'failed' : 'ready'
}

function useSessionChoices(
  sessionId: () => string,
  harnesses: () => readonly HarnessMenuEntry[],
  clearModelChoice: () => void,
) {
  const {utils} = useRpc()
  const notices = useNotices()
  const pane = usePane()
  const switchHarness = useMutation(() =>
    utils.sessions.switchHarness.mutationOptions({
      onSuccess: () => {
        clearModelChoice()
        return pane
          .chat()
          .refresh()
          .catch(() =>
            notices.notify('Couldn’t refresh the conversation. Refresh it to see which harness wrote each reply.', {
              tone: 'warn',
            }),
          )
      },
      onError: (error: unknown, input) => {
        notices.notify(switchFailure(error, readSwitchNames(harnesses(), input)), {tone: 'warn'})
      },
    }),
  )
  const switchTo = (target: ModelSwitchTarget) =>
    switchHarness.mutateAsync({sessionId: sessionId(), harnessId: target.harness.id, model: target.model.id})
  return {switchHarness, switchTo}
}

function SessionModelSelector(props: SessionModelPromptProps): JSX.Element {
  const {utils} = useRpc()
  const announce = useAnnounce()
  const layers = useLayers()
  const pane = usePane()
  const own = useSessionModels(() => props.sessionId)
  const catalog = useQuery(() => utils.meta.harnesses.liveOptions())
  const {switchHarness, switchTo} = useSessionChoices(
    () => props.sessionId,
    () => catalog.data?.harnesses ?? [],
    () => props.draft.setModelChoice({model: undefined, effort: undefined}),
  )
  const chosenEffort = () => {
    const picked = props.draft.modelChoice().effort
    return picked === undefined ? (props.session?.effort ?? null) : picked
  }
  return (
    <HarnessModelSelector
      appearance="prompt"
      menu={props.menu}
      status={readStatus(own)}
      models={own.isPending ? undefined : own.data}
      others={{
        harnesses: catalog.isSuccess ? catalog.data.harnesses : [],
        failed: catalog.isError,
        retry: () => void catalog.refetch(),
      }}
      value={props.draft.modelChoice().model ?? props.session?.model ?? null}
      effort={chosenEffort()}
      switchBlocked={props.running || switchHarness.isPending}
      history={pane.chat().messages()}
      announce={announce}
      registerLayer={layers.register}
      onRetry={() => void own.refetch()}
      onModelChange={(model) => props.draft.setModelChoice({model, effort: undefined})}
      onEffortChange={(effort) => Promise.resolve(props.draft.setModelChoice({effort}))}
      onSwitchHarness={switchTo}
    />
  )
}

export function SessionModelPrompt(props: SessionModelPromptProps): JSX.Element {
  return (
    <Suspense>
      <SessionModelSelector {...props} />
    </Suspense>
  )
}
