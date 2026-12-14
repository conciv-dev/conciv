import {createMemo, type Accessor} from 'solid-js'
import {useQuery} from '@conciv/client'
import type {ChatModels} from '@conciv/types/chat-types'
import {useEngine} from '../app/engine-provider.js'

type HarnessMeta = ChatModels['harness']

export function useSessionModels(sessionId: Accessor<string>) {
  const {utils} = useEngine().rpc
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
  const {utils} = useEngine().rpc
  const harnesses = useQuery(() => utils.meta.harnesses.liveOptions())
  const list = () => (harnesses.isSuccess ? harnesses.data.harnesses : [])
  return {
    list,
    switchable: () => list().length > 1,
    resolveName: (harnessId) => list().find((harness) => harness.id === harnessId)?.name ?? harnessId,
  }
}
