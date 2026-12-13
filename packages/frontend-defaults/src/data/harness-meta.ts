import {createMemo, type Accessor} from 'solid-js'
import {useQuery} from '@conciv/client'
import type {ChatModels} from '@conciv/types/chat-types'
import {useAppQueryClient} from '../app/context.js'
import {useEngine} from '../app/engine-provider.js'

type HarnessMeta = ChatModels['harness']

export function useSessionModels(sessionId: Accessor<string>) {
  const {utils} = useEngine()
  return useQuery(() => utils.meta.models.queryOptions({input: {sessionId: sessionId()}}))
}

export function useSessionHarness(sessionId: Accessor<string>): Accessor<HarnessMeta | undefined> {
  const models = useSessionModels(sessionId)
  return createMemo(() => (models.isSuccess ? models.data.harness : undefined))
}

type Harnesses = {
  list: Accessor<HarnessMeta[]>
  switchable: Accessor<boolean>
  resolveName: (harnessId: string) => string
}

export function useHarnesses(): Harnesses {
  const {utils} = useEngine()
  const harnesses = useQuery(() => utils.meta.harnesses.liveOptions())
  const list = () => (harnesses.isSuccess ? harnesses.data.harnesses : [])
  return {
    list,
    switchable: () => list().length > 1,
    resolveName: (harnessId) => list().find((harness) => harness.id === harnessId)?.name ?? harnessId,
  }
}

export function useRefetchSessionHarness(): (sessionId: string) => Promise<void> {
  const {utils} = useEngine()
  const queryClient = useAppQueryClient()
  return async (sessionId) => {
    const input = {input: {sessionId}}
    const keys = [
      utils.meta.models.key(input),
      utils.meta.commands.key(input),
      utils.meta.tools.key(input),
      utils.sessions.list.key(),
      utils.sessions.search.key(),
      utils.sessions.get.key(input),
    ]
    await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({queryKey, refetchType: 'all'})))
  }
}
