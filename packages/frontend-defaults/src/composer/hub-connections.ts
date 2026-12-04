import {useMutation, useMutationState, useQuery} from '@conciv/client'
import {z} from 'zod'
import type {HubAgents} from '@conciv/types/chat-types'
import {useAppData} from '../app/context.js'
import {useNotices} from '../shell/notice-context.js'

type HubInstall = HubAgents['installs'][number]
type HubConnection = HubAgents['connections'][number]

const HubInputSchema = z.object({harness: z.string()})

type PendingAgent = {harnessId: string; name: string}

export function useHubConnections() {
  const appData = useAppData()
  const notices = useNotices()
  const agents = useQuery(() => appData.utils.meta.hubAgents.liveOptions())
  const installs = (): HubInstall[] => (agents.isSuccess ? agents.data.installs : [])
  const connections = (): HubConnection[] => (agents.isSuccess ? agents.data.connections : [])
  const connectKey = appData.utils.meta.connectHub.mutationKey()
  const disconnectKey = appData.utils.meta.disconnectHub.mutationKey()
  const pendingConnects = useMutationState(() => ({
    filters: {mutationKey: connectKey, status: 'pending'},
    select: (mutation) => mutation.state.variables,
  }))
  const pendingDisconnects = useMutationState(() => ({
    filters: {mutationKey: disconnectKey, status: 'pending'},
    select: (mutation) => mutation.state.variables,
  }))
  const readAgentName = (harness: string): string =>
    [...installs(), ...connections()].find((agent) => agent.harnessId === harness)?.name ?? harness
  const connect = useMutation(() =>
    appData.utils.meta.connectHub.mutationOptions({
      onSuccess: (outcome, input) => {
        if (!outcome.ok) {
          notices.notify(outcome.message, {tone: 'warn'})
          return
        }
        const name = readAgentName(input.harness)
        notices.notify(`${name} connected. Ask any ${name} session for your conciv tab.`)
      },
      onError: (_error: unknown, input) =>
        notices.notify(`Couldn’t connect ${readAgentName(input.harness)}. Try again.`, {tone: 'warn'}),
    }),
  )
  const disconnect = useMutation(() =>
    appData.utils.meta.disconnectHub.mutationOptions({
      onSuccess: (outcome, input) => {
        if (!outcome.ok) {
          notices.notify(outcome.message, {tone: 'warn'})
          return
        }
        const disconnected = `${readAgentName(input.harness)} disconnected.`
        notices.notify(outcome.note === undefined ? disconnected : `${disconnected} ${outcome.note}`)
      },
      onError: (_error: unknown, input) =>
        notices.notify(`Couldn’t disconnect ${readAgentName(input.harness)}. Try again.`, {tone: 'warn'}),
    }),
  )
  const pendingAgents = (variables: unknown[]): PendingAgent[] =>
    variables.flatMap((value) => {
      const parsed = HubInputSchema.safeParse(value)
      return parsed.success ? [{harnessId: parsed.data.harness, name: readAgentName(parsed.data.harness)}] : []
    })
  const connecting = (): PendingAgent[] => pendingAgents(pendingConnects())
  const disconnecting = (): PendingAgent[] => pendingAgents(pendingDisconnects())
  return {
    installs,
    connections,
    connecting,
    disconnecting,
    busy: (harnessId: string): boolean =>
      [...connecting(), ...disconnecting()].some((agent) => agent.harnessId === harnessId),
    connect: (install: HubInstall) => connect.mutate({harness: install.harnessId}),
    disconnect: (connection: HubConnection, onSettled: () => void) =>
      disconnect.mutate({harness: connection.harnessId}, {onSettled}),
  }
}
