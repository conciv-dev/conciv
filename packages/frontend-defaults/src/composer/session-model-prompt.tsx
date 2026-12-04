import {Suspense, type JSX} from 'solid-js'
import {useMutation, useQuery} from '@conciv/client'
import {HarnessModelSelector, type ModelMenu, type ModelSwitchTarget} from '@conciv/ui-kit-chat'
import {useAnnounce, useAppData, useLayers} from '../app/context.js'
import {usePane} from '../app/pane-context.js'
import {useRefetchSessionHarness, useSessionModels} from '../data/harness-meta.js'
import {useNotices} from '../shell/notice-context.js'
import {rpcErrorCode, SESSION_NOT_FOUND_MESSAGE} from '../shell/rpc-error-message.js'

type SessionModelPromptProps = {
  sessionId: string
  menu: ModelMenu
  running: boolean
}

function switchFailure(error: unknown, target: ModelSwitchTarget): string {
  const code = rpcErrorCode(error)
  if (code === 'SESSION_RUNNING') return `Wait for the reply to finish, then switch to ${target.harness.name}.`
  if (code === 'UNKNOWN_HARNESS') return `${target.harness.name} is no longer available.`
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

function useSessionChoices(sessionId: () => string) {
  const appData = useAppData()
  const notices = useNotices()
  const pane = usePane()
  const refetchSessionHarness = useRefetchSessionHarness()
  const setModel = useMutation(() =>
    appData.utils.sessions.model.mutationOptions({
      onSettled: (_result, _error, input) => appData.invalidateSession(input.sessionId),
    }),
  )
  const setEffort = useMutation(() =>
    appData.utils.sessions.effort.mutationOptions({
      onSettled: (_result, _error, input) => appData.invalidateSession(input.sessionId),
    }),
  )
  const targets = new Map<string, ModelSwitchTarget>()
  const targetKey = (input: {harnessId: string; model?: string}) => JSON.stringify([input.harnessId, input.model])
  const switchHarness = useMutation(() =>
    appData.utils.sessions.switchHarness.mutationOptions({
      onSuccess: async () => {
        const [, refreshed] = await Promise.allSettled([refetchSessionHarness(sessionId()), pane.chat().refresh()])
        if (refreshed.status === 'rejected')
          notices.notify('Couldn’t refresh the conversation. Refresh it to see which harness wrote each reply.', {
            tone: 'warn',
          })
      },
      onError: (error: unknown, input) => {
        const target = targets.get(targetKey(input))
        if (target) notices.notify(switchFailure(error, target), {tone: 'warn'})
      },
    }),
  )
  const switchTo = (target: ModelSwitchTarget) => {
    const input = {sessionId: sessionId(), harnessId: target.harness.id, model: target.model.id}
    targets.set(targetKey(input), target)
    return switchHarness.mutateAsync(input)
  }
  return {setModel, setEffort, switchHarness, switchTo}
}

function SessionModelSelector(props: SessionModelPromptProps): JSX.Element {
  const appData = useAppData()
  const announce = useAnnounce()
  const layers = useLayers()
  const pane = usePane()
  const own = useSessionModels(() => props.sessionId)
  const catalog = useQuery(() => appData.utils.meta.harnesses.queryOptions())
  const session = useQuery(() => appData.utils.sessions.get.queryOptions({input: {sessionId: props.sessionId}}))
  const {setModel, setEffort, switchHarness, switchTo} = useSessionChoices(() => props.sessionId)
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
