import {useQuery} from '@conciv/client/solid'
import {type Accessor, createMemo} from 'solid-js'
import {causeFrom, tryItErrors} from './errors/errors.js'
import {createEventSignal} from '@solid-primitives/event-listener'
import {type BaseContext, createKeyed} from '@conciv/frontend-plugin-api'

declare global {
  interface Permissions {
    query(descriptor: {name: 'local-network-access'}): Promise<PermissionStatus>
  }
}

export type LocalNetworkAccessState = 'unknown' | 'unsupported' | PermissionState

const PERMISSION_KEY = ['@conciv/plugin-try-it', 'local-network-access']

export function createLocalNetworkAccess(log: BaseContext['log']): Accessor<LocalNetworkAccessState> {
  const permission = useQuery(() => ({
    queryKey: PERMISSION_KEY,
    queryFn: () => navigator.permissions.query({name: 'local-network-access'}),
    networkMode: 'always',
    refetchOnWindowFocus: false,
    retry: false,
    gcTime: 0,
  }))

  createKeyed(
    () => permission.error,
    (cause) =>
      log.error({
        message: 'the local network access permission could not be read',
        action: 'try-it',
        error: tryItErrors.PERMISSION_UNSUPPORTED(causeFrom(cause)),
      }),
  )

  const followed = (): PermissionStatus[] => (permission.isSuccess && permission.data ? [permission.data] : [])
  const changed = createEventSignal(followed, 'change')

  return createMemo<LocalNetworkAccessState>(() => {
    changed()
    if (permission.isError) return 'unsupported'
    if (!permission.isSuccess) return 'unknown'

    return permission.data?.state ?? 'unknown'
  })
}
