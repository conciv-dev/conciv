import {useLog} from '@conciv/frontend-plugin-api/host'
import {useNotices} from '../shell/notice-context.js'
import {useSessions} from './sessions-provider.js'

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
  const sessions = useSessions()
  const startFailed = useStartFailed()
  return () =>
    sessions.createSession().catch((error: unknown) => {
      startFailed(error)
      throw error
    })
}
