import {Suspense, type JSX} from 'solid-js'
import {useMutation, useQuery} from '@conciv/client'
import {HarnessModelSelector, type ModelMenu, type ModelSwitchTarget} from '@conciv/ui-kit-chat'
import {useAnnounce, useLayers} from '../app/context.js'
import {usePane} from '../app/pane-context.js'
import {useRefetchSessionHarness, useSessionModels} from '../data/harness-meta.js'
import {useNotices} from '../shell/notice-context.js'
import {rpcErrorCode, SESSION_NOT_FOUND_MESSAGE} from '../shell/rpc-error-message.js'
import type {HarnessMenuEntry} from '@conciv/types/chat-types'
import {useEngine} from '../app/engine-provider.js'
import {useSessions} from '../app/sessions-provider.js'

type SessionModelPromptProps = {
  sessionId: string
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
  if (code === 'NOT_FOUND') return SESSION_NOT_FOUND_MESSAGE
  return `Couldn’t switch to ${target.label}.`
}

function readStatus(read: {isPending: boolean; isError: boolean; data: unknown}): 'loading' | 'failed' | 'ready' {
  if (read.isPending) return 'loading'
  return read.isError && read.data === undefined ? 'failed' : 'ready'
}

function pendingOr<Variables, Value>(
  mutation: {isPending: boolean; variables: Variables | undefined},
  pick: (variables: Variables) => Value,
): Value | undefined {
  return mutation.isPending && mutation.variables !== undefined ? pick(mutation.variables) : undefined
}

function useSessionChoices(sessionId: () => string, harnesses: () => readonly HarnessMenuEntry[]) {
  const {utils} = useEngine()
  const sessions = useSessions()
  const notices = useNotices()
  const pane = usePane()
  const refetchSessionHarness = useRefetchSessionHarness()
  const setModel = useMutation(() =>
    utils.sessions.model.mutationOptions({
      onSettled: (_result, _error, input) => sessions.invalidateSession(input.sessionId),
    }),
  )
  const setEffort = useMutation(() =>
    utils.sessions.effort.mutationOptions({
      onSettled: (_result, _error, input) => sessions.invalidateSession(input.sessionId),
    }),
  )
  const switchHarness = useMutation(() =>
    utils.sessions.switchHarness.mutationOptions({
      onSuccess: async () => {
        const [, refreshed] = await Promise.allSettled([refetchSessionHarness(sessionId()), pane.chat().refresh()])
        if (refreshed.status === 'rejected')
          notices.notify('Couldn’t refresh the conversation. Refresh it to see which harness wrote each reply.', {
            tone: 'warn',
          })
      },
      onError: (error: unknown, input) => {
        notices.notify(switchFailure(error, readSwitchNames(harnesses(), input)), {tone: 'warn'})
      },
    }),
  )
  const switchTo = (target: ModelSwitchTarget) =>
    switchHarness.mutateAsync({sessionId: sessionId(), harnessId: target.harness.id, model: target.model.id})
  return {setModel, setEffort, switchHarness, switchTo}
}

function SessionModelSelector(props: SessionModelPromptProps): JSX.Element {
  const {utils} = useEngine()
  const announce = useAnnounce()
  const layers = useLayers()
  const pane = usePane()
  const own = useSessionModels(() => props.sessionId)
  const catalog = useQuery(() => utils.meta.harnesses.liveOptions())
  const session = useQuery(() => utils.sessions.get.queryOptions({input: {sessionId: props.sessionId}}))
  const {setModel, setEffort, switchHarness, switchTo} = useSessionChoices(
    () => props.sessionId,
    () => catalog.data?.harnesses ?? [],
  )
  const row = () => (session.isPending ? undefined : session.data)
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
      value={pendingOr(setModel, (variables) => variables.model) ?? row()?.model ?? null}
      effort={setEffort.isPending ? pendingOr(setEffort, (variables) => variables.effort) : (row()?.effort ?? null)}
      switchBlocked={props.running || switchHarness.isPending}
      history={pane.chat().messages()}
      announce={announce}
      registerLayer={layers.register}
      onRetry={() => void own.refetch()}
      onModelChange={(model) => setModel.mutateAsync({sessionId: props.sessionId, model})}
      onEffortChange={(effort) => setEffort.mutateAsync({sessionId: props.sessionId, effort})}
      onSwitchHarness={switchTo}
    />
  )
}

export function SessionModelPrompt(props: SessionModelPromptProps): JSX.Element {
  return (
    <Suspense>
      <SessionModelSelector sessionId={props.sessionId} menu={props.menu} running={props.running} />
    </Suspense>
  )
}
