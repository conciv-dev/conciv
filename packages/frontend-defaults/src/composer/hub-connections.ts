import {union} from 'es-toolkit'
import {createStore} from 'solid-js/store'
import {useRpc} from '../app/engine-provider.js'
import {useNotices} from '../shell/notice-context.js'
import type {HubAgents} from '@conciv/types/chat-types'
import {useMutation, useQuery} from '@conciv/client/solid'
import {createSimpleContext} from '@conciv/frontend-plugin-api'

type HubInstall = HubAgents['installs'][number]
type HubConnection = HubAgents['connections'][number]

type HubMove = 'connecting' | 'disconnecting'

type PendingAgent = {harnessId: string; name: string}

export const {use: useHubConnections, provider: HubConnectionsProvider} = createSimpleContext({
  name: 'HubConnections',
  gate: false,
  init: () => {
    const {utils} = useRpc()
    const notices = useNotices()
    const agents = useQuery(() => utils.meta.hubAgents.liveOptions())
    const installs = (): HubInstall[] => (agents.isSuccess ? agents.data.installs : [])
    const connections = (): HubConnection[] => (agents.isSuccess ? agents.data.connections : [])
    const [moving, setMoving] = createStore<Record<HubMove, readonly string[]>>({
      connecting: [],
      disconnecting: [],
    })
    const startMove = (move: HubMove, harness: string): void => setMoving(move, (held) => union([...held], [harness]))
    const endMove = (move: HubMove, harness: string): void =>
      setMoving(move, (held) => held.filter((id) => id !== harness))
    const readAgentName = (harness: string): string =>
      [...installs(), ...connections()].find((agent) => agent.harnessId === harness)?.name ?? harness
    const movingAgents = (move: HubMove): PendingAgent[] =>
      moving[move].map((harnessId) => ({harnessId, name: readAgentName(harnessId)}))
    const connect = useMutation(() =>
      utils.meta.connectHub.mutationOptions({
        onMutate: (input) => startMove('connecting', input.harness),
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
        onSettled: (_outcome, _error, input) => endMove('connecting', input.harness),
      }),
    )
    const disconnect = useMutation(() =>
      utils.meta.disconnectHub.mutationOptions({
        onMutate: (input) => startMove('disconnecting', input.harness),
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
        onSettled: (_outcome, _error, input) => endMove('disconnecting', input.harness),
      }),
    )
    const connecting = (): PendingAgent[] => movingAgents('connecting')
    const disconnecting = (): PendingAgent[] => movingAgents('disconnecting')
    return {
      installs,
      connections,
      connecting,
      disconnecting,
      readAgentName,
      busy: (harnessId: string): boolean =>
        [...connecting(), ...disconnecting()].some((agent) => agent.harnessId === harnessId),
      connect: (install: HubInstall) => connect.mutate({harness: install.harnessId}),
      disconnect: (connection: HubConnection, onSettled: () => void) =>
        disconnect.mutate({harness: connection.harnessId}, {onSettled}),
    }
  },
})
