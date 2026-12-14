import {useQuery, type QueryClient, type QueryUtils} from '@conciv/client'
import {createMemo} from 'solid-js'

export type WarmSession = {
  sessionId: () => string | undefined
  error: () => Error | null
  retry: () => void
}

function newestListQuery(utils: QueryUtils) {
  return {...utils.sessions.list.queryOptions({input: {limit: 1}}), networkMode: 'always' as const, retry: false}
}

function newestResolveQuery(utils: QueryUtils, id: string | undefined) {
  return {...utils.sessions.resolve.queryOptions({input: {id}}), networkMode: 'always' as const, retry: false}
}

export function createWarmSession(utils: QueryUtils, connected: () => boolean): WarmSession {
  const newest = useQuery(() => ({...newestListQuery(utils), enabled: connected()}))
  const warmInput = createMemo<{id: string | undefined} | undefined>((settled) =>
    newest.isSuccess ? (settled ?? {id: newest.data.sessions[0]?.id}) : undefined,
  )
  const resolved = useQuery(() => ({
    ...newestResolveQuery(utils, warmInput()?.id),
    enabled: connected() && warmInput() !== undefined,
  }))
  return {
    sessionId: () => (connected() && resolved.isSuccess ? resolved.data.sessionId : undefined),
    error: () => newest.error ?? resolved.error,
    retry: () => void (newest.isError ? newest.refetch() : resolved.refetch()),
  }
}

export async function newestSessionId(queryClient: QueryClient, utils: QueryUtils): Promise<string> {
  const newest = await queryClient.fetchQuery({...newestListQuery(utils), staleTime: 0})
  const resolved = await queryClient.ensureQueryData(newestResolveQuery(utils, newest.sessions[0]?.id))
  return resolved.sessionId
}
