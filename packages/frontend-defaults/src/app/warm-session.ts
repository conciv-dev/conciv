import {useQuery, type QueryClient} from '@conciv/client'
import {createMemo} from 'solid-js'
import type {AppData} from '../data/app-data.js'

export type WarmSession = {
  sessionId: () => string | undefined
}

function newestListQuery(data: AppData) {
  return {...data.utils.sessions.list.queryOptions({input: {limit: 1}}), networkMode: 'always' as const, retry: false}
}

function newestResolveQuery(data: AppData, id: string | undefined) {
  return {...data.utils.sessions.resolve.queryOptions({input: {id}}), networkMode: 'always' as const, retry: false}
}

export function createWarmSession(data: AppData, connected: () => boolean, queryClient: QueryClient): WarmSession {
  const client = (): QueryClient => queryClient
  const newest = useQuery(() => ({...newestListQuery(data), enabled: connected()}), client)
  const warmInput = createMemo<{id: string | undefined} | undefined>((settled) =>
    newest.isSuccess ? (settled ?? {id: newest.data.sessions[0]?.id}) : undefined,
  )
  const resolved = useQuery(
    () => ({...newestResolveQuery(data, warmInput()?.id), enabled: connected() && warmInput() !== undefined}),
    client,
  )
  return {sessionId: () => (connected() && resolved.isSuccess ? resolved.data.sessionId : undefined)}
}

export async function newestSessionId(queryClient: QueryClient, data: AppData): Promise<string> {
  const newest = await queryClient.fetchQuery({...newestListQuery(data), staleTime: 0})
  const resolved = await queryClient.ensureQueryData(newestResolveQuery(data, newest.sessions[0]?.id))
  return resolved.sessionId
}
