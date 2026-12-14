import {useLog} from '@conciv/frontend-plugin-api/host'
import {useMutation} from '@conciv/client'
import {useNotices} from '../shell/notice-context.js'
import {useEngine} from './engine-provider.js'

const START_FAILED = 'Could not start a new session. Check that the engine is running, then try again.'

export function useStartFailed(): (error: unknown) => void {
  const log = useLog()
  const notices = useNotices()
  return (error) => {
    log.error({message: 'could not start a new session', action: 'sessions', error})
    notices.notify(START_FAILED, {tone: 'danger'})
  }
}

export function useStartSession(): () => Promise<{sessionId: string}> {
  const {utils} = useEngine().rpc
  const startFailed = useStartFailed()
  const create = useMutation(() => utils.sessions.create.mutationOptions({onError: startFailed}))
  return () => create.mutateAsync(undefined)
}
