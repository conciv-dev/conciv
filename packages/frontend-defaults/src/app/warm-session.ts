import {useQuery, type QueryClient} from '@conciv/client'
import {createMemo} from 'solid-js'
import type {AppData} from '../data/app-data.js'

export type WarmSession = {
  sessionId: () => string | undefined
}

export function createWarmSession(data: AppData, connected: () => boolean, queryClient: QueryClient): WarmSession {
  const client = (): QueryClient => queryClient
  const newest = useQuery(
    () => ({...data.utils.sessions.list.queryOptions({input: {limit: 1}}), enabled: connected()}),
    client,
  )
  const warmId = createMemo<string | undefined>((settled) =>
    newest.isSuccess ? (settled ?? newest.data.sessions[0]?.id) : undefined,
  )
  const resolved = useQuery(
    () => ({
      ...data.utils.sessions.resolve.queryOptions({input: {id: warmId()}}),
      enabled: connected() && Boolean(warmId()),
    }),
    client,
  )
  return {sessionId: () => (resolved.isSuccess ? resolved.data.sessionId : undefined)}
}

export async function newestSessionId(queryClient: QueryClient, data: AppData): Promise<string> {
  const newest = await queryClient.fetchQuery({
    ...data.utils.sessions.list.queryOptions({input: {limit: 1}}),
    staleTime: 0,
    networkMode: 'always',
    retry: false,
  })
  const resolved = await queryClient.ensureQueryData({
    ...data.utils.sessions.resolve.queryOptions({input: {id: newest.sessions[0]?.id}}),
    networkMode: 'always',
    retry: false,
  })
  return resolved.sessionId
}
